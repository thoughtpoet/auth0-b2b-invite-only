import { test, expect, type Browser } from "@playwright/test";
import { setQuiet } from "../../scripts/lib/mgmt.ts";
import {
  ACME, CONTOSO, MEMBER, AUTH0_HOST, submitLogin, emailField, signInToOrg, strongPassword,
  memberEmails, deleteUserByEmail, shot, revokeInvitationsFor, expectAuthError, api,
} from "./helpers.ts";

setQuiet(true);
test.describe.configure({ mode: "serial" });

const run = Date.now();
const NEW_HIRE = { email: `new-hire-${run}@example.com`, password: strongPassword() };
const REVOKED = `revoked-${run}@example.com`;
let inviteLink = "";
let passwordLink = "";

const freshPage = async (browser: Browser) => (await browser.newContext()).newPage();

test.afterAll(async () => {
  for (const email of [NEW_HIRE.email, REVOKED]) {
    await revokeInvitationsFor(ACME.id, email);
    await deleteUserByEmail(email);
  }
  await revokeInvitationsFor(ACME.id, MEMBER.email);
});

test.describe("Universal Login is closed to the public", () => {
  for (const org of [ACME, CONTOSO]) {
    test(`${org.displayName}: no sign-up link and no social buttons`, async ({ page }) => {
      await page.goto(`/auth/login?organization=${org.id}`);
      await page.waitForURL((u) => u.host === AUTH0_HOST);
      await expect(page.getByText(`Log in to ${org.displayName}`)).toBeVisible();
      await expect(page.getByRole("link", { name: /sign up/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /continue with/i })).toHaveCount(0);
      await shot(page, `01-login-${org.name}`);
    });
  }

  test("signed-out visitors to /admin and /dashboard land on the org picker", async ({ page }) => {
    for (const path of ["/admin", "/dashboard"]) {
      await page.goto(path);
      await expect(page).toHaveURL("/");
      await expect(page.getByRole("heading", { name: "Invite-only sign-in" })).toBeVisible();
    }
    await shot(page, "00-org-picker");
  });
});

test.describe("Membership is enforced per organization", () => {
  test("a member signs in to their organization", async ({ page }) => {
    await signInToOrg(page, ACME.id, MEMBER.email, MEMBER.password);
    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByRole("heading", { name: ACME.displayName, exact: true })).toBeVisible();
    await expect(page.getByText(ACME.id).first()).toBeVisible();
    await expect(page.locator("li", { hasText: MEMBER.email })).toBeVisible();
  });

  test("the same user is refused by an organization they don't belong to", async ({ page }) => {
    await signInToOrg(page, CONTOSO.id, MEMBER.email, MEMBER.password);
    await expectAuthError(page, /not.*member|not part of/i);
    await shot(page, "05-not-a-member");
  });

  test("an unknown invitation ticket is rejected", async ({ page }) => {
    await page.goto(`/login?invitation=not-a-real-ticket&organization=${ACME.id}`);
    await expectAuthError(page, /invitation not found or already used/i);
  });
});

