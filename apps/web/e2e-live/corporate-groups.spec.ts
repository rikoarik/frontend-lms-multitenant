import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Live corporate groups (CP-01/CP-02) against the real Go API + PostgreSQL.
 *
 * Flow: create an employee group in CP-01 → add an active member through the
 * roster controls (including the supervisor role) → fan an active path out to
 * the group in CP-02 → reload and read the persisted assignment → remove the
 * member and confirm the derived headcount drops while the assignment stays.
 * Also renders CP-01 at 390 px and asserts no horizontal overflow.
 *
 * Requires a disposable stack:
 *   PW_BASE_URL (built Next app), PW_API_BASE_URL (Go API /api/v1),
 *   PW_CORP_TOKEN/SLUG/GROUP/PATH/USER/SUPER_USER from the fixture script.
 */

const env = {
  token: process.env.PW_CORP_TOKEN ?? "",
  slug: process.env.PW_CORP_SLUG ?? "",
  groupName: process.env.PW_CORP_GROUP ?? "",
  userId: process.env.PW_CORP_USER ?? "",
  supervisorId: process.env.PW_CORP_SUPER_USER ?? "",
};

const apiBase = () => (process.env.PW_API_BASE_URL ?? "http://127.0.0.1:18096/api/v1").replace(/\/$/, "");
const headers = () => ({ Authorization: `Bearer ${env.token}`, "Content-Type": "application/json" });

async function openAs(page: Page, path: string) {
  await page.addInitScript((token) => window.localStorage.setItem("lms.session.token", token), env.token);
  await page.goto(path);
}

async function groupId(request: APIRequestContext, name: string): Promise<string> {
  const response = await request.get(`${apiBase()}/tenants/${env.slug}/corporate/groups`, { headers: headers() });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { data: { id: string; name: string }[] };
  const group = body.data.find((row) => row.name === name);
  expect(group, `group ${name} must exist`).toBeTruthy();
  return group!.id;
}

/** A fresh active path per run: assignment fan-out is idempotent on (path, learner). */
async function createActivePath(request: APIRequestContext): Promise<string> {
  const suffix = Date.now();
  const program = await request.post(`${apiBase()}/tenants/${env.slug}/corporate/programs`, {
    headers: headers(),
    data: { name: `Safety ${suffix}`, description: "Annual compliance" },
  });
  expect(program.status()).toBe(201);
  const programId = ((await program.json()) as { data: { id: string } }).data.id;

  const pathName = `Safety path ${suffix}`;
  const path = await request.post(`${apiBase()}/tenants/${env.slug}/corporate/paths`, {
    headers: headers(),
    data: {
      programId,
      name: pathName,
      description: "",
      validityDays: 365,
      items: [{ title: "Intro", required: true }],
    },
  });
  expect(path.status()).toBe(201);
  const pathId = ((await path.json()) as { data: { id: string } }).data.id;

  const activated = await request.post(`${apiBase()}/tenants/${env.slug}/corporate/paths/${pathId}/transition`, {
    headers: headers(),
    data: { to: "active" },
  });
  expect(activated.status()).toBe(200);
  return pathName;
}

