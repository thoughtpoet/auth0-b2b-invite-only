// Desired tenant state. Everything the provisioning script creates or enforces lives here.

export const APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";

// Auth0 requires an https Application Login URI. Local dev can't satisfy that, so a
// placeholder is used until the portal is deployed; the portal builds its own invite links.
export const INITIATE_LOGIN_URI = APP_BASE_URL.startsWith("https://")
  ? `${APP_BASE_URL}/login`
  : "https://example.com/login";

export const CONFIG = {
  connection: {
    name: "B2B-Shared-DB",
    // Dashboard: Authentication > Database > B2B-Shared-DB > "Disable Sign Ups"
    disableSignup: true,
  },
  app: {
    name: "B2B Invite Test App",
    callbacks: [`${APP_BASE_URL}/auth/callback`],
    logoutUrls: [APP_BASE_URL],
    initiateLoginUri: INITIATE_LOGIN_URI,
  },
  managementApp: {
    name: "B2B Invite Test App (Management)",
    // Only what the portal's invite page needs.
    scopes: [
      "read:users",
      "create:users",
      "create:user_tickets",
      "read:organizations",
      "read:organization_members",
      "create:organization_invitations",
      "read:organization_invitations",
      "delete:organization_invitations",
    ],
  },
  organizations: [
    { name: "acme-database-org", display_name: "Acme Database Org" },
    { name: "contoso-sso-org", display_name: "Contoso SSO Org" },
  ],
} as const;
