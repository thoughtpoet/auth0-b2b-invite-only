import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { auth0 } from "@/lib/auth0";
import { orgById } from "@/lib/orgs";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "B2B Invite-Only Portal",
  description: "Invite-only multi-organization sign-in with Auth0 Organizations",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900">
        <header className="border-b border-zinc-200 bg-white">
          <Suspense fallback={<div className="h-[61px]" />}>
            <Nav />
          </Suspense>
        </header>
        <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
          <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>{children}</Suspense>
        </main>
      </body>
    </html>
  );
}

async function Nav() {
  const session = await auth0.getSession();
  const org = orgById(session?.user.org_id as string | undefined);

  return (
    <nav className="mx-auto flex max-w-4xl items-center gap-6 px-6 py-4 text-sm">
      <Link href="/" className="font-semibold tracking-tight">
        B2B Portal
      </Link>
      {session && (
        <>
          <Link href="/dashboard" className="text-zinc-600 hover:text-zinc-900">
            Dashboard
          </Link>
          <Link href="/admin" className="text-zinc-600 hover:text-zinc-900">
            Invite members
          </Link>
        </>
      )}
      <div className="ml-auto flex items-center gap-4">
        {session ? (
          <>
            <span className="text-zinc-500">
              {session.user.email}
              {org && <span className="ml-2 rounded bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700">{org.displayName}</span>}
            </span>
            <a href="/auth/logout" className="rounded-md border border-zinc-300 px-3 py-1.5 hover:bg-zinc-50">
              Log out
            </a>
          </>
        ) : (
          <span className="text-zinc-500">Not signed in</span>
        )}
      </div>
    </nav>
  );
}
