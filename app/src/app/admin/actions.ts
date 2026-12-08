"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { auth0 } from "@/lib/auth0";
import { orgById } from "@/lib/orgs";
import { mgmt, MgmtError, type Invitation } from "@/lib/mgmt";

export type InviteState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "ok"; email: string; newUser: boolean; inviteLink: string; passwordLink?: string };

const CONNECTION_ID = process.env.AUTH0_DB_CONNECTION_ID!;
const CONNECTION_NAME = process.env.AUTH0_DB_CONNECTION_NAME!;
const WEEK = 7 * 24 * 60 * 60;

async function requireOrgSession() {
  const session = await auth0.getSession();
  const org = orgById(session?.user.org_id as string | undefined);
  if (!session || !org) throw new Error("Sign in to an organization first.");
  return { session, org };
}

export async function inviteMember(_prev: InviteState, form: FormData): Promise<InviteState> {
  try {
    // Admins can only invite into the organization they are signed in to.
    const { session, org } = await requireOrgSession();
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: "error", message: "Enter a valid email address." };

    // 1. Signups are disabled on the connection, so the account is created here.
    const existing = await mgmt<{ user_id: string; identities: { connection: string }[] }[]>(
      "GET",
      `users-by-email?email=${encodeURIComponent(email)}`,
    );
    let user = existing.find((u) => u.identities.some((i) => i.connection === CONNECTION_NAME));
    const newUser = !user;
    if (!user) {
      user = await mgmt("POST", "users", {
        connection: CONNECTION_NAME,
        email,
        email_verified: false,
        // Throwaway password: the invitee sets their own through the password ticket below.
        password: `${randomBytes(24).toString("base64url")}Aa1!`,
      });
    }

    // 2. Native organization invitation (membership is granted only on acceptance).
    const invitation = await mgmt<Invitation>("POST", `organizations/${org.id}/invitations`, {
      inviter: { name: session.user.name || session.user.email || "An admin" },
      invitee: { email },
      client_id: process.env.AUTH0_CLIENT_ID,
      connection_id: CONNECTION_ID,
      ttl_sec: WEEK,
      send_invitation_email: false,
    });
    const inviteLink =
      `${process.env.APP_BASE_URL}/login?invitation=${invitation.ticket_id}` +
      `&organization=${org.id}&organization_name=${org.name}`;

    // 3. New accounts set a password first. result_url is best-effort: New Universal
    // Login may not redirect, so the invitation link is also shown as step 2.
    let passwordLink: string | undefined;
    if (newUser) {
      const ticket = await mgmt<{ ticket: string }>("POST", "tickets/password-change", {
        user_id: user!.user_id,
        result_url: inviteLink,
        ttl_sec: WEEK,
        mark_email_as_verified: true,
      });
      passwordLink = ticket.ticket;
    }

    revalidatePath("/admin");
    return { status: "ok", email, newUser, inviteLink, passwordLink };
  } catch (e) {
    const message =
      e instanceof MgmtError && e.status === 403
        ? `The Management API client is missing a permission (${e.message}).`
        : e instanceof Error
          ? e.message
          : String(e);
    return { status: "error", message };
  }
}

export async function revokeInvitation(form: FormData) {
  const { org } = await requireOrgSession();
  const id = String(form.get("id"));
  await mgmt("DELETE", `organizations/${org.id}/invitations/${id}`);
  revalidatePath("/admin");
}
