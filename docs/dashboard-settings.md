# Every setting, three ways: Dashboard, Management API, and the check that proves it

Each row is one setting the design depends on. The **Dashboard** column tells you where to click,
the **API** column is the exact call [`scripts/provision.ts`](../scripts/provision.ts) makes,
and the **Check** column is the assertion in [`scripts/verify.ts`](../scripts/verify.ts) or the
end-to-end test that fails if the setting is wrong.

Dashboard paths are from the Auth0 Dashboard at the time of writing. Labels move occasionally;
the API field names are the stable reference.

## Shared database connection

| Setting | Dashboard | API | Check |
|---|---|---|---|
| Connection exists | Authentication → Database → **Create DB Connection** → name `B2B-Shared-DB` | `POST /api/v2/connections` `{"name":"B2B-Shared-DB","strategy":"auth0"}` | verify: `connection B2B-Shared-DB exists` |
| Public sign-up off | Authentication → Database → B2B-Shared-DB → Settings → **Disable Sign Ups** = on | `options.disable_signup: true` (on create, or `PATCH /api/v2/connections/{id}` with the full `options` object; needs `update:connections_options`) | verify: `public sign-up disabled`; verify and e2e: `POST /dbconnections/signup` returns `400 public signup is disabled` |

## Portal application

| Setting | Dashboard | API | Check |
|---|---|---|---|
| Regular Web App | Applications → Applications → **Create Application** → Regular Web Applications | `POST /api/v2/clients` `{"app_type":"regular_web"}` | verify: `app … exists` |
| Callback / logout / origins | Applications → *app* → Settings → **Allowed Callback URLs** `http://localhost:3000/auth/callback`, **Allowed Logout URLs** and **Allowed Web Origins** `http://localhost:3000` | `callbacks`, `allowed_logout_urls`, `web_origins` | e2e: every sign-in test |
| Application Login URI | Applications → *app* → Settings → **Application Login URI** (must be `https://`; `localhost` is rejected) | `initiate_login_uri` | verify: `Application Login URI set` |
| Organizations required | Applications → *app* → **Organizations** tab → Type of Users = **Business Users** | `organization_usage: "require"` | verify: `organizations required` |
| Login flow | Applications → *app* → Organizations → Login Flow = **Prompt for Credentials** | `organization_require_behavior: "post_login_prompt"` | verify: `org chosen at login` |
| OIDC conformant (required for the above) | Applications → *app* → Settings → Advanced → OAuth → **OIDC Conformant** = on | `oidc_conformant: true` | creating the app without it fails with *"Prompt for credentials is only available to OIDC conformant clients"* |
| **Only** the shared connection | Applications → *app* → **Connections** tab: B2B-Shared-DB on; everything else (google-oauth2, Username-Password-Authentication, …) off | `PATCH /api/v2/connections/{id}/clients` `[{"client_id":"…","status":true\|false}]` | verify: `only the shared connection is enabled`; e2e: no *Sign up* link, no *Continue with …* buttons |

## Organizations

| Setting | Dashboard | API | Check |
|---|---|---|---|
| Organization exists | Organizations → **Create Organization** → name `acme-database-org`, display name `Acme Database Org` | `POST /api/v2/organizations` `{"name","display_name"}` | verify: per-org checks |
| Connection enabled for the org | Organizations → *org* → **Connections** → Enable Connections → B2B-Shared-DB | `POST /api/v2/organizations/{id}/enabled_connections` `{"connection_id"}` | verify: `shared connection enabled` |
| No auto-membership | Organizations → *org* → Connections → B2B-Shared-DB → **Enable Auto-Membership** = off | `assign_membership_on_login: false` | verify: `no auto-membership`; e2e: *the account exists but cannot sign in to Acme before accepting* |
| No org-level sign-up | Organizations → *org* → Connections → B2B-Shared-DB → sign-up toggle = off | `is_signup_enabled: false` | verify: `org sign-up off`; e2e: no *Sign up* link |
| Show as a button | Organizations → *org* → Connections → B2B-Shared-DB → **Display connection as a button** | `show_as_button: true` | n/a |

## Management client the portal uses

| Setting | Dashboard | API | Check |
|---|---|---|---|
| M2M app | Applications → Applications → **Create Application** → Machine to Machine | `POST /api/v2/clients` `{"app_type":"non_interactive","grant_types":["client_credentials"]}` | n/a |
| Authorized for the Management API, least privilege | Applications → APIs → **Auth0 Management API** → Machine To Machine Applications → authorize → select scopes | `POST /api/v2/client-grants` `{"client_id","audience":"https://{tenant}/api/v2/","scope":[…]}` | e2e: the invite and revoke tests |

Scopes: `read:users`, `create:users`, `create:user_tickets`, `read:organizations`,
`read:organization_members`, `create:organization_invitations`, `read:organization_invitations`,
`delete:organization_invitations`.

## Runtime calls the portal makes per invitation

From [`app/src/app/admin/actions.ts`](../app/src/app/admin/actions.ts):

1. `GET /api/v2/users-by-email?email=…`: does the person already have an account on `B2B-Shared-DB`?
2. `POST /api/v2/users` `{"connection":"B2B-Shared-DB","email","password":<random>,"email_verified":false}`: only if not. The Management API can create users even though public sign-up is disabled.
3. `POST /api/v2/organizations/{org}/invitations` `{"inviter","invitee","client_id","connection_id","ttl_sec":604800,"send_invitation_email":false}`
4. `POST /api/v2/tickets/password-change` `{"user_id","result_url":<invite link>,"mark_email_as_verified":true}`: only for new accounts.

Revoking is `DELETE /api/v2/organizations/{org}/invitations/{id}`.

## Full provisioning trace

[`provision-run.log`](provision-run.log) is the verbatim output of `npm run provision` against
the demo tenant: every Management API call, in order.
