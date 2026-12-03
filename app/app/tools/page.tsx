"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { categoryIcon, categoryLabel } from "@/lib/categories";
import { ToolIcon } from "@/components/ToolIcon";
import { ToolStamp } from "@/components/Stamp";
import { BorrowDialog } from "@/components/BorrowDialog";
import { CategoryChips, useCategoryFilter } from "@/components/CategoryChips";

type Tool = FunctionReturnType<typeof api.tools.listForMembers>[number];

const CONDITION = { like_new: "like new", good: "good", well_used: "well used" } as const;

function Action({ tool, onBorrow }: { tool: Tool; onBorrow: () => void }) {
  if (tool.isMine) return <button className="btn small" disabled>Your tool</button>;
  if (tool.youAsked) return <Link className="btn small ghost" href="/app/requests">See request</Link>;
  if (tool.status === "on_loan" || tool.status === "overdue") return <button className="btn small" disabled>Not available</button>;
  return <button className="btn small" onClick={onBorrow}>Ask to borrow</button>;
}

function ToolWall() {
  const tools = useQuery(api.tools.listForMembers);
  const filter = useCategoryFilter();
  const [borrowing, setBorrowing] = useState<Tool | null>(null);
  const shown = (tools ?? []).filter((t) => filter === "all" || t.category === filter);

  return (
    <>
      <CategoryChips />
      <div className="board pegwall">
        {tools === undefined ? (
          <p className="empty">Loading the wall…</p>
        ) : shown.length === 0 ? (
          <p className="empty">
            Nothing {filter === "all" ? "" : `in ${categoryLabel(filter as Tool["category"]).toLowerCase()} `}is on the wall yet.{" "}
            <Link href="/app/listings">List one from My listings.</Link>
          </p>
        ) : (
          <div className="tags">
            {shown.map((t) => (
              <article className="tag" key={t._id}>
                <div className="tag-top">
                  <div>
                    <h3>{t.name}</h3>
                    <p className="meta">{categoryLabel(t.category)}, {CONDITION[t.condition]}</p>
                  </div>
                  <ToolIcon name={categoryIcon(t.category)} />
                </div>
                <p className="owner">
                  {t.isMine ? "Yours" : t.ownerName}
                  {t.trustedLender && <span className="trusted">Trusted Lender</span>}
                </p>
                <div className="tag-foot">
                  <ToolStamp {...t} />
                  <Action tool={t} onBorrow={() => setBorrowing(t)} />
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <BorrowDialog tool={borrowing} onClose={() => setBorrowing(null)} />
    </>
  );
}

export default function ToolsPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>The tool wall</h1>
          <p>Everything your neighbors are lending, with who has it and when it&apos;s back.</p>
        </div>
      </div>
      {/* useSearchParams needs a Suspense boundary to prerender. */}
      <Suspense fallback={<p className="empty">Loading the wall…</p>}>
        <ToolWall />
      </Suspense>
    </>
  );
}