test.describe("Invitation lifecycle", () => {
  test("an Acme member invites a new person: account created, invitation pending, not yet a member", async ({ page }) => {
    await signInToOrg(page, ACME.id, MEMBER.email, MEMBER.password);
    await page.goto("/admin");
    await page.getByPlaceholder("new.user@example.com").fill(NEW_HIRE.email);
    await page.getByRole("button", { name: `Invite to ${ACME.displayName}` }).click();

    await expect(page.getByText(`Invited ${NEW_HIRE.email}`)).toBeVisible();
    passwordLink = await page.getByLabel("1. Set your password").inputValue();
    inviteLink = await page.getByLabel("2. Accept the invitation").inputValue();
    expect(passwordLink).toContain(`https://${AUTH0_HOST}/`);
    expect(inviteLink).toMatch(new RegExp(`/login\\?invitation=.+&organization=${ACME.id}`));
    await shot(page, "02-invite-created");

    await page.reload();
    await expect(page.locator("li", { hasText: NEW_HIRE.email })).toBeVisible(); // pending list
    expect(await memberEmails(ACME.id)).not.toContain(NEW_HIRE.email);
  });

  test("the account exists but cannot sign in to Acme before accepting", async ({ browser }) => {
    // Give the account a known password first, then try a plain org login (no invitation).
    const page = await freshPage(browser);
    await page.goto(passwordLink);
    await page.locator("#password-reset").fill(NEW_HIRE.password);
    await page.locator("#re-enter-password").fill(NEW_HIRE.password);
    await page.locator('button[type=submit][name=action]').click();
    await expect(page.getByText(/password changed/i)).toBeVisible();

    const other = await freshPage(browser);
    await signInToOrg(other, ACME.id, NEW_HIRE.email, NEW_HIRE.password);
    await expectAuthError(other, /not.*member|not part of/i);
  });

  test("accepting the invitation signs them in and makes them a member", async ({ browser }) => {
    const page = await freshPage(browser);
    await page.goto(inviteLink);
    await expect(page.getByText(/You've Been Invited!/i)).toBeVisible();
    await shot(page, "03-invitation-login");
    // The invitee's email is pre-filled and locked (rendered as a read-only field, not an <input>).
    const shown = await emailField(page).evaluate((e) => (e as HTMLInputElement).value ?? e.textContent);
    expect(shown?.trim()).toBe(NEW_HIRE.email);
    await submitLogin(page, NEW_HIRE.email, NEW_HIRE.password);

    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByRole("heading", { name: ACME.displayName, exact: true })).toBeVisible();
    await expect(page.locator("li", { hasText: NEW_HIRE.email })).toBeVisible();
    await shot(page, "04-dashboard-after-accepting");
    expect(await memberEmails(ACME.id)).toContain(NEW_HIRE.email);
  });

  test("an accepted invitation cannot be used again", async ({ browser }) => {
    const page = await freshPage(browser);
    await page.goto(inviteLink);
    await expectAuthError(page, /invitation not found or already used/i);
    await shot(page, "06-invitation-already-used");
  });

  test("membership in Acme does not grant access to Contoso", async ({ browser }) => {
    const page = await freshPage(browser);
    await signInToOrg(page, CONTOSO.id, NEW_HIRE.email, NEW_HIRE.password);
    await expectAuthError(page, /not.*member|not part of/i);
  });

  test("a revoked invitation is rejected", async ({ page }) => {
    await signInToOrg(page, ACME.id, MEMBER.email, MEMBER.password);
    await page.goto("/admin");
    await page.getByPlaceholder("new.user@example.com").fill(REVOKED);
    await page.getByRole("button", { name: `Invite to ${ACME.displayName}` }).click();
    const link = await page.getByLabel("2. Accept the invitation").inputValue();

    await page.reload();
    await page.locator("li", { hasText: REVOKED }).getByRole("button", { name: "Revoke" }).click();
    await expect(page.locator("li", { hasText: REVOKED })).toHaveCount(0);

    const invitee = await (await page.context().browser()!.newContext()).newPage();
    await invitee.goto(link);
    await expectAuthError(invitee, /invitation not found or already used/i);
  });

  test("inviting someone who already has an account yields a single invitation link", async ({ page }) => {
    await signInToOrg(page, ACME.id, MEMBER.email, MEMBER.password);
    await page.goto("/admin");
    await page.getByPlaceholder("new.user@example.com").fill(MEMBER.email);
    await page.getByRole("button", { name: `Invite to ${ACME.displayName}` }).click();
    await expect(page.getByText(/already have an account/i)).toBeVisible();
    await expect(page.getByLabel("1. Set your password")).toHaveCount(0);
    await expect(page.getByLabel("Accept the invitation")).toBeVisible();
  });
});

test("public sign-up is refused by the Authentication API", async () => {
  const res = await fetch(`https://${AUTH0_HOST}/dbconnections/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.AUTH0_CLIENT_ID,
      connection: process.env.AUTH0_DB_CONNECTION_NAME,
      email: `signup-attempt-${run}@example.com`,
      password: strongPassword(),
    }),
  });
  expect(res.status).toBe(400);
  expect((await res.json()).error).toMatch(/signup is disabled/i);
  void api; // helpers re-export
});
