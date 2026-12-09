# Invite-only B2B sign-in with Auth0 Organizations: what an invitation can and can't do

*How I set up a locked-down, multi-customer login on Auth0, tested a popular claim about
invitations, found it was wrong, built (and tested end to end) a pattern that works, and then
found a simpler one.*

---

## The goal

A B2B SaaS app with several customers, each an **Auth0 Organization**. Customers share one
username/password database. Nobody can register on their own: you get in only because someone
invited you, and only into the organization that invited you.

Concretely:

- One shared database connection, `B2B-Shared-DB`, with **Disable Sign Ups** turned on.
- Two organizations, *Acme Database Org* and *Contoso SSO Org*, both using that connection with
  org-level sign-up **off** and auto-membership **off**.
- Native organization invitations to bring people in.

## The claim I set out to test

A widely shared recipe for this setup says:

> the native invitation bypasses the global "Disable Signups" rule

In other words: lock the database, send an invitation, and Auth0 will still show the invitee a
*create your password* screen.

If true, that's ideal. The database stays closed to the public, and invitations are the one door.

## What actually happened

I provisioned exactly that and invited `test-db-user@example.com`, who did not exist yet. The
invitation link opened this:

> **You've Been Invited!** Log in to accept B2B Sandbox Admin's invitation to join Acme Database
> Org on B2B Invite Test App.

It's a **log-in** screen, not a sign-up screen. Any password fails with *Wrong email or
password*, because the account doesn't exist. The tenant logs agree (`fu`, *Wrong email or
password*, on `B2B-Shared-DB`).

