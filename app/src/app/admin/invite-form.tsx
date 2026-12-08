"use client";

import { useActionState } from "react";
import { inviteMember, type InviteState } from "./actions";

export function InviteForm({ orgName }: { orgName: string }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMember, { status: "idle" });

  return (
    <div className="space-y-4">
      <form action={action} className="flex gap-2">
        <input
          name="email"
          type="email"
          required
          placeholder="new.user@example.com"
          className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm"
        />
        <button
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
        >
          {pending ? "Inviting…" : `Invite to ${orgName}`}
        </button>
      </form>

      {state.status === "error" && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{state.message}</p>
      )}
      {state.status === "ok" && (
        <div className="space-y-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">
          <p>
            Invited <strong>{state.email}</strong>.{" "}
            {state.newUser
              ? "A new account was created. Send them both links, used in this order."
              : "They already have an account. Send them this link."}{" "}
            No email was sent.
          </p>
          {state.passwordLink && <LinkField label="1. Set your password" value={state.passwordLink} />}
          <LinkField label={state.passwordLink ? "2. Accept the invitation" : "Accept the invitation"} value={state.inviteLink} />
        </div>
      )}
    </div>
  );
}

function LinkField({ label, value }: { label: string; value: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-emerald-800">{label}</span>
      <input
        readOnly
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        className="w-full rounded border border-emerald-200 bg-white px-2 py-1 font-mono text-xs"
      />
    </label>
  );
}
