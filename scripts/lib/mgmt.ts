// Tiny Management API client for the provisioning/verification scripts.
// Every call is logged as `METHOD /api/v2/path` so the output doubles as documentation.

const domain = process.env.AUTH0_DOMAIN;
if (!domain) throw new Error("AUTH0_DOMAIN is not set (see .env.provisioner.example)");
export const DOMAIN = domain;

let token: string | undefined;
export let quiet = false;
export const setQuiet = (q: boolean) => (quiet = q);

async function getToken(): Promise<string> {
  if (token) return token;
  const res = await fetch(`https://${domain}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: process.env.AUTH0_PROVISIONER_CLIENT_ID,
      client_secret: process.env.AUTH0_PROVISIONER_CLIENT_SECRET,
      audience: `https://${domain}/api/v2/`,
    }),
  });
  const body = (await res.json()) as { access_token?: string; error_description?: string };
  if (!body.access_token) throw new Error(`token request failed: ${body.error_description ?? res.status}`);
  return (token = body.access_token);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const SECRET_KEYS = new Set(["password", "client_secret"]);
const redact = (body: unknown) =>
  JSON.stringify(body, (k, v) => (SECRET_KEYS.has(k) ? "<redacted>" : v));

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  if (!quiet) {
    const shown = body === undefined ? "" : ` ${redact(body)}`;
    console.log(`  \x1b[36m${method.padEnd(6)}\x1b[0m /api/v2/${path}${shown}`);
  }
  const res = await fetch(`https://${domain}/api/v2/${path}`, {
    method,
    headers: { authorization: `Bearer ${await getToken()}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, `${method} ${path}: ${data?.message ?? res.statusText}`);
  return data as T;
}

/** GET that returns null on 404 instead of throwing. */
export async function find<T = any>(path: string): Promise<T | null> {
  try {
    return await api<T>("GET", path);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** All connections (checkpoint pagination). */
export async function allConnections(query = ""): Promise<any[]> {
  const out: any[] = [];
  let from: string | undefined;
  do {
    const page = await api<{ connections: any[]; next?: string }>(
      "GET",
      `connections?take=50${from ? `&from=${from}` : ""}${query}`,
    );
    out.push(...page.connections);
    from = page.next;
  } while (from);
  return out;
}

/** All clients of the tenant, excluding the global one. */
export async function allClients(): Promise<any[]> {
  const out: any[] = [];
  for (let page = 0; ; page++) {
    const res = await api<{ clients: any[]; total: number }>(
      "GET",
      `clients?is_global=false&include_totals=true&per_page=100&page=${page}`,
    );
    out.push(...res.clients);
    if (out.length >= res.total || res.clients.length === 0) return out;
  }
}