**With sign-up disabled on the connection, an invitation does not create accounts. It only
grants membership to an account that already exists.** (Keep the condition in mind. It turns
out to matter: see [*A simpler model*](#a-simpler-model-let-the-invitation-be-the-sign-up) below.)

The lockdown half of the claim does hold. Opening the organization's login page without an
invitation shows no *Sign up* link at all.

## The pattern that works: the admin creates the account, the invitation grants membership

Public sign-up stays off everywhere. Account creation moves to the server, where the Management
API is allowed to create users on a connection whose public sign-up is disabled.

When an org member invites someone, the portal:

1. **Looks the person up** (`GET /api/v2/users-by-email`).
2. **Creates the account if needed** (`POST /api/v2/users` on `B2B-Shared-DB` with a random
   throwaway password and `email_verified: false`).
3. **Creates a native invitation** (`POST /api/v2/organizations/{org}/invitations`). Membership
   is granted only when it's accepted.
4. **For new accounts, issues a set-password ticket** (`POST /api/v2/tickets/password-change`
   with `mark_email_as_verified: true`).

![The invite page after inviting a new person](screenshots/02-invite-created.png)

The invitee sets a password, then opens the invitation, logs in with their email pre-filled and
locked, and lands in the org:

![Invitation login](screenshots/03-invitation-login.png)

![Dashboard after accepting](screenshots/04-dashboard-after-accepting.png)

Why this is the right split:

- **Accounts** are a tenant-level fact, created only by trusted server code.
- **Membership** is a per-organization fact, granted only by accepting an invitation. With
  `assign_membership_on_login: false`, having an account isn't enough to get into an org. I test
  exactly that.

![Signed-in user who isn't a member is refused](screenshots/05-not-a-member.png)

## Five things that bit me (so they don't bite you)

### 1. New applications quietly get every "enable for new apps" connection

When I created the portal app, Auth0 automatically enabled **Username-Password-Authentication**
and **google-oauth2** for it. A login without an `organization` parameter then showed a working
**Sign up** link and *Continue with Google*, on the very app meant to be invite-only.

**Fix:** turn off every connection except the shared one for the app (Applications → *app* →
Connections, or `PATCH /api/v2/connections/{id}/clients`). The provisioning script enforces this
on every run, and a check fails if anything else is enabled.

### 2. `/dbconnections/signup` doesn't care which connections your app has enabled

While writing the verification script, I called the public sign-up endpoint with the portal's
`client_id` and `connection: "Username-Password-Authentication"`, a connection I'd *disabled* for
that app. It returned **200 and created the user**.

On this tenant, at least, the Authentication API's sign-up endpoint only honors the
**connection's** own *Disable Sign Ups* flag. Disabling a connection for your app doesn't stop
someone from minting accounts on it with your app's client ID. Those accounts can't get into
your orgs, but they do exist in your tenant. The verify script now flags any database connection
with public sign-up on (without creating test accounts). I deleted the one the probe created.

### 3. Invitations need an `https` Application Login URI, and `localhost` is rejected

Creating an invitation requires the app to have an **Application Login URI**
(`initiate_login_uri`), or a tenant-wide default login route. It must be `https`, and
`https://localhost` is refused. For local development I used a placeholder and had the portal
build its own invitation links (`{APP_BASE_URL}/login?invitation=…&organization=…`). Deployed,
it's just `https://your-app/login`.

The portal's `/login` route forwards the invitation's **own** `organization` and `invitation` to
`/authorize`. Never substitute a default organization there.

### 4. The password-change `result_url` didn't redirect

I tried chaining the flow: set a password, then get redirected to the invitation. Auth0's
*Password Changed!* page didn't redirect. So the portal hands the invitee both links, numbered.
One link would be nicer. Two that always work are better.

### 5. Connection `options` are invisible without `read:connections_options`

My first provisioning client could read connections but saw an empty `options` object, so it
"detected drift" on `disable_signup` and tried to fix it. Reading and writing connection options
needs `read:connections_options` / `update:connections_options`. Also, `PATCH` **replaces**
`options` wholesale, so always send the full existing object back with your change.

## Testing it for real

Everything above is enforced by two layers of tests in the repo.

**Tenant checks** (`npm run verify`, read-only, 14 checks): connection sign-up disabled; app
requires organizations, has a login URI, and has *only* the shared connection; each org has the
connection with sign-up and auto-membership off; the Authentication API refuses a public sign-up.

**End-to-end** (`npm run test:e2e`, Playwright driving Chrome through the real Auth0 Universal
Login pages, 14 tests):

| Area | Test |
|---|---|
| Closed to the public | Acme and Contoso login pages show no *Sign up* link and no social buttons |
| | Signed-out visitors to `/admin` and `/dashboard` land on the org picker |
| Membership | A member signs in to their organization |
| | The same user is refused by an organization they don't belong to |
| | An unknown invitation ticket is rejected |
| Invitation lifecycle | A member invites a new person: account created, invitation pending, not a member yet |
| | The account exists but **cannot sign in to the org before accepting** |
| | Accepting the invitation signs them in and makes them a member |
| | An accepted invitation can't be used again |
| | Membership in Acme doesn't grant access to Contoso |
| | A revoked invitation is rejected |
| | Inviting someone who already has an account yields a single link |
| API | Public sign-up is refused by the Authentication API |

Each run creates its own timestamped invitees and deletes them afterwards. The final run:
**14/14 tenant checks, 14/14 end-to-end tests passed.**

## Seeing every setting

Dashboards are hard to diff. This repo treats the tenant as code:

- [`scripts/provision.ts`](../scripts/provision.ts) is idempotent and **logs every Management
  API call** it makes. [`provision-run.log`](provision-run.log) is a real trace.
- [`dashboard-settings.md`](dashboard-settings.md) maps every setting to where it lives in the
  Dashboard, the API field that controls it, and the check that proves it.

## A simpler model: let the invitation be the sign-up

A reviewer asked the obvious next question: what if we *allow* sign-up on the connection, keep
org-level sign-up and auto-membership off, and create app users just-in-time? I tested exactly
that ([script](../scripts/experiment-open-signup.ts), [log](experiment-open-signup.log)):

| Check | Result |
|---|---|
| Organization login page without an invitation | Still **no** *Sign up* link |
| Invitation for someone with no account | Auth0's own sign-up screen, email locked |
| After signing up through the invitation | Signed in and an organization **member** |
| `POST /dbconnections/signup`, no invitation | **200**: an account, but no membership |

![Invitation sign-up screen](screenshots/experiment-open-signup-b-invitation.png)

There's no server-side account creation, no set-password ticket, and one email (Auth0's
invitation). Membership is still invite-only. The cost is that anyone can create orphan
*accounts* through the Authentication API. They can't get into any organization, because the
app requires one and auto-membership is off. For most teams that's a better trade than running
your own account-creation flow. Just **never** pair database sign-up with auto-membership, or
anyone can join any organization they can name.

Enterprise SSO organizations don't fit either database pattern. Profiles are created at the
customer's identity provider on first sign-in, so there's nothing to pre-create and no password.
Enable the enterprise connection only on that organization and turn auto-membership **on**: the
identity provider is the gate. The details, including migrating existing database users to SSO
(linking vs. mapping by email), are in [sso-and-signup-models.md](sso-and-signup-models.md).

## Takeaways

- Turning off org-level sign-up and auto-membership is what makes *membership* invite-only.
  The connection's sign-up flag only decides **who creates the account**: with it off, your
  server does (then invites); with it on, the invitee does, on the invitation screen.
- For database orgs, letting the invitation be the sign-up is usually simpler: one email, no
  tickets, orphan accounts with no access. For SSO orgs, let the identity provider gate entry
  with auto-membership on.
- Keep **accounts** (tenant) and **membership** (organization) separate. Turn off
  auto-membership so an account alone never opens an org.
- Audit which connections each app has enabled. New apps inherit more than you'd think.
- The Authentication API's sign-up endpoint follows the **connection's** flag, not the app's
  connection list. Lock every database you don't want public.
- Test the negative paths: the wrong org, a reused invitation, a revoked one, an account that
  exists but wasn't invited. They're where invite-only systems leak.
