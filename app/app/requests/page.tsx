"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorMessage, firstName, fmtDate } from "@/lib/format";
import { Activity } from "@/components/Activity";
import { LoanStamp } from "@/components/Stamp";
import { useToast } from "@/components/Toast";

export default function RequestsPage() {
  const loans = useQuery(api.loans.mine);
  const cancel = useMutation(api.loans.cancel);
  const toast = useToast();

  async function onCancel(loanId: Id<"loans">, owner: string) {
    try {
      await cancel({ loanId });
      toast({ title: "Request cancelled", body: `${firstName(owner)} no longer needs to decide.` });
    } catch (err) {
      toast({ title: "Couldn't cancel", body: errorMessage(err), warn: true });
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My requests</h1>
          <p>Tools you&apos;ve asked to borrow, and what happened next.</p>
        </div>
      </div>
      <div className="requests">
        {loans === undefined ? (
          <p className="empty loading" aria-busy="true">Loading…</p>
        ) : loans.length === 0 ? (
          <div className="empty">
            You haven&apos;t asked to borrow anything yet. <Link className="btn small" href="/app/tools">Browse the wall</Link>
          </div>
        ) : (
          loans.map((l) => (
            <article key={l._id} className={`req ${l.status === "cancelled" ? "declined" : l.status}`}>
              <div>
                <h3>{l.toolName}</h3>
                <p className="sub">From {l.ownerName}, {fmtDate(l.startDate)} to {fmtDate(l.endDate)}</p>
                {l.note && <blockquote>&ldquo;{l.note}&rdquo;</blockquote>}
                <Activity event={l.latestEvent} />
              </div>
              <div className="actions">
                <LoanStamp status={l.status} overdue={l.overdue} />
                {l.status === "pending" && (
                  <button className="btn small ghost" onClick={() => onCancel(l._id, l.ownerName)}>Cancel request</button>
                )}
                {(l.status === "approved" || l.status === "returned") && (
                  <Link className="btn small ghost" href={`/app/loans/${l._id}`}>See activity</Link>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </>
  );
}
