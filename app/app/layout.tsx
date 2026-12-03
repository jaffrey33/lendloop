"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Wordmark } from "@/components/Wordmark";
import { ToastProvider } from "@/components/Toast";

const NAV = [
  ["/app/tools", "Tools"],
  ["/app/listings", "My listings"],
  ["/app/requests", "My requests"],
  ["/app/incoming", "Incoming"],
] as const;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const ensureUser = useMutation(api.users.ensureUser);
  const me = useQuery(api.users.me);
  const path = usePathname();
  const [syncError, setSyncError] = useState<string | null>(null);
  // Skipped until the user row exists: user-only queries throw before that.
  const incoming = useQuery(api.loans.incoming, me ? {} : "skip");
  const waiting = incoming?.filter((l) => l.status === "pending").length ?? 0;

  useEffect(() => {
    if (isAuthenticated) ensureUser().catch((e: Error) => setSyncError(e.message));
  }, [isAuthenticated, ensureUser]);

  // Clerk says signed in (proxy let us through) but Convex rejected the token: say so, don't spin.
  const status = syncError
    ? `Couldn't set up your account: ${syncError}`
    : !isLoading && !isAuthenticated
      ? "You're signed in, but LendLoop's backend didn't accept the sign-in. Check the Clerk Convex integration."
      : "Setting up your account…";

  // Showing the Admin link is UX only; admin functions check the role themselves.
  const nav = me?.role === "admin" ? [...NAV, ["/app/admin", "Admin"] as const] : NAV;

  return (
    <div className="page">
      <header className="appbar">
        <Link href="/" style={{ color: "inherit", textDecoration: "none" }}><Wordmark /></Link>
        <nav className="appnav" aria-label="App">
          {nav.map(([href, label]) => (
            <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>
              {label}
              {href === "/app/incoming" && waiting > 0 && (
                <span className="count" aria-label={`${waiting} waiting`}>{waiting}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="who">
          {me?.role === "admin" && <span className="role">Admin</span>}
          <span className="name">{me?.name}</span>
          <UserButton />
        </div>
      </header>
      {me === undefined || me === null ? <p className="empty" role="status">{status}</p> : <ToastProvider>{children}</ToastProvider>}
    </div>
  );
}
