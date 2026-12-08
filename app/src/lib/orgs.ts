// Organizations this app serves, written to AUTH0_ORGS by `npm run provision -- --write-env`.
export type Org = { id: string; name: string; displayName: string };

const BLURBS: Record<string, string> = {
  "acme-database-org": "Username and password users on the shared, invite-only database.",
  "contoso-sso-org": "Stands in for an enterprise SSO customer.",
};

export const ORGS: Org[] = JSON.parse(process.env.AUTH0_ORGS ?? "[]");
export const blurb = (org: Org) => BLURBS[org.name] ?? "";
export const orgById = (id?: string) => ORGS.find((o) => o.id === id);
