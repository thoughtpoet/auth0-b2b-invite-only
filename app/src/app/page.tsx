import Link from "next/link";
import { auth0 } from "@/lib/auth0";
import { ORGS, blurb, orgById } from "@/lib/orgs";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { auth_error } = await searchParams;
  const session = await auth0.getSession();
  const current = orgById(session?.user.org_id as string | undefined);

  return (
    <div className="space-y-10">
      {typeof auth_error === "string" && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          Sign-in failed: {auth_error}
        </p>
      )}

      <section className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Invite-only sign-in</h1>
        <p className="max-w-2xl text-zinc-600">
          Each customer is an Auth0 Organization. Public sign-up is off everywhere: accounts are
          created by an admin, and a user can only get into an organization they were invited to.
        </p>
        {session && (
          <p className="text-sm text-zinc-600">
            You&apos;re signed in{current ? <> to <strong>{current.displayName}</strong></> : null}.{" "}
            <Link href="/dashboard" className="underline">Go to the dashboard</Link>
          </p>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {ORGS.map((org) => (
          <div key={org.id} className="flex flex-col rounded-lg border border-zinc-200 bg-white p-5">
            <h2 className="font-medium">{org.displayName}</h2>
            <p className="mt-1 flex-1 text-sm text-zinc-600">{blurb(org)}</p>
            <p className="mt-3 font-mono text-xs text-zinc-400">{org.id}</p>
            <a
              href={`/auth/login?organization=${org.id}&returnTo=/dashboard`}
              className="mt-4 inline-flex justify-center rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
            >
              {current?.id === org.id ? "Signed in. Sign in again" : `Sign in to ${org.displayName}`}
            </a>
          </div>
        ))}
      </section>

      <p className="text-sm text-zinc-500">
        Got an invitation? Open the link you were sent. It brings you back here with the invitation
        attached.
      </p>
    </div>
  );
}

// Per-user, session-dependent page: render on request.
export const instant = false;
