import { NextResponse } from "next/server";
import { Auth0Client } from "@auth0/nextjs-auth0/server";

// Organization is passed per login (see /login and the org buttons),
// never pinned here, so invitations to any org can be accepted.
export const auth0 = new Auth0Client({
  authorizationParameters: {
    scope: "openid profile email",
  },
  // Show Auth0 errors (e.g. "user is not a member of the organization",
  // "invitation not found or already used") on the home page instead of a bare 500.
  async onCallback(error, ctx) {
    const base = ctx.appBaseUrl || process.env.APP_BASE_URL!;
    if (error) {
      const cause = (error as { cause?: { message?: string } }).cause;
      const url = new URL("/", base);
      url.searchParams.set("auth_error", cause?.message || error.message);
      return NextResponse.redirect(url);
    }
    return NextResponse.redirect(new URL(ctx.returnTo || "/dashboard", base));
  },
});
