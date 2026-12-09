# Database vs. enterprise SSO organizations, and where sign-up should happen

Follow-up questions from a review of this setup, with answers. The database results come from
this repo's sandbox ([`scripts/experiment-open-signup.ts`](../scripts/experiment-open-signup.ts),
[log](experiment-open-signup.log)). The SSO answers describe how Auth0 enterprise connections
work. **The sandbox has no real SSO connection:** "Contoso SSO Org" only stands in for one and
uses the same database connection as Acme.

## Q: Is the pattern (create account, invitation, set-password ticket) the same for an SSO org?

No. That pattern is only for **database** users.

- With an enterprise connection (SAML, OIDC, Entra ID, Okta Workforce, …), the user's Auth0
  profile is created automatically the first time they authenticate at the customer's identity
  provider. There's no Auth0 password, and the Management API can't pre-create users on an
  enterprise connection. So there's no set-password ticket.
- For an SSO organization, enable the enterprise connection **only on that organization** and
  turn on **auto-membership** (`assign_membership_on_login: true`). The customer's identity
  provider is then the gate: only people it lets into your app can sign in, and they become
  members on first sign-in. Invitations are optional.

## Q: Would users get two emails (invitation + password change)?

Not necessarily. `POST /api/v2/tickets/password-change` **doesn't send email**; it returns a URL.
Auth0 sends only the invitation email, and only when `send_invitation_email` is true. The demo
portal sends neither; it shows the links to the inviter.

With the open-sign-up model below, a database user gets **one** email, the invitation, and
creates their password on the invitation screen.

## Q: What about existing database organizations that are moving to SSO?

A user's first SSO sign-in creates a **separate** Auth0 profile (e.g. `samlp|…`, `waad|…`)
alongside their existing database profile (`auth0|…`). Organization membership belongs to a
specific user ID, so the old membership doesn't carry over by itself. Options:

1. **Auto-membership on the enterprise connection.** The new profile becomes a member on first
   sign-in. Your app then maps it to the existing app user by (organization ID, verified email).
2. **Account linking in a post-login Action.** On an SSO sign-in, look up the database user with
   the same email and link the SSO identity into it, keeping the database user ID as primary so
   your app's references stay stable. Only link when the email is verified, comes from that
   organization's connection, and matches the organization's domain. Otherwise linking becomes
   an account-takeover path.

Once a customer has migrated, disable the database connection for that organization.

## Q: Can someone who wasn't invited create an SSO account that has no org?

Only people the customer's own identity provider authenticates can create an enterprise-connection
profile, and only through that organization's login. With auto-membership on, those people
become members. Stray accounts with no organization are really a **database connection** issue,
covered next.

## Q: Should we allow sign-up at authentication and create users just-in-time in the app?

For database organizations, yes, **as long as auto-membership stays off**. We tested it.
Settings: connection `disable_signup: false`; organization `is_signup_enabled: false`,
`assign_membership_on_login: false`.

| Check | Result |
|---|---|
| Organization login page without an invitation | **No** *Sign up* link |
| Invitation for a person with no account | Auth0's own sign-up screen: *"Sign Up to accept … invitation to join Acme Database Org"*, email locked |
| After signing up through the invitation | Signed in to the portal dashboard and an Acme **member** |
| `POST /dbconnections/signup`, no invitation | **200**: an account is created, with no membership |

![Invitation sign-up screen](screenshots/experiment-open-signup-b-invitation.png)

So with this model there's **no pre-created account, no password ticket, and one email**.
Membership stays invite-only.

The trade-off: anyone can create *accounts* through the Authentication API. Those accounts have
no membership, and the app requires an organization (`organization_usage: "require"`), so they
can't sign in to anything. They're clutter, not access. Clean them up periodically, or try to
reject them in a Pre-User Registration Action (**not tested here**).

⚠️ **Never combine database sign-up with auto-membership.** Organization names and IDs can be
discovered, so anyone could sign up and immediately become a member.

## Recommended setup

| | Database organizations | Enterprise SSO organizations |
|---|---|---|
| Connection | Shared database, **sign-up on** | One enterprise connection per customer, enabled only on their organization |
| Organization sign-up (`is_signup_enabled`) | Off | n/a |
| Auto-membership | **Off** | **On** |
| How people get in | Auth0 invitation email, then sign up on the invitation screen | The customer's identity provider |
| Pre-created accounts / password tickets | None | None |
| Your app | Create the app user on first sign-in, scoped by `org_id` | Same, plus email-based mapping (or linking) for migrated users |

This repo's default stays the stricter variant (sign-up **off**, accounts created server-side),
because that's what was originally asked for and what `npm run verify` enforces. Switching to
the model above means changing `disableSignup` in [`scripts/config.ts`](../scripts/config.ts),
replacing the portal's invite action with a plain invitation call, and dropping the
"public sign-up refused" checks from `verify.ts` and the e2e suite.
