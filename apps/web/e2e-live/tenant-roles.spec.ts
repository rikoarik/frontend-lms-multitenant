import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { apiBase, expectStatus, provisionWorkspace, signIn } from "./invitation-helpers";
import {
  hasCredentials, requireCredentials, requireLocalTestURL, secondVerifiedOwner, verifiedOwner,
} from "./verified-owners";

/**
 * TN-04 live verification: tenant roles & permissions.
 *
 * Proves against the real Go API through the real Next UI:
 * - role cards derive counts from real membership records, with pending invites visible only to managers;
 * - the permission matrix remains unavailable; branch grants are read and written in Go;
 * - a grant permits a branch switch, and revocation removes the branch even from existing sessions;
 * - role/ownership changes have no endpoint (probed 404 in REST): the
 *   card-level Unavailable action is disabled with its reason, the
 *   high-risk dialog's confirm records nothing (blocked result, owner
 *   count unchanged in REST), and the grant-change preview executes
 *   nothing;
 * - a learner sees the preview with grant actions disabled;
 * - ID locale renders at 390px without overflow.
 */

interface RolesFixture {
  slug: string;
  orgName: string;
  ownerHeaders: Record<string, string>;
  learnerEmail: string;
  learnerPassword: string;
  learnerHeaders: Record<string, string>;
}

async function inviteAccepted(
  request: APIRequestContext, ownerHeaders: Record<string, string>,
  slug: string, email: string, role: string, displayName: string, password: string,
) {
  const invite = await request.post(`${apiBase()}/tenants/${slug}/invites`, {
    headers: ownerHeaders, data: { email, role },
  });
  expectStatus(invite, 201);
  const { data } = await invite.json() as { data: { invitationId: string; token: string } };
  expectStatus(await request.post(`${apiBase()}/auth/register`, {
    data: { email, password, displayName },
  }), 201);
  const headers = await signIn(request, email, password);
  expectStatus(await request.post(`${apiBase()}/tenant-invitations/accept`, {
    headers, data: { invitationId: data.invitationId },
  }), 403);
  expectStatus(await request.post(`${apiBase()}/tenant-invitations/accept`, {
    headers, data: { token: data.token },
  }), 200);
  return headers;
}

async function setupFixture(request: APIRequestContext): Promise<RolesFixture> {
  const suffix = randomUUID().slice(0, 8);
  const slug = `live-tn04-${suffix}`;
  const orgName = `Live TN04 ${suffix}`;
  const account = requireCredentials(verifiedOwner);
  const ownerHeaders = await signIn(request, account.email, account.password);
  await provisionWorkspace(request, ownerHeaders, slug, orgName);

  const password = `test-password-${suffix}`;
  await inviteAccepted(
    request, ownerHeaders, slug,
    `tn04-instructor-${suffix}@example.test`, "instructor", "TN04 Instructor", password,
  );
  const learnerEmail = `tn04-learner-${suffix}@example.test`;
  const learnerHeaders = await inviteAccepted(
    request, ownerHeaders, slug, learnerEmail, "learner", "TN04 Learner", password,
  );
  expectStatus(await request.post(`${apiBase()}/tenants/${slug}/invites`, {
    headers: ownerHeaders,
    data: { email: `pending-${suffix}@example.test`, role: "learner" },
  }), 201);
  expectStatus(await request.post(`${apiBase()}/tenants/${slug}/branches`, {
    headers: ownerHeaders,
    data: { name: "Annex", code: "ANX4", timeZone: "Asia/Jakarta", address: "" },
  }), 201);
  return {
    slug, orgName, ownerHeaders, learnerEmail,
    learnerPassword: password, learnerHeaders,
  };
}

