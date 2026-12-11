import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { apiBase, expectStatus, provisionWorkspace, signIn } from "./invitation-helpers";
import { hasCredentials, requireCredentials, requireLocalTestURL, verifiedOwner } from "./verified-owners";

/**
 * J08 live verification: attendance corrections, the entry window and the
 * branch civil day (owner decisions S1/S2/S3).
 *
 * Real Go API + PostgreSQL. The fixture builds a school workspace, records one
 * entry, then the owner corrects it through the SC-03 form; the Go ledger is
 * read back over HTTP so the assertion is persistence, not a UI echo. The
 * window and civil-day rules are exercised over the same REST surface the
 * screen uses.
 */

async function dataOf(response: Awaited<ReturnType<APIRequestContext["get"]>>) {
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

interface Fixture {
  slug: string;
  orgName: string;
  classId: string;
  otherClass: string;
  learnerName: string;
  learnerId: string;
  date: string;
  zoneClass: string;
  ownerHeaders: Record<string, string>;
}

let f: Fixture;

async function makeMember(
  request: APIRequestContext, slug: string, ownerHeaders: Record<string, string>,
  kind: string, role: "learner", displayName: string,
) {
  const email = `j08-${kind}-${randomUUID().slice(0, 8)}@example.test`;
  const password = `test-password-j08-${kind}`;
  expectStatus(await request.post(`${apiBase()}/auth/register`, {
    data: { email, password, displayName },
  }), 201);
  const headers = await signIn(request, email, password);
  const invite = await request.post(`${apiBase()}/tenants/${slug}/invites`, {
    headers: ownerHeaders, data: { email, role },
  });
  expectStatus(invite, 201);
  expectStatus(await request.post(`${apiBase()}/tenant-invitations/accept`, {
    headers, data: { token: (await dataOf(invite)).token },
  }), 200);
  const me = await request.get(`${apiBase()}/auth/me`, { headers });
  return { email, password, headers, userId: ((await dataOf(me)).user as { id: string }).id };
}

test.describe("J08 school attendance corrections", () => {
  test.skip(!hasCredentials(verifiedOwner), "Set PW_VERIFIED_OWNER_EMAIL and PW_VERIFIED_OWNER_PASSWORD.");

  test.beforeEach(() => {
    apiBase();
    requireLocalTestURL(process.env.PW_BASE_URL ?? "http://127.0.0.1:3032");
  });

  test.beforeAll(async ({ request }) => {
    const suffix = randomUUID().slice(0, 8);
    const slug = `live-j08-${suffix}`;
    const orgName = `Live J08 ${suffix}`;
    const account = requireCredentials(verifiedOwner);
    const ownerHeaders = await signIn(request, account.email, account.password);
    await provisionWorkspace(request, ownerHeaders, slug, orgName);
    const school = `${apiBase()}/tenants/${slug}/school`;
    const dates = { startsAt: "2026-07-01", endsAt: "2027-06-30" };
    const gradingScale = [{ min: 90, label: "A" }, { min: 0, label: "D" }];
    const post = (url: string, data: object) => request.post(url, { headers: ownerHeaders, data });

    const year = await post(`${school}/academic-years`, { name: "2026/2027", ...dates, gradingScale });
    expectStatus(year, 201);
    const yearId = (await dataOf(year)).id as string;
    expectStatus(await post(`${school}/academic-years/${yearId}/transition`, { to: "open" }), 200);
    const term = await post(`${school}/terms`, {
      academicYearId: yearId, name: "J08 term", sequence: 1, ...dates, gradingScale,
    });
    expectStatus(term, 201);
    const termId = (await dataOf(term)).id as string;
    expectStatus(await post(`${school}/terms/${termId}/transition`, { to: "active" }), 200);

    const classRes = await post(`${school}/classes`, { termId, name: "J08 Register 7A" });
    expectStatus(classRes, 201);
    const classId = (await dataOf(classRes)).id as string;
    const other = await post(`${school}/classes`, { termId, name: "J08 Register 7Z" });
    expectStatus(other, 201);
    const otherClass = (await dataOf(other)).id as string;

    const learnerName = `J08 learner ${suffix}`;
    const learner = await makeMember(request, slug, ownerHeaders, "learner", "learner", learnerName);
    expectStatus(await post(`${school}/classes/${classId}/roster`, { userId: learner.userId, role: "learner" }), 201);

    // A branch in a far-west zone proves the default civil day follows the
    // class's branch rather than the server clock.
    const zoneBranch = await post(`${apiBase()}/tenants/${slug}/branches`, {
      code: "ZONEW", name: "Zone West", timeZone: "Pacific/Midway", address: "",
    });
    expectStatus(zoneBranch, 201);
    const branchId = ((await dataOf(zoneBranch)).branch as { id: string }).id;
    const zoneClassRes = await post(`${school}/classes`, { termId, name: "J08 Zone 7B", branchId });
    expectStatus(zoneClassRes, 201);
    const zoneClass = (await dataOf(zoneClassRes)).id as string;

    // The entry must sit inside the configured backfill window (decision S2).
    const entryDate = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    f = {
      slug, orgName, classId, otherClass, learnerName, learnerId: learner.userId,
      date: entryDate, zoneClass, ownerHeaders,
    };
  });

  test("owner corrects an entry through SC-03 and the ledger keeps the previous state", async ({ page, request }) => {
    const school = `${apiBase()}/tenants/${f.slug}/school`;
    const entry = await request.post(`${school}/attendance`, {
      headers: f.ownerHeaders,
      data: {
        classId: f.classId, learnerUserId: f.learnerId, sessionDate: f.date,
        state: "present", source: "manual",
      },
    });
    expectStatus(entry, 200);
    const attendanceId = ((await dataOf(entry)).id) as string;

    // S2: eight civil days back is outside the new-entry window.
    const tooOld = new Date();
    tooOld.setUTCDate(tooOld.getUTCDate() - 8);
    const tooOldDate = tooOld.toISOString().slice(0, 10);
    const rejected = await request.post(`${school}/attendance`, {
      headers: f.ownerHeaders,
      data: {
        classId: f.classId, learnerUserId: f.learnerId, sessionDate: tooOldDate,
        state: "present", source: "manual",
      },
    });
    expectStatus(rejected, 400);
    expect(JSON.stringify(await rejected.json())).toContain("backfill window");

    // S1: the default date is the class branch's civil day (UTC-11 here).
    const zoneRead = await request.get(`${school}/classes/${f.zoneClass}/attendance`, { headers: f.ownerHeaders });
    expectStatus(zoneRead, 200);
    const expectedZoneDay = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Pacific/Midway", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date());
    expect((await dataOf(zoneRead)).date).toBe(expectedZoneDay);

    // The correction itself goes through the real screen.
    await page.goto("/auth/sign-in");
    const account = requireCredentials(verifiedOwner);
    await page.locator("#signin-email").fill(account.email);
    await page.locator("#signin-password").fill(account.password);
    await page.getByRole("button", { name: /^(?:continue|lanjutkan|lanjut)$/i }).click();
    await expect(page).toHaveURL(/\/account\/workspaces$/);
    const membership = page.getByRole("article").filter({ hasText: f.orgName });
    await membership.getByRole("button", { name: /open workspace|buka ruang kerja/i }).click();
    await expect(page).toHaveURL(new RegExp(`/t/${f.slug}/`));

    await page.goto(`/t/${f.slug}/school/attendance`);
    await expect(page.getByRole("heading", { level: 1, name: "Attendance" })).toBeVisible();
    const choose = async (label: string, option: string) => {
      await page.getByLabel(label, { exact: true }).click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    await choose("Class", "J08 Register 7A");
    await page.getByLabel("Attendance date").fill(f.date);
    await page.getByRole("button", { name: "View date" }).click();
    await expect(page.getByText(`J08 Register 7A · ${f.date}`, { exact: true })).toBeVisible();

    await choose("Learner", f.learnerName);
    await choose("State", "Absent");
    const reason = "Parent confirmed a medical absence";
    await page.getByLabel("Reason").fill(reason);
    const correction = page.waitForResponse(
      (r) => r.url() === `${school}/attendance/${attendanceId}/corrections` && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Record correction" }).click();
    expect((await correction).status()).toBe(200);
    await expect(page.getByText(/Correction recorded with its previous state/)).toBeVisible();

    await page.reload();
    await choose("Class", "J08 Register 7A");
    await page.getByLabel("Attendance date").fill(f.date);
    await page.getByRole("button", { name: "View date" }).click();
    const row = page.getByRole("row").filter({ hasText: f.learnerName });
    await expect(row).toContainText("Absent");
    await expect(row).toContainText(reason);

    // REST read-back proves the append-only ledger, not a UI echo.
    const history = await request.get(`${school}/attendance/${attendanceId}/corrections`, { headers: f.ownerHeaders });
    expectStatus(history, 200);
    const revisions = (await history.json()).data as Array<Record<string, unknown>>;
    expect(revisions).toHaveLength(1);
    expect(revisions[0]).toMatchObject({
      attendanceId,
      previousState: "present",
      state: "absent",
      reason,
    });
    expect(revisions[0]?.actorUserId).toBeTruthy();

    const current = await request.get(`${school}/classes/${f.classId}/attendance?date=${f.date}`, {
      headers: f.ownerHeaders,
    });
    expectStatus(current, 200);
    const records = (await dataOf(current)).records as Array<Record<string, unknown>>;
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ state: "absent", correctionReason: reason });

    // A second correction appends rather than replaces.
    const second = await request.post(`${school}/attendance/${attendanceId}/corrections`, {
      headers: f.ownerHeaders,
      data: { state: "late", minutes: 15, reason: "Arrived after the register closed" },
    });
    expectStatus(second, 200);
    const after = await request.get(`${school}/attendance/${attendanceId}/corrections`, { headers: f.ownerHeaders });
    const all = (await after.json()).data as Array<Record<string, unknown>>;
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({ previousState: "absent", state: "late" });
  });
});
