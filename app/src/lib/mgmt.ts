import "server-only";

// Minimal Auth0 Management API client (client-credentials token, cached in memory).
const domain = process.env.AUTH0_DOMAIN!;
let cached: { token: string; exp: number } | null = null;

export const mgmtConfigured = () =>
  Boolean(process.env.AUTH0_MGMT_CLIENT_ID && process.env.AUTH0_MGMT_CLIENT_SECRET);

async function token(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const res = await fetch(`https://${domain}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: process.env.AUTH0_MGMT_CLIENT_ID,
      client_secret: process.env.AUTH0_MGMT_CLIENT_SECRET,
      audience: `https://${domain}/api/v2/`,
    }),
    cache: "no-store",
  });
  const body = await res.json();
  if (!res.ok) throw new MgmtError(res.status, body.error_description || body.error || "token request failed");
  cached = { token: body.access_token, exp: Date.now() + body.expires_in * 1000 };
  return cached.token;
}

export class MgmtError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function mgmt<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://${domain}/api/v2/${path}`, {
    method,
    headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new MgmtError(res.status, data?.message || res.statusText);
  return data as T;
}

export type Member = { user_id: string; email: string; name: string; picture?: string };
export type Invitation = {
  id: string;
  ticket_id: string;
  invitee: { email: string };
  inviter: { name: string };
  created_at: string;
  expires_at: string;
};

export const listMembers = (orgId: string) =>
  mgmt<Member[]>("GET", `organizations/${orgId}/members?fields=user_id,email,name,picture`);

export const listInvitations = (orgId: string) =>
  mgmt<Invitation[]>("GET", `organizations/${orgId}/invitations`);
