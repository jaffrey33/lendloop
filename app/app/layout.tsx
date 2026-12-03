"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Wordmark } from "@/components/Wordmark";

const NAV = [
  ["/app/tools", "Tools"],
  ["/app/listings", "My listings"],
  ["/app/requests", "My requests"],
  ["/app/incoming", "Incoming"],
] as const;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const ensureUser = useMutation(api.users.ensureUser);
  const me = useQuery(api.users.me);
  const path = usePathname();

  useEffect(() => {
    if (isAuthenticated) void ensureUser();
  }, [isAuthenticated, ensureUser]);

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
            </Link>
          ))}
        </nav>
        <div className="who">
          {me?.role === "admin" && <span className="role">Admin</span>}
          <span className="name">{me?.name}</span>
          <UserButton />
        </div>
      </header>
      {me === undefined || me === null ? <p className="empty">Setting up your account…</p> : children}
    </div>
  );
}
