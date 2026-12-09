# Invite-only B2B sign-in with Auth0 Organizations

A tested reference setup for multi-customer, **invite-only** login on Auth0:

- One shared database connection with public sign-up **disabled**.
- One Auth0 Organization per customer, with org-level sign-up and auto-membership **off**.
- A Next.js portal where org members invite people. The server creates the account, and a
  native organization invitation grants membership.

📝 **Read the write-up:** [docs/blog-post.md](docs/blog-post.md). It covers why an invitation
alone does *not* bypass "Disable Sign Ups", when the invitation itself can be the sign-up, and
five pitfalls found along the way.

🔀 **Database vs. SSO organizations, and a simpler sign-up model:**
[docs/sso-and-signup-models.md](docs/sso-and-signup-models.md). It covers whether the invite flow
applies to SSO orgs, how many emails users get, migrating database users to SSO, and a tested
variant where the invitation itself is the sign-up.

🗺️ **Every setting, three ways:** [docs/dashboard-settings.md](docs/dashboard-settings.md) maps
each one to the Dashboard location, the Management API call, and the check that proves it.

## What's here

| Path | What it is |
|---|---|
| [`scripts/provision.ts`](scripts/provision.ts) | Idempotent tenant provisioning. Logs every Management API call ([sample run](docs/provision-run.log)). |
| [`scripts/verify.ts`](scripts/verify.ts) | Read-only tenant checks (14) ([sample run](docs/verify-run.log)). |
| [`scripts/experiment-open-signup.ts`](scripts/experiment-open-signup.ts) | Temporarily allows sign-up on the connection to test invitation sign-up, then restores it ([log](docs/experiment-open-signup.log)). Needs the portal running. |
| [`tests/e2e/`](tests/e2e/invite-only.spec.ts) | 14 Playwright tests through the real Auth0 Universal Login. |
| [`app/`](app) | Next.js 16 portal using `@auth0/nextjs-auth0` v4. |
| [`docs/screenshots/`](docs/screenshots) | Screenshots captured by the e2e run. |

## Setup

Requirements: Node 22.18+ (TypeScript scripts run natively), Google Chrome (the tests use it
instead of downloading browsers), and an Auth0 tenant.

1. **Create a provisioner client.** In the Dashboard, Applications → Create Application →
   Machine to Machine, authorize it for the **Auth0 Management API** with these scopes:

   `read:connections create:connections update:connections read:connections_options update:connections_options read:clients create:clients update:clients read:client_keys read:client_grants create:client_grants update:client_grants read:organizations create:organizations update:organizations read:organization_connections create:organization_connections update:organization_connections read:organization_members create:organization_members delete:organization_members read:organization_invitations create:organization_invitations delete:organization_invitations read:users create:users update:users delete:users create:user_tickets read:logs`

   Copy `.env.provisioner.example` to `.env.provisioner` and fill it in. This client is only
   for scripts and tests. The portal gets its own least-privilege client.

2. **Provision the tenant** and write the portal's env file:

   ```bash
   npm install && npm install --prefix app
   npm run provision -- --write-env
   ```

3. **Verify it:**

   ```bash
   npm run verify
   ```

4. **Seed a first member.** Organizations start empty, so someone has to be first. Create a user
   on `B2B-Shared-DB` and add them to Acme (Dashboard: Organizations → Acme → Members, or
   `POST /api/v2/organizations/{id}/members`). Put their credentials in `.env.test-user` (see the
   `.example`).

5. **Run the portal** at http://localhost:3000:

   ```bash
   npm run dev
   ```

6. **Run everything:**

   ```bash
   npm test
   ```

   The tests create timestamped `new-hire-…@example.com` / `revoked-…@example.com` users and
   delete them afterwards.

## Deploying

Set `APP_BASE_URL` to your https URL and re-run `npm run provision -- --write-env`. That adds the
callback URL, logout URL and web origin, and sets the Application Login URI to
`https://…/login`, so the invitation URLs Auth0 itself generates work too.

## Security notes

- `.env*` files are git-ignored. The portal's Management client only has the eight scopes the
  invite flow needs.
- Members can invite only into the organization they're signed in to (checked server-side from
  the session's `org_id`).
- `/dbconnections/signup` follows the **connection's** *Disable Sign Ups* flag, not your app's
  connection list. `npm run verify` warns about any other database connection that allows
  public sign-up.
