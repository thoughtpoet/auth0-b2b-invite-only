import { expect, type Page } from "@playwright/test";
import { api } from "../../scripts/lib/mgmt.ts";

export const ORGS: { id: string; name: string; displayName: string }[] = JSON.parse(process.env.AUTH0_ORGS!);
export const ACME = ORGS.find((o) => o.name === "acme-database-org")!;
export const CONTOSO = ORGS.find((o) => o.name === "contoso-sso-org")!;
export const MEMBER = { email: process.env.TEST_DB_USER_EMAIL!, password: process.env.TEST_DB_USER_PASSWORD! };
export const AUTH0_HOST = process.env.AUTH0_DOMAIN!;

export { api };

/** Fill the Auth0 Universal Login form. The email field is pre-filled and locked on invitations. */
export async function submitLogin(page: Page, email: string, password: string) {
  await page.waitForURL((u) => u.host === AUTH0_HOST);
  const username = emailField(page);
  await expect(username).toBeVisible();
  if (await username.isEditable()) await username.fill(email);
  await page.locator('input[type=password]').first().fill(password);
  await page.locator('button[type=submit][name=action]').first().click();
}

/** The email textbox; its id and label differ between the login and invitation screens. */
export const emailField = (page: Page) => page.getByRole("textbox", { name: /email/i }).first();

export async function signInToOrg(page: Page, orgId: string, email: string, password: string) {
  await page.goto("/");
  await page.locator(`a[href^="/auth/login?organization=${orgId}"]`).click();
  await submitLogin(page, email, password);
}

export const strongPassword = () => `E2e-${crypto.randomUUID()}-Zz9!`;

export async function memberEmails(orgId: string): Promise<string[]> {
  const members = await api<{ email: string }[]>("GET", `organizations/${orgId}/members?fields=email`);
  return members.map((m) => m.email);
}

export async function deleteUserByEmail(email: string) {
  const users = await api<{ user_id: string }[]>("GET", `users-by-email?email=${encodeURIComponent(email)}`);
  for (const u of users) await api("DELETE", `users/${encodeURIComponent(u.user_id)}`);
}

export async function revokeInvitationsFor(orgId: string, email: string) {
  const invs = await api<{ id: string; invitee: { email: string } }[]>("GET", `organizations/${orgId}/invitations`);
  for (const i of invs.filter((i) => i.invitee.email === email))
    await api("DELETE", `organizations/${orgId}/invitations/${i.id}`);
}

export async function expectAuthError(page: Page, pattern: RegExp) {
  await page.waitForURL((u) => u.host !== AUTH0_HOST && u.pathname === "/");
  await expect(page.getByText(/Sign-in failed:/)).toBeVisible();
  await expect(page.getByText(pattern)).toBeVisible();
}

/** Named screenshot for the docs (docs/screenshots/<name>.png). */
export const shot = (page: Page, name: string) =>
  page.screenshot({ path: `docs/screenshots/${name}.png` });
