"use client";

import { useState } from "react";
import Link from "next/link";
import { Show, SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, categoryIcon, categoryLabel } from "@/lib/categories";
import { Wordmark } from "@/components/Wordmark";

type PublicTool = FunctionReturnType<typeof api.tools.listPublic>[number];

// The shadow board: every tool hangs in its slot, lent tools show as a dashed outline.
function ShadowBoard({ tools }: { tools: PublicTool[] }) {
  const W = 960, H = 300, slot = W / Math.max(tools.length, 1);
  const size = Math.min(slot * 0.75, 120);
  const y = (H - size) / 2 + 12;
  const lent = tools.filter((t) => t.onLoan).length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Tool wall: ${tools.length - lent} tools on the wall, ${lent} out with neighbors`}>
      {tools.map((t, i) => {
        const x = i * slot + (slot - size) / 2;
        const href = `#t-${categoryIcon(t.category)}`;
        return (
          <g key={t._id}>
            <title>{`${t.name}, ${t.onLoan ? "out with a neighbor" : "on the wall"}`}</title>
            <rect className="hook" x={i * slot + slot / 2 - 3} y={y - 22} width="6" height="18" rx="3" />
            {t.onLoan ? (
              <use href={href} className="tool-ghost" x={x} y={y} width={size} height={size} />
            ) : (
              <>
                <use href={href} className="tool-paint" x={x} y={y} width={size} height={size} />
                <use href={href} className="tool-steel" x={x} y={y} width={size} height={size} />
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export default function PublicPage() {
  const tools = useQuery(api.tools.listPublic);
  const [filter, setFilter] = useState<string>("all");
  // shortcut: the board draws at most 12 tools so slots stay readable; page it if walls get bigger.
  const boardTools = (tools ?? []).slice(0, 12);
  const onWall = (tools ?? []).filter((t) => !t.onLoan && (filter === "all" || t.category === filter));
  const filterLabel = filter === "all" ? "" : `${CATEGORIES.find((c) => c.value === filter)!.label.toLowerCase()} `;

  return (
    <main className="page">
      <div className="public-top">
        <Wordmark />
        <Show when="signed-out">
          <SignInButton mode="modal" forceRedirectUrl="/app/tools">
            <button className="btn ghost small">Sign in</button>
          </SignInButton>
        </Show>
        <Show when="signed-in">
          <Link className="btn ghost small" href="/app/tools">Open the app</Link>
        </Show>
      </div>

      <div className="hero">
        <h1>Borrow what you need. Lend what you don&apos;t.</h1>
        <p className="lede">
          A shared tool wall for your neighborhood. See what&apos;s hanging up, ask the owner for the dates you
          need, and bring it back when you&apos;re done.
        </p>
        <Show when="signed-out">
          <SignInButton mode="modal" forceRedirectUrl="/app/tools">
            <button className="btn">Sign in to lend or borrow</button>
          </SignInButton>
        </Show>
        <Show when="signed-in">
          <Link className="btn" href="/app/tools">Go to the tool wall</Link>
        </Show>
      </div>

      <figure className="shadowboard">
        <div className="board">
          {tools === undefined ? (
            <p className="empty">Loading the wall…</p>
          ) : tools.length === 0 ? (
            <p className="empty">Nothing on the wall yet. Sign in and list the first tool.</p>
          ) : (
            <ShadowBoard tools={boardTools} />
          )}
        </div>
        <figcaption className="board-caption">
          <span className="key"><i className="k-on" />On the wall, ready to borrow</span>
          <span className="key"><i className="k-out" />Out with a neighbor right now</span>
        </figcaption>
      </figure>

      <section className="onwall" aria-labelledby="onwall-title">
        <h2 id="onwall-title">On the wall now</h2>
        <p>Owners stay private until you sign in.</p>
        <div className="chips" role="group" aria-label="Filter by category">
          {[{ value: "all", label: "All" }, ...CATEGORIES].map((c) => (
            <button key={c.value} className="chip" aria-pressed={filter === c.value} onClick={() => setFilter(c.value)}>
              {c.label}
            </button>
          ))}
        </div>
        <ul className="public-list">
          {onWall.length ? (
            onWall.map((t) => (
              <li key={t._id}>
                <span>{t.name}</span>
                <span className="cat">{categoryLabel(t.category)}</span>
              </li>
            ))
          ) : (
            <li><span>{tools === undefined ? "Loading…" : `Nothing ${filterLabel}is on the wall right now.`}</span></li>
          )}
        </ul>
      </section>
    </main>
  );
}
