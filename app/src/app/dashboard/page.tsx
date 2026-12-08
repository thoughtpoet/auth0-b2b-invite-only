import { redirect } from "next/navigation";
import { auth0 } from "@/lib/auth0";
import { orgById } from "@/lib/orgs";
import { listMembers, mgmtConfigured, type Member } from "@/lib/mgmt";

export default async function Dashboard() {
  const session = await auth0.getSession();
  if (!session) redirect("/");

  const orgId = session.user.org_id as string | undefined;
  const org = orgById(orgId);

  let members: Member[] | null = null;
  let membersError: string | null = null;
  if (org && mgmtConfigured()) {
    try {
      members = await listMembers(org.id);
    } catch (e) {
      membersError = e instanceof Error ? e.message : String(e);
    }
  }

  return (
    <div className="space-y-8">
      <section>
        <p className="text-sm text-zinc-500">Organization</p>
        <h1 className="text-2xl font-semibold tracking-tight">{org?.displayName ?? "No organization"}</h1>
        <p className="font-mono text-xs text-zinc-400">{orgId ?? "no org_id claim on this session"}</p>
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-3 font-medium">You</h2>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
          <dt className="text-zinc-500">Email</dt>
          <dd>{session.user.email}</dd>
          <dt className="text-zinc-500">User ID</dt>
          <dd className="font-mono text-xs">{session.user.sub}</dd>
          <dt className="text-zinc-500">Email verified</dt>
          <dd>{session.user.email_verified ? "Yes" : "No"}</dd>
        </dl>
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-3 font-medium">Members of {org?.displayName ?? "this organization"}</h2>
        {!mgmtConfigured() || membersError ? (
          <p className="text-sm text-zinc-500">
            Member list unavailable{membersError ? `: ${membersError}` : ""}. The Management API
            client needs its permissions granted.
          </p>
        ) : members && members.length ? (
          <ul className="divide-y divide-zinc-100 text-sm">
            {members.map((m) => (
              <li key={m.user_id} className="flex justify-between py-2">
                <span>{m.email}</span>
                <span className="font-mono text-xs text-zinc-400">{m.user_id}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">No members yet.</p>
        )}
      </section>

      <details className="rounded-lg border border-zinc-200 bg-white p-5">
        <summary className="cursor-pointer font-medium">ID token claims</summary>
        <pre className="mt-3 overflow-x-auto rounded bg-zinc-50 p-3 text-xs">
          {JSON.stringify(session.user, null, 2)}
        </pre>
      </details>
    </div>
  );
}

// Per-user, session-dependent page: render on request.
export const instant = false;
