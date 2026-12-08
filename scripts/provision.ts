// Idempotently provisions the invite-only B2B setup on an Auth0 tenant.
// Re-running it only changes what drifted. Usage: npm run provision [-- --write-env]
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { api, find, allConnections, allClients, DOMAIN } from "./lib/mgmt.ts";
import { CONFIG, APP_BASE_URL } from "./config.ts";

const step = (title: string) => console.log(`\n\x1b[1m${title}\x1b[0m`);
const note = (msg: string) => console.log(`  \x1b[2m→ ${msg}\x1b[0m`);

// 1. Shared database connection with public sign-up disabled ------------------------------
step("1. Shared database connection");
const listed = (await allConnections(`&strategy=auth0&name=${CONFIG.connection.name}`))[0];
// The list response omits `options`, so read the full connection before comparing.
let conn = listed ? await api("GET", `connections/${listed.id}`) : null;
if (!conn) {
  conn = await api("POST", "connections", {
    name: CONFIG.connection.name,
    strategy: "auth0",
    options: { disable_signup: CONFIG.connection.disableSignup },
  });
  note(`created ${conn.id}`);
} else if (conn.options?.disable_signup !== CONFIG.connection.disableSignup) {
  // PATCH replaces `options` wholesale, so send the existing options back with the change.
  // Needs the update:connections_options scope.
  await api("PATCH", `connections/${conn.id}`, {
    options: { ...conn.options, disable_signup: CONFIG.connection.disableSignup },
  });
  note(`disable_signup set on ${conn.id}`);
} else note(`${conn.id} already has disable_signup=true`);

// 2. The portal application ----------------------------------------------------------------
step("2. Portal application (Regular Web App, organizations required)");
const clients = await allClients();
const appSettings = {
  callbacks: CONFIG.app.callbacks,
  allowed_logout_urls: CONFIG.app.logoutUrls,
  web_origins: [APP_BASE_URL],
  initiate_login_uri: CONFIG.app.initiateLoginUri,
  oidc_conformant: true,
  organization_usage: "require",
  organization_require_behavior: "post_login_prompt",
  grant_types: ["authorization_code", "refresh_token"],
};
let app = clients.find((c) => c.name === CONFIG.app.name);
if (!app) {
  app = await api("POST", "clients", { name: CONFIG.app.name, app_type: "regular_web", ...appSettings });
  note(`created ${app.client_id}`);
} else {
  await api("PATCH", `clients/${app.client_id}`, appSettings);
  note(`settings enforced on ${app.client_id}`);
}

// 3. Only the shared connection may be used by the portal ---------------------------------
step("3. Connections enabled for the portal");
// New apps are auto-enabled on connections that have "enable for new applications" on, which
// would expose a public sign-up form (e.g. Username-Password-Authentication) or social login.
for (const c of await allConnections()) {
  const enabled = await api<{ clients: { client_id: string }[] }>("GET", `connections/${c.id}/clients`);
  const isOn = enabled.clients.some((x) => x.client_id === app.client_id);
  const shouldBeOn = c.id === conn.id;
  if (isOn !== shouldBeOn) {
    await api("PATCH", `connections/${c.id}/clients`, [{ client_id: app.client_id, status: shouldBeOn }]);
    note(`${shouldBeOn ? "enabled" : "disabled"} ${c.name}`);
  }
}

// 4. Organizations, each with the shared connection in invite-only mode ------------------
step("4. Organizations");
const orgs: { id: string; name: string; displayName: string }[] = [];
for (const o of CONFIG.organizations) {
  let org = await find(`organizations/name/${o.name}`);
  if (!org) {
    org = await api("POST", "organizations", o);
    note(`created ${org.id}`);
  } else note(`${o.name} exists (${org.id})`);
  orgs.push({ id: org.id, name: org.name, displayName: org.display_name });

  const orgConn = { assign_membership_on_login: false, is_signup_enabled: false, show_as_button: true };
  const existing = await find(`organizations/${org.id}/enabled_connections/${conn.id}`);
  if (!existing) {
    await api("POST", `organizations/${org.id}/enabled_connections`, { connection_id: conn.id, ...orgConn });
    note(`enabled ${CONFIG.connection.name} on ${o.name}`);
  } else if (existing.assign_membership_on_login || existing.is_signup_enabled) {
    await api("PATCH", `organizations/${org.id}/enabled_connections/${conn.id}`, orgConn);
    note(`made ${CONFIG.connection.name} invite-only on ${o.name}`);
  }
}

// 5. Machine-to-machine client the portal uses for invitations --------------------------
step("5. Management client for the portal");
let mgmtApp = clients.find((c) => c.name === CONFIG.managementApp.name);
if (!mgmtApp) {
  mgmtApp = await api("POST", "clients", {
    name: CONFIG.managementApp.name,
    app_type: "non_interactive",
    grant_types: ["client_credentials"],
  });
  note(`created ${mgmtApp.client_id}`);
}
const audience = `https://${DOMAIN}/api/v2/`;
const grants = await api<any[]>("GET", `client-grants?client_id=${mgmtApp.client_id}&audience=${encodeURIComponent(audience)}`);
if (!grants.length) {
  await api("POST", "client-grants", { client_id: mgmtApp.client_id, audience, scope: CONFIG.managementApp.scopes });
  note("granted Management API scopes");
} else if (CONFIG.managementApp.scopes.some((s) => !grants[0].scope.includes(s))) {
  await api("PATCH", `client-grants/${grants[0].id}`, {
    scope: [...new Set([...grants[0].scope, ...CONFIG.managementApp.scopes])],
  });
  note("added missing Management API scopes");
} else note("scopes already granted");

// Summary / optional env file for the portal --------------------------------------------
step("Done");
console.log(JSON.stringify({ connection: conn.id, app: app.client_id, managementApp: mgmtApp.client_id, orgs }, null, 2));

if (process.argv.includes("--write-env")) {
  const path = "app/.env.local";
  // Keep the session secret stable across runs so existing sessions survive.
  const prevSecret = existsSync(path) ? readFileSync(path, "utf8").match(/^AUTH0_SECRET=(.*)$/m)?.[1] : undefined;
  const secrets = await Promise.all(
    [app.client_id, mgmtApp.client_id].map((id) => api("GET", `clients/${id}?fields=client_secret`)),
  );
  const env = [
    `AUTH0_DOMAIN=${DOMAIN}`,
    `AUTH0_CLIENT_ID=${app.client_id}`,
    `AUTH0_CLIENT_SECRET=${secrets[0].client_secret}`,
    `AUTH0_SECRET=${prevSecret ?? randomBytes(32).toString("hex")}`,
    `APP_BASE_URL=${APP_BASE_URL}`,
    `AUTH0_MGMT_CLIENT_ID=${mgmtApp.client_id}`,
    `AUTH0_MGMT_CLIENT_SECRET=${secrets[1].client_secret}`,
    `AUTH0_DB_CONNECTION_ID=${conn.id}`,
    `AUTH0_DB_CONNECTION_NAME=${CONFIG.connection.name}`,
    `AUTH0_ORGS=${JSON.stringify(orgs)}`,
  ].join("\n");
  writeFileSync(path, env + "\n", { mode: 0o600 });
  note(`wrote ${path}`);
}