test.describe("corporate groups live", () => {
  test.skip(
    !env.token || !env.slug || !env.groupName || !env.userId || !env.supervisorId,
    "requires a disposable corporate stack",
  );

  test("creates a group, manages the roster and persists an assignment", async ({ page, request }) => {
    const groupName = `${env.groupName} ${Date.now()}`;
    await openAs(page, `/t/${env.slug}/corporate/groups`);
    await expect(page.getByRole("heading", { name: "Groups & onboarding" })).toBeVisible();

    await page.getByLabel("Group name").fill(groupName);
    await page.getByLabel("Description").fill("Field staff");
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(page.getByText(new RegExp(`${groupName} .* created`))).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: "Employee groups" })).toBeVisible();
    const groupRow = page.getByRole("row", { name: new RegExp(groupName) });
    await expect(groupRow).toBeVisible();
    await expect(groupRow).toContainText("0");

    const directory = await request.get(`${apiBase()}/tenants/${env.slug}/members`, { headers: headers() });
    expect(directory.status()).toBe(200);
    const directoryRows = (await directory.json()) as { data: { members: { userId: string; displayName: string }[] } };
    const nameOf = (userId: string) =>
      directoryRows.data.members.find((member) => member.userId === userId)?.displayName ?? "";
    const learnerName = nameOf(env.userId);
    const supervisorName = nameOf(env.supervisorId);
    expect(learnerName).not.toBe("");
    expect(supervisorName).not.toBe("");

    // Roster: add the learner first, then add the supervisor through the UI.
    await expect(page.getByRole("heading", { name: "Group members" })).toBeVisible();
    if (await page.getByLabel("Group", { exact: true }).count()) {
      await page.getByLabel("Group", { exact: true }).click();
      await page.getByRole("option", { name: groupName }).click();
    }
    await page.getByLabel("Member").click();
    await page.getByRole("option", { name: learnerName }).click();
    await page.getByRole("button", { name: "Add member" }).click();
    await expect(page.getByText(/joined the group as member/)).toBeVisible();
    await expect(page.getByText("No members yet", { exact: false })).toHaveCount(0);

    await page.getByLabel("Member").click();
    await page.getByRole("option", { name: supervisorName }).click();
    await page.getByLabel("Group role").click();
    await page.getByRole("option", { name: "Supervisor", exact: true }).click();
    await page.getByRole("button", { name: "Add member" }).click();
    await expect(page.getByText(/joined the group as supervisor/)).toBeVisible();

    await page.reload();
    const id = await groupId(request, groupName);
    const members = await request.get(`${apiBase()}/tenants/${env.slug}/corporate/groups/${id}/members`, {
      headers: headers(),
    });
    expect(members.status()).toBe(200);
    const roster = (await members.json()) as { data: { userId: string; role: string }[] };
    expect(roster.data.map((member) => member.userId).sort()).toEqual([env.userId, env.supervisorId].sort());
    expect(roster.data.find((member) => member.userId === env.supervisorId)?.role).toBe("supervisor");

    const reloadedRow = page.getByRole("row", { name: new RegExp(groupName) });
    await expect(reloadedRow).toContainText("2");
    await expect(page.getByText("Supervisor").first()).toBeVisible();

    const pathName = await createActivePath(request);

    await page.goto(`/t/${env.slug}/corporate/assignments`);
    await expect(page.getByRole("heading", { name: "Training assignments" })).toBeVisible();
    await page.getByLabel("Path").click();
    await page.getByRole("option", { name: pathName }).click();
    await page.getByLabel("Group").click();
    await page.getByRole("option", { name: new RegExp(groupName) }).click();
    await page.getByRole("button", { name: "Assign to group" }).click();
    await expect(page.getByText(/Assigned to 2 members/)).toBeVisible();

    await page.reload();
    for (const name of [learnerName, supervisorName]) {
      const assignmentRow = page.getByRole("row", { name: new RegExp(name) }).first();
      await expect(assignmentRow).toBeVisible();
      await expect(assignmentRow).toContainText("Pending");
    }

    // Removing a member lowers the derived headcount; the assignment stays.
    await page.goto(`/t/${env.slug}/corporate/groups`);
    await expect(page.getByRole("heading", { name: "Group members" })).toBeVisible();
    if (await page.getByLabel("Group", { exact: true }).count()) {
      await page.getByLabel("Group", { exact: true }).click();
      await page.getByRole("option", { name: groupName }).click();
    }
    const supervisorRow = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Supervisor", { exact: true }) });
    await supervisorRow.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("Member removed from the group.")).toBeVisible();

    await page.reload();
    if (await page.getByLabel("Group", { exact: true }).count()) {
      await page.getByLabel("Group", { exact: true }).click();
      await page.getByRole("option", { name: groupName }).click();
    }
    const afterRemoval = await request.get(`${apiBase()}/tenants/${env.slug}/corporate/groups/${id}/members`, {
      headers: headers(),
    });
    const remaining = (await afterRemoval.json()) as { data: { userId: string; role: string }[] };
    expect(remaining.data.map((member) => member.userId)).toEqual([env.userId]);
    await expect(page.getByRole("row", { name: new RegExp(groupName) })).toContainText("1");

    // The removed member keeps the assignment already fanned out.
    await page.goto(`/t/${env.slug}/corporate/assignments`);
    await expect(page.getByRole("row", { name: new RegExp(supervisorName) }).first()).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/t/${env.slug}/corporate/groups`);
    await expect(page.getByRole("heading", { name: "Groups & onboarding" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
