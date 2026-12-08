// Read-only checks that the tenant matches the invite-only design. Exit code 1 on any failure.
// Usage: npm run verify
import { api, allConnections, allClients, setQuiet, DOMAIN } from "./lib/mgmt.ts";
import { CONFIG } from "./config.ts";

setQuiet(!process.argv.includes("--show-calls"));
const results: { ok: boolean; name: string; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail?: string) => results.push({ ok, name, detail });

const conn = (await allConnections(`&strategy=auth0&name=${CONFIG.connection.name}`))[0];
check(`connection ${CONFIG.connection.name} exists`, !!conn);
const full = await api("GET", `connections/${conn.id}`);
check("connection: public sign-up disabled (disable_signup)", full.options?.disable_signup === true);

const clients = await allClients();
const app = clients.find((c) => c.name === CONFIG.app.name);
check(`app ${CONFIG.app.name} exists`, !!app);
check("app: organizations required (organization_usage=require)", app.organization_usage === "require", app.organization_usage);
check("app: org chosen at login (organization_require_behavior)", !!app.organization_require_behavior, app.organization_require_behavior);
check("app: Application Login URI set (needed for invitations)", !!app.initiate_login_uri, app.initiate_login_uri);

const enabledFor: string[] = [];
for (const c of await allConnections()) {
  const { clients: on } = await api<{ clients: { client_id: string }[] }>("GET", `connections/${c.id}/clients`);
  if (on.some((x) => x.client_id === app.client_id)) enabledFor.push(c.name);
}
check(
  "app: only the shared connection is enabled (no social, no default DB)",
  enabledFor.length === 1 && enabledFor[0] === CONFIG.connection.name,
  enabledFor.join(", "),
);

for (const o of CONFIG.organizations) {
  const org = await api("GET", `organizations/name/${o.name}`);
  const oc = await api("GET", `organizations/${org.id}/enabled_connections/${conn.id}`).catch(() => null);
  check(`${o.name}: shared connection enabled`, !!oc);
  check(`${o.name}: org sign-up off (is_signup_enabled=false)`, oc?.is_signup_enabled === false);
  check(`${o.name}: no auto-membership (assign_membership_on_login=false)`, oc?.assign_membership_on_login === false);
}

// Public sign-up must be refused by the Authentication API itself, not just hidden in the UI.
{
  const email = `signup-probe-${Date.now()}@example.com`;
  const res = await fetch(`https://${DOMAIN}/dbconnections/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_id: app.client_id,
      connection: CONFIG.connection.name,
      email,
      password: `Probe-${crypto.randomUUID()}-9!`,
    }),
  });
  const body = await res.json().catch(() => ({}));
  check(
    `public sign-up via /dbconnections/signup refused (${CONFIG.connection.name})`,
    !res.ok,
    `${res.status} ${body.error ?? body.description ?? ""}`.trim(),
  );
  if (res.ok) {
    // Never leave a probe account behind.
    const [u] = await api<any[]>("GET", `users-by-email?email=${encodeURIComponent(email)}`);
    if (u) await api("DELETE", `users/${encodeURIComponent(u.user_id)}`);
  }
}

// Other database connections are outside this design, but /dbconnections/signup does not check
// whether a connection is enabled for the client_id it is given, so flag any that allow sign-up.
const warnings: string[] = [];
for (const c of await allConnections("&strategy=auth0")) {
  if (c.name === CONFIG.connection.name) continue;
  const other = await api("GET", `connections/${c.id}`);
  if (!other.options?.disable_signup)
    warnings.push(`${c.name} allows public sign-up. Accounts made there cannot reach the portal's orgs, but they exist in the tenant.`);
}

const width = Math.max(...results.map((r) => r.name.length));
for (const r of results) {
  const mark = r.ok ? "\x1b[32mPASS\x1b[0m" : "\x1b[31mFAIL\x1b[0m";
  console.log(`${mark}  ${r.name.padEnd(width)}  ${r.detail ? `\x1b[2m${r.detail}\x1b[0m` : ""}`);
}
const failed = results.filter((r) => !r.ok).length;
for (const w of warnings) console.log(`\x1b[33mWARN\x1b[0m  ${w}`);
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
