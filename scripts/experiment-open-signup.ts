// Experiment: what changes if public sign-up is allowed on the shared connection while the
// organizations keep sign-up and auto-membership off?
//
// Temporarily sets disable_signup=false on the shared connection, then:
//   A. opens an org login page without an invitation (is there a "Sign up" link?)
//   B. opens an invitation for someone with no account (log-in or sign-up screen?)
//   C. completes sign-up through the invitation (are they a member afterwards?)
//   D. calls /dbconnections/signup directly, with no invitation (is an account created?)
// The setting is always restored, and every account and invitation it creates is deleted.
//
// Needs the portal running (npm run dev). Usage: npm run experiment:open-signup
import { chromium } from "@playwright/test";
import { api, setQuiet } from "./lib/mgmt.ts";

process.loadEnvFile("app/.env.local");
setQuiet(true);
const CONN = process.env.AUTH0_DB_CONNECTION_ID!;
const HOST = process.env.AUTH0_DOMAIN!;
const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const ACME = (JSON.parse(process.env.AUTH0_ORGS!) as { id: string; name: string }[]).find(
  (o) => o.name === "acme-database-org",
)!.id;

const run = Date.now();
const invitee = `exp-invitee-${run}@example.com`;
const floating = `exp-floating-${run}@example.com`;
const password = `Exp-${crypto.randomUUID()}-Zz9!`;
const shot = "docs/screenshots/experiment-open-signup";
const result: Record<string, unknown> = {};

const original = (await api("GET", `connections/${CONN}`)).options;
try {
  await api("PATCH", `connections/${CONN}`, { options: { ...original, disable_signup: false } });
  const inv = await api("POST", `organizations/${ACME}/invitations`, {
    inviter: { name: "Experiment" },
    invitee: { email: invitee },
    client_id: process.env.AUTH0_CLIENT_ID,
    connection_id: CONN,
    ttl_sec: 3600,
    send_invitation_email: false,
  });
  const browser = await chromium.launch({ channel: "chrome" });

  const a = await (await browser.newContext()).newPage();
  await a.goto(`${BASE}/auth/login?organization=${ACME}`);
  await a.waitForURL((u) => u.host === HOST);
  await a.waitForLoadState("networkidle");
  result.A_orgLoginShowsSignUpLink = (await a.getByRole("link", { name: /sign up/i }).count()) > 0;
  await a.screenshot({ path: `${shot}-a-org-login.png` });

  const b = await (await browser.newContext()).newPage();
  await b.goto(`${BASE}/login?invitation=${inv.ticket_id}&organization=${ACME}`);
  await b.waitForURL((u) => u.host === HOST);
  await b.waitForLoadState("networkidle");
  result.B_invitationScreen = (await b.locator("main").innerText()).split("\n").filter(Boolean).slice(0, 2);
  await b.screenshot({ path: `${shot}-b-invitation.png` });

  await b.locator("input[type=password]").first().fill(password);
  await b.locator("button[type=submit][name=action]").first().click();
  await b.waitForURL((u) => u.host !== HOST, { timeout: 30_000 });
  await b.waitForLoadState("networkidle");
  result.C_landedOn = new URL(b.url()).pathname;
  const members = await api<{ email: string }[]>("GET", `organizations/${ACME}/members?fields=email`);
  result.C_isMemberAfterSignUp = members.some((m) => m.email === invitee);
  await b.screenshot({ path: `${shot}-c-dashboard.png` });
  await browser.close();

  const res = await fetch(`https://${HOST}/dbconnections/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.AUTH0_CLIENT_ID,
      connection: process.env.AUTH0_DB_CONNECTION_NAME,
      email: floating,
      password,
    }),
  });
  result.D_directSignUpStatus = res.status;
} finally {
  await api("PATCH", `connections/${CONN}`, { options: { ...original, disable_signup: original.disable_signup } });
  result.restored_disable_signup = (await api("GET", `connections/${CONN}`)).options.disable_signup;
  // Exact-address cleanup. users-by-email does not depend on the search index.
  for (const email of [invitee, floating]) {
    for (const u of await api<{ user_id: string }[]>("GET", `users-by-email?email=${encodeURIComponent(email)}`))
      await api("DELETE", `users/${encodeURIComponent(u.user_id)}`);
  }
  const invs = await api<{ id: string; invitee: { email: string } }[]>("GET", `organizations/${ACME}/invitations`);
  for (const i of invs.filter((i) => i.invitee.email === invitee))
    await api("DELETE", `organizations/${ACME}/invitations/${i.id}`);
  console.log(JSON.stringify(result, null, 2));
}