async function openTenant(
  page: Page, fixture: RolesFixture, email: string, password: string,
) {
  await page.goto("/auth/sign-in");
  await page.locator("#signin-email").fill(email);
  await page.locator("#signin-password").fill(password);
  await page.getByRole("button", { name: /^(?:continue|lanjutkan|lanjut)$/i }).click();
  await expect(page).toHaveURL(/\/account\/workspaces$/);
  const membership = page.getByRole("article").filter({ hasText: fixture.orgName });
  await membership.getByRole("button", { name: /open workspace|buka ruang kerja/i }).click();
  await expect(page).toHaveURL(new RegExp(`/t/${fixture.slug}/`));
}

interface MemberRow { role?: string; status?: string }

async function roleCounts(
  request: APIRequestContext, slug: string, headers: Record<string, string>,
): Promise<Record<string, number>> {
  const resp = await request.get(`${apiBase()}/tenants/${slug}/members`, { headers });
  expectStatus(resp, 200);
  const members = ((await resp.json()).data.members) as MemberRow[];
  const counts: Record<string, number> = {};
  for (const member of members) counts[member.role ?? "?"] = (counts[member.role ?? "?"] ?? 0) + 1;
  return counts;
}

test.describe("TN-04 tenant roles & permissions", () => {
  test.skip(!hasCredentials(verifiedOwner), "Set PW_VERIFIED_OWNER_EMAIL and PW_VERIFIED_OWNER_PASSWORD.");
  test.beforeEach(() => {
    apiBase();
    requireLocalTestURL(process.env.PW_BASE_URL ?? "http://127.0.0.1:3032");
  });

  test("owner previews role counts, honest empty matrix, and non-executing high-risk review", async ({
    page, request,
  }) => {
    const fixture = await setupFixture(request);
    const { slug, ownerHeaders, learnerHeaders } = fixture;

    // Counts derive from returned rows: owner sees the pending learner.
    expect(await roleCounts(request, slug, ownerHeaders))
      .toMatchObject({ owner: 1, instructor: 1, learner: 2 });
    expect(await roleCounts(request, slug, learnerHeaders))
      .toMatchObject({ owner: 1, instructor: 1, learner: 1 });

    const secondAccount = requireCredentials(secondVerifiedOwner);
    const secondHeaders = await signIn(request, secondAccount.email, secondAccount.password);
    expect((await request.get(`${apiBase()}/tenants/${slug}/members`, {
      headers: secondHeaders,
    })).status()).toBe(404);
    expect((await request.get(`${apiBase()}/tenants/${slug}/branches`, {
      headers: secondHeaders,
    })).status()).toBe(404);

    // No role/ownership-change endpoint exists.
    expect((await request.post(`${apiBase()}/tenants/${slug}/transfer-owner`, {
      headers: ownerHeaders, data: { email: "x@example.test" },
    })).status()).toBe(404);
    expect((await request.post(`${apiBase()}/tenants/${slug}/members/role`, {
      headers: ownerHeaders, data: { email: "x@example.test", role: "admin" },
    })).status()).toBe(404);

    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    const account = requireCredentials(verifiedOwner);
    await openTenant(page, fixture, account.email, account.password);
    await page.goto(`/t/${slug}/organization/roles`);
    await expect(page.getByRole("heading", { level: 1, name: /roles/i })).toBeVisible();
    await expect(page.getByText(/3 roles/).first()).toBeVisible();
    await expect(page.getByText(/0 permission areas/).first()).toBeVisible();
    await expect(page.getByText(/role names and member counts come from/i).first()).toBeVisible();
    await expect(page.getByText(/2 members/).first()).toBeVisible();
    await expect(page.getByText(/permission matrix not provided/i)).toBeVisible();
    await expect(page.getByText(/no grant level is displayed/i).first()).toBeVisible();
    await expect(page.getByText("No branch grants yet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Grant branch access" })).toBeDisabled();
    await expect(page.getByText(/role or ownership-change endpoint does not exist/i).first())
      .toBeVisible();
    await expect(page.getByText(/role and ownership changes have no api endpoint/i).first())
      .toBeVisible();
    await expect(page.getByRole("button", { name: /^unavailable$/i }).first()).toBeDisabled();

    // Grant preview executes nothing.
    await page.getByRole("button", { name: /preview grant change/i }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText(/no role, branch scope or grant is changed/i)).toBeVisible();
    await page.getByRole("button", { name: /close preview/i }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    // High-risk review: confirming records nothing and is blocked.
    await page.getByRole("button", { name: /review high-risk change/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText(/previews role membership only/i)).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: /^unavailable$/i }).click();
    await expect(page.getByText(/ownership review could not be started/i)).toBeVisible();
    expect(await roleCounts(request, slug, ownerHeaders))
      .toMatchObject({ owner: 1, instructor: 1, learner: 2 });
    expect(pageErrors).toEqual([]);
  });

  test("learner previews roles with grant actions disabled", async ({ page, request }) => {
    const fixture = await setupFixture(request);
    const { slug, learnerHeaders } = fixture;
    expect(await roleCounts(request, slug, learnerHeaders))
      .toMatchObject({ owner: 1, instructor: 1, learner: 1 });

    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    await openTenant(page, fixture, fixture.learnerEmail, fixture.learnerPassword);
    await page.goto(`/t/${slug}/organization/roles`);
    await expect(page.getByRole("heading", { level: 1, name: /roles|peran/i })).toBeVisible();
    await expect(page.getByText(/3 roles/).first()).toBeVisible();
    await expect(page.getByText("Only owners and admins can list branch grants.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Grant branch access" })).toHaveCount(0);
    await expect(page.locator("#branch-switch")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /review high-risk change/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /preview grant change/i }).first())
      .toBeDisabled();
    expect(pageErrors).toEqual([]);
  });

  test("owner grants and revokes a branch; member can select only the granted branch", async ({
    page, browser, request,
  }) => {
    const fixture = await setupFixture(request);
    const { slug, ownerHeaders, learnerHeaders } = fixture;
    const tenantURL = `${apiBase()}/tenants/${slug}`;
    const branchResponse = await request.get(`${tenantURL}/branches`, { headers: ownerHeaders });
    expectStatus(branchResponse, 200);
    const { data: { branches } } = await branchResponse.json() as { data: {
      branches: { id: string; code: string }[];
    } };
    const annex = branches.find(({ code }) => code === "ANX4");
    const main = branches.find(({ code }) => code === "MAIN");
    if (!annex || !main) throw new Error("Branch fixtures were not created");

    const memberships = await request.get(`${apiBase()}/account/workspaces`, { headers: learnerHeaders });
    expectStatus(memberships, 200);
    const { data: { memberships: rows } } = await memberships.json() as { data: {
      memberships: { slug: string; tenantId: string }[];
    } };
    const tenant = rows.find((row) => row.slug === slug);
    if (!tenant) throw new Error("Learner membership was not created");
    const selectBranch = (branchId: string) => request.patch(`${apiBase()}/account/workspace`, {
      headers: learnerHeaders, data: { tenantId: tenant.tenantId, branchId, mode: "learn" },
    });
    expectStatus(await selectBranch(annex.id), 403);
    expectStatus(await request.get(`${tenantURL}/branch-grants`, { headers: learnerHeaders }), 403);

    const memberResponse = await request.get(`${tenantURL}/members`, { headers: ownerHeaders });
    expectStatus(memberResponse, 200);
    const { data: { members } } = await memberResponse.json() as { data: {
      members: { id: string; email: string }[];
    } };
    const learner = members.find(({ email }) => email === fixture.learnerEmail);
    if (!learner) throw new Error("Learner is missing from the tenant member directory");
    const grantData = { membershipId: learner.id, branchId: annex.id, granted: true };
    expectStatus(await request.put(`${tenantURL}/branch-grants`, { headers: learnerHeaders, data: grantData }), 403);
    expectStatus(await request.put(`${tenantURL}/branch-grants`, {
      headers: ownerHeaders, data: { membershipId: learner.id, branchId: annex.id },
    }), 400);
    expectStatus(await request.put(`${tenantURL}/branch-grants`, {
      headers: ownerHeaders, data: { ...grantData, branchId: randomUUID() },
    }), 404);

    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    const account = requireCredentials(verifiedOwner);
    await openTenant(page, fixture, account.email, account.password);
    await page.goto(`/t/${slug}/organization/roles`);
    const pickGrant = async () => {
      await page.locator("#branch-grant-member").click();
      await page.getByRole("option", { name: /TN04 Learner/ }).click();
      await page.locator("#branch-grant-branch").click();
      await page.getByRole("option", { name: "Annex (ANX4)" }).click();
    };
    await pickGrant();
    await page.getByRole("button", { name: "Grant branch access" }).click();
    await expect(page.getByText("Branch access granted.")).toBeVisible();
    const grants = async () => {
      const response = await request.get(`${tenantURL}/branch-grants`, { headers: ownerHeaders });
      expectStatus(response, 200);
      return (await response.json()).data.branchGrants;
    };
    expect(await grants()).toMatchObject([{ membershipId: learner.id, branchId: annex.id }]);
    expectStatus(await request.put(`${tenantURL}/branch-grants`, { headers: ownerHeaders, data: grantData }), 200);
    expectStatus(await selectBranch(main.id), 403);

    const context = await browser.newContext({ baseURL: process.env.PW_BASE_URL });
    try {
      const memberPage = await context.newPage();
      memberPage.on("pageerror", (error) => pageErrors.push(String(error)));
      await openTenant(memberPage, fixture, fixture.learnerEmail, fixture.learnerPassword);
      await memberPage.locator("#branch-switch").click();
      await expect(memberPage.getByRole("option", { name: "Main", exact: true })).toHaveCount(0);
      await memberPage.getByRole("option", { name: "Annex", exact: true }).click();
      await expect(memberPage.locator("#branch-switch")).toHaveText("Annex");
      await memberPage.reload();
      await expect(memberPage.locator("#branch-switch")).toHaveText("Annex");

      await page.reload();
      await expect(page.getByRole("row").filter({ hasText: fixture.learnerEmail })).toContainText("Annex");
      await pickGrant();
      await page.getByRole("button", { name: "Revoke branch access" }).click();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name: "Revoke branch access?" })).toBeHidden();
      expect(await grants()).toHaveLength(1);
      await page.getByRole("button", { name: "Revoke branch access" }).click();
      await page.getByRole("button", { name: "Revoke access", exact: true }).click();
      await expect(page.getByText("Branch access revoked.")).toBeVisible();
      expect(await grants()).toEqual([]);
      expectStatus(await request.put(`${tenantURL}/branch-grants`, {
        headers: ownerHeaders, data: { ...grantData, granted: false },
      }), 200);
      expectStatus(await selectBranch(annex.id), 403);
      await memberPage.reload();
      await expect(memberPage.getByRole("main")).toBeVisible();
      await expect(memberPage.locator("#branch-switch")).toHaveCount(0);
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("ID locale roles at 390px without overflow", async ({ page, request }) => {
    const fixture = await setupFixture(request);
    const account = requireCredentials(verifiedOwner);

    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    await page.context().addCookies([{
      name: "lms.locale", value: "id", domain: "127.0.0.1", path: "/",
    }]);
    await page.setViewportSize({ width: 390, height: 844 });
    await openTenant(page, fixture, account.email, account.password);
    await page.goto(`/t/${fixture.slug}/organization/roles`);
    await expect(page.getByRole("heading", { level: 1, name: /peran/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Berikan akses cabang" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(overflow, `scrollWidth ${overflow} exceeds 390px viewport`).toBeLessThanOrEqual(390);
    expect(pageErrors).toEqual([]);
  });
});
