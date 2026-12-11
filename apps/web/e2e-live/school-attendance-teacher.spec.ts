import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { apiBase, expectStatus, provisionWorkspace, signIn } from "./invitation-helpers";
import {
  hasCredentials, requireCredentials, requireLocalTestURL, verifiedOwner,
} from "./verified-owners";

/**
 * WP14-AR live verification: delegated school attendance (SC-03).
 *
 * A class-bound teacher (role=instructor, active roster row role=teacher for
 * that exact class) may read and first-record the register through the real
 * UI; an unbound instructor and a learner are denied with Go's verbatim
 * assigned-teacher message. Owner recording remains the workspace.spec.ts
 * regression path. Corrections/reopen, historical placement, civil-day
 * backdating, live-sourced attendance and report-card effects stay NOT_RUN.
 */

async function dataOf(response: Awaited<ReturnType<APIRequestContext["get"]>>) {
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

async function signInUi(page: Page, email: string, password: string) {
  await page.goto("/auth/sign-in");
  await page.locator("#signin-email").fill(email);
  await page.locator("#signin-password").fill(password);
  await page.getByRole("button", { name: /^(?:continue|lanjutkan|lanjut)$/i }).click();
  await expect(page).toHaveURL(/\/account\/workspaces$/);
}

async function openTenant(page: Page, slug: string, orgName: string) {
  const membership = page.getByRole("article").filter({ hasText: orgName });
  await membership.getByRole("button", { name: /open workspace|buka ruang kerja/i }).click();
  await expect(page).toHaveURL(new RegExp(`/t/${slug}/`));
}

interface Fixture {
  slug: string;
  orgName: string;
  classA: string;
  classB: string;
  date: string;
  learnerName: string;
  teacherEmail: string;
  teacherPassword: string;
  teacherHeaders: Record<string, string>;
  unboundEmail: string;
  unboundPassword: string;
  unboundHeaders: Record<string, string>;
  learnerHeaders: Record<string, string>;
  ownerHeaders: Record<string, string>;
}

let f: Fixture;

async function makeMember(
  request: APIRequestContext, slug: string, ownerHeaders: Record<string, string>,
  suffix: string, kind: string, role: "learner" | "instructor", displayName: string,
) {
  const email = `ar-${kind}-${suffix}@example.test`;
  const password = `test-password-ar-${kind}`;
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
  expectStatus(me, 200);
  const userId = ((await dataOf(me)).user as { id: string }).id;
  return { email, password, headers, userId };
}

test.describe("WP14-AR SC-03 delegated teacher attendance", () => {
  test.skip(!hasCredentials(verifiedOwner), "Set PW_VERIFIED_OWNER_EMAIL and PW_VERIFIED_OWNER_PASSWORD.");
  test.beforeEach(() => {
    apiBase();
    requireLocalTestURL(process.env.PW_BASE_URL ?? "http://127.0.0.1:3032");
  });
  test.beforeAll(async ({ request }) => {
    const suffix = randomUUID().slice(0, 8);
    const slug = `live-ar-${suffix}`;
    const orgName = `Live AR ${suffix}`;
    const account = requireCredentials(verifiedOwner);
    const ownerHeaders = await signIn(request, account.email, account.password);
    await provisionWorkspace(request, ownerHeaders, slug, orgName);
    const school = `${apiBase()}/tenants/${slug}/school`;
    const dates = { startsAt: "2026-07-01", endsAt: "2027-06-30" };
    const gradingScale = [{ min: 90, label: "A" }, { min: 0, label: "D" }];
    const post = async (url: string, data: object, headers = ownerHeaders) =>
      request.post(url, { headers, data });

    const year = await post(`${school}/academic-years`, { name: "2026/2027", ...dates, gradingScale });
    expectStatus(year, 201);
    const yearId = (await dataOf(year)).id as string;
    expectStatus(await post(`${school}/academic-years/${yearId}/transition`, { to: "open" }), 200);
    const term = await post(`${school}/terms`, {
      academicYearId: yearId, name: "Register term", sequence: 1, ...dates, gradingScale,
    });
    expectStatus(term, 201);
    const termId = (await dataOf(term)).id as string;
    expectStatus(await post(`${school}/terms/${termId}/transition`, { to: "active" }), 200);

    // SC-03 defaults to the first class by name (Go ORDER BY c.name), and an
    // unbound default would 403 before the class selector can render — so the
    // bound class must be the alphabetically-first one, the other last.
    const classA = await post(`${school}/classes`, { termId, name: "AR Register 7A" });
    expectStatus(classA, 201);
    const classAId = (await dataOf(classA)).id as string;
    const classB = await post(`${school}/classes`, { termId, name: "AR Register 7Z" });
    expectStatus(classB, 201);
    const classBId = (await dataOf(classB)).id as string;

    const learnerName = `AR learner ${suffix}`;
    const learner = await makeMember(request, slug, ownerHeaders, suffix, "learner", "learner", learnerName);
    const teacher = await makeMember(request, slug, ownerHeaders, suffix, "teacher", "instructor", "AR teacher");
    const unbound = await makeMember(request, slug, ownerHeaders, suffix, "unbound", "instructor", "AR unbound");

    expectStatus(await post(`${school}/classes/${classAId}/roster`, { userId: learner.userId, role: "learner" }), 201);
    expectStatus(await post(`${school}/classes/${classAId}/roster`, { userId: teacher.userId, role: "teacher" }), 201);

    f = {
      slug, orgName, classA: classAId, classB: classBId,
      // Within the civil-day backfill window (decision S2).
      date: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
      learnerName,
      teacherEmail: teacher.email, teacherPassword: teacher.password,
      teacherHeaders: teacher.headers,
      unboundEmail: unbound.email, unboundPassword: unbound.password,
      unboundHeaders: unbound.headers,
      learnerHeaders: learner.headers,
      ownerHeaders,
    };
  });

  test("bound teacher records via UI; unbound+learner denied verbatim", async ({ page, request }) => {
    const school = `${apiBase()}/tenants/${f.slug}/school`;
    // Bound class is classA ("AR Register 7A", SC-03 default); classB is the
    // other class the teacher must not touch.
    const readBound = `${school}/classes/${f.classA}/attendance?date=${f.date}`;
    const saveURL = `${school}/attendance`;
    const body = {
      classId: f.classA, learnerUserId: "", sessionDate: f.date, state: "present", source: "manual",
    };

    // Resolve the learner id from the owner's roster read (fixture wiring).
    const rosterRes = await request.get(`${school}/classes/${f.classA}/roster`, { headers: f.ownerHeaders });
    expectStatus(rosterRes, 200);
    const members = (await dataOf(rosterRes)).members as Array<{ userId: string; role: string }>;
    const learnerId = members.find((m) => m.role === "learner")!.userId;
    body.learnerUserId = learnerId;

    // REST denial matrix before any browser write.
    const unboundRead = await request.get(readBound, { headers: f.unboundHeaders });
    expectStatus(unboundRead, 403);
    expect(JSON.stringify(await unboundRead.json())).toContain(
      "school attendance requires an assigned teacher for this class",
    );
    expectStatus(await request.post(saveURL, { headers: f.unboundHeaders, data: body }), 403);
    expectStatus(await request.get(readBound, { headers: f.learnerHeaders }), 403);
    expectStatus(await request.post(saveURL, { headers: f.learnerHeaders, data: body }), 403);
    expectStatus(await request.get(readBound, { headers: f.teacherHeaders }), 200);
    // Same teacher against the other class: no binding, denied with zero writes.
    expectStatus(await request.get(`${school}/classes/${f.classB}/attendance?date=${f.date}`,
      { headers: f.teacherHeaders }), 403);
    expectStatus(await request.post(saveURL, { headers: f.teacherHeaders,
      data: { ...body, classId: f.classB } }), 403);

    const storedBefore = await request.get(readBound, { headers: f.ownerHeaders });
    expectStatus(storedBefore, 200);
    expect((await storedBefore.json()).data.records).toEqual([]);

    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    // Unbound instructor UI: SC-03 loader composes academic (pass) then
    // attendance (403) -> honest assigned-teacher denial, no register data.
    const unboundContext = await page.context().browser()!.newContext({
      baseURL: process.env.PW_BASE_URL ?? "http://127.0.0.1:3032",
    });
    const unboundPage = await unboundContext.newPage();
    unboundPage.on("pageerror", (e) => pageErrors.push(e.message));
    await signInUi(unboundPage, f.unboundEmail, f.unboundPassword);
    await openTenant(unboundPage, f.slug, f.orgName);
    await unboundPage.goto(`/t/${f.slug}/school/attendance`);
    await expect(unboundPage.getByText(/school attendance requires an assigned teacher for this class/)).toBeVisible();
    await expect(unboundPage.getByText(f.learnerName)).toHaveCount(0);
    await unboundContext.close();

    // Bound teacher UI: records first entry, durable after reload.
    await page.setViewportSize({ width: 390, height: 844 });
    await signInUi(page, f.teacherEmail, f.teacherPassword);
    await openTenant(page, f.slug, f.orgName);
    await page.goto(`/t/${f.slug}/school/attendance`);
    await expect(page.getByRole("heading", { level: 1, name: "Attendance" })).toBeVisible();

    const choose = async (label: string, option: string) => {
      const control = page.getByLabel(label, { exact: true });
      await control.click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    await choose("Class", "AR Register 7A");
    await expect(page.getByText(/AR Register 7A · \d{4}-\d{2}-\d{2}/)).toBeVisible();
    const day = page.getByLabel("Attendance date");
    await day.fill(f.date);
    await page.getByRole("button", { name: "View date" }).click();
    await expect(page.getByText(`AR Register 7A · ${f.date}`, { exact: true })).toBeVisible();
    await expect(page.getByText("No attendance recorded", { exact: true })).toBeVisible();

    await choose("Learner", f.learnerName);
    await choose("State", "Present");
    const save = page.getByRole("button", { name: "Record attendance", exact: true });
    await expect(save).toBeEnabled();
    const post = page.waitForResponse((r) => r.url() === saveURL && r.request().method() === "POST");
    await save.click();
    expect((await post).status()).toBe(200);
    await expect(page.getByText(/Attendance recorded\./).first()).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: f.learnerName })).toContainText("Present");

    // REST read-back by owner proves persistence (not a UI echo).
    const stored = await request.get(readBound, { headers: f.ownerHeaders });
    expectStatus(stored, 200);
    const storedData = (await stored.json()).data;
    expect(storedData.records).toHaveLength(1);
    expect(storedData.records[0]).toMatchObject({ learnerUserId: learnerId, state: "present" });

    // Reload keeps the row in the UI. SC-03 resets to the current day after
    // reload, so re-select the recorded date/class before asserting.
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Attendance" })).toBeVisible();
    await choose("Class", "AR Register 7A");
    await page.getByLabel("Attendance date").fill(f.date);
    await page.getByRole("button", { name: "View date" }).click();
    await expect(page.getByText(`AR Register 7A · ${f.date}`, { exact: true })).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: f.learnerName })).toContainText("Present");

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors).toEqual([]);
  });
});
