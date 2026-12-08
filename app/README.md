# B2B Portal (Next.js)

The demo app for this repo. See the [root README](../README.md) for setup.

- `src/lib/auth0.ts`: Auth0 client; the organization is passed per login, and auth errors are sent to the home page.
- `src/proxy.ts`: mounts `/auth/login`, `/auth/callback`, `/auth/logout`.
- `src/app/login/route.ts`: the Application Login URI; forwards `invitation` + `organization` to Auth0.
- `src/app/admin/actions.ts`: invite flow (create account, invitation, set-password ticket).
- `src/lib/mgmt.ts`: Management API calls made by the portal.
