import { NextResponse, type NextRequest } from "next/server";

// Application Login URI (initiate_login_uri). Auth0 invitation links land here as
// /login?invitation=...&organization=...&organization_name=...
// Forward the invite's own organization + ticket to the SDK login handler.
export function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const target = new URL("/auth/login", request.nextUrl.origin);

  const organization = searchParams.get("organization");
  const invitation = searchParams.get("invitation");
  if (organization) target.searchParams.set("organization", organization);
  if (invitation) target.searchParams.set("invitation", invitation);
  target.searchParams.set("returnTo", "/dashboard");

  return NextResponse.redirect(target);
}
