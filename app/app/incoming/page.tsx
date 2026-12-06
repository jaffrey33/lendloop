"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { daysLate, errorMessage, firstName, fmtDate } from "@/lib/format";
import { Activity } from "@/components/Activity";
import { LoanStamp } from "@/components/Stamp";
import { useToast } from "@/components/Toast";

type Loan = FunctionReturnType<typeof api.loans.incoming>[number];

const VERB: Record<Loan["status"], string> = {
  pending: "wants",
  approved: "has",
  returned: "returned",
  declined: "asked for",
  cancelled: "asked for",
};

export default function IncomingPage() {
  const loans = useQuery(api.loans.incoming);
  const decide = useMutation(api.loans.decide);
  const markReturned = useMutation(api.loans.markReturned);
  const toast = useToast();

  async function act(l: Loan, action: "approve" | "decline" | "return") {
    const who = firstName(l.borrowerName);
    try {
      if (action === "return") await markReturned({ loanId: l._id });
      else await decide({ loanId: l._id, decision: action });
      toast(
        action === "approve" ? { title: "Request approved", body: `${who} can pick it up ${fmtDate(l.startDate)}.` }
        : action === "decline" ? { title: "Request declined", body: `${who}'s request is closed.` }
        : { title: "Marked returned", body: `The ${l.toolName.toLowerCase()} is back on the wall.` },
      );
    } catch (err) {
      toast({ title: "That didn't work", body: errorMessage(err), warn: true });
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Incoming requests</h1>
          <p>Neighbors asking to borrow your tools.</p>
        </div>
      </div>
      <div className="requests">
        {loans === undefined ? (
          <p className="empty loading" aria-busy="true">Loading…</p>
        ) : loans.length === 0 ? (
          <p className="empty">Nobody has asked to borrow your tools yet.</p>
        ) : (
          loans.map((l) => (
            <article key={l._id} className={`req ${l.status === "cancelled" ? "declined" : l.status}`}>
              <div>
                <h3>
                  {l.borrowerName} {VERB[l.status]} your {l.toolName.toLowerCase()}
                </h3>
                <p className="sub">
                  {fmtDate(l.startDate)} to {fmtDate(l.endDate)}
                  {l.overdue && `, now ${daysLate(l.endDate)} days overdue`}
                </p>
                {l.note && <blockquote>&ldquo;{l.note}&rdquo;</blockquote>}
                <Activity event={l.latestEvent} />
              </div>
              <div className="actions">
                {l.status === "pending" ? (
                  <>
                    <button className="btn small go" onClick={() => act(l, "approve")}>Approve</button>
                    <button className="btn small danger" onClick={() => act(l, "decline")}>Decline</button>
                  </>
                ) : (
                  <LoanStamp status={l.status} overdue={l.overdue} />
                )}
                {l.status === "approved" && (
                  <button className="btn small ghost" onClick={() => act(l, "return")}>Mark returned</button>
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
