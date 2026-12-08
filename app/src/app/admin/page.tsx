import { redirect } from "next/navigation";
import { auth0 } from "@/lib/auth0";
import { orgById } from "@/lib/orgs";
import { listInvitations, mgmtConfigured, type Invitation } from "@/lib/mgmt";
import { InviteForm } from "./invite-form";
import { revokeInvitation } from "./actions";

export default async function Admin() {
  const session = await auth0.getSession();
  if (!session) redirect("/");
  const org = orgById(session.user.org_id as string | undefined);
  if (!org) return <p>Sign in to an organization to invite members.</p>;

  let invitations: Invitation[] = [];
  let error: string | null = mgmtConfigured() ? null : "Management API client not configured.";
  if (!error) {
    try {
      invitations = await listInvitations(org.id);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Invite members to {org.displayName}</h1>
        <p className="text-sm text-zinc-600">
          Sign-up is off, so inviting someone creates their account on the shared database and an
          organization invitation. They only become a member when they accept it.
        </p>
      </section>

      {error && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          Invites are unavailable: {error}
        </p>
      )}

      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <InviteForm orgName={org.displayName} />
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-3 font-medium">Pending invitations</h2>
        {invitations.length === 0 ? (
          <p className="text-sm text-zinc-500">None.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 text-sm">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between gap-4 py-2">
                <div>
                  <p>{inv.invitee.email}</p>
                  <p className="text-xs text-zinc-500">
                    from {inv.inviter.name} · expires {new Date(inv.expires_at).toLocaleDateString()}
                  </p>
                </div>
                <form action={revokeInvitation}>
                  <input type="hidden" name="id" value={inv.id} />
                  <button className="rounded-md border border-zinc-300 px-3 py-1 text-xs hover:bg-zinc-50">
                    Revoke
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// Per-user, session-dependent page: render on request.
export const instant = false;
