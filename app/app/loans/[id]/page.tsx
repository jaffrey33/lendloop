"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { categoryIcon } from "@/lib/categories";
import { daysLate, errorMessage, firstName, fmtDate, fmtTime } from "@/lib/format";
import { ToolIcon } from "@/components/ToolIcon";
import { LoanStamp } from "@/components/Stamp";
import { useToast } from "@/components/Toast";

type Entry = { text: string; when: string; cls?: "alert" | "next"; byYou?: boolean };

export default function LoanPage() {
  const { id } = useParams<{ id: string }>();
  const loan = useQuery(api.loans.get, { loanId: id });
  const markReturned = useMutation(api.loans.markReturned);
  const toast = useToast();

  if (loan === undefined) return <p className="empty">Loading…</p>;
  if (loan === null) {
    return <p className="empty">This loan doesn&apos;t exist or isn&apos;t yours to see. <Link href="/app/requests">Back to your requests</Link></p>;
  }

  const borrower = firstName(loan.borrowerName);
  const you = loan.viewerIsOwner;
  // Phase 4 adds the automatic entries (emails, reminders, retries) from automationEvents.
  const entries: Entry[] = [
    { text: `${borrower} asked to borrow it for ${fmtDate(loan.startDate)} to ${fmtDate(loan.endDate)}`, when: fmtTime(loan._creationTime), byYou: !you },
  ];
  if (loan.decidedAt) {
    const verb = { approved: "approved", returned: "approved", declined: "declined", cancelled: "cancelled", pending: "" }[loan.status];
    const actor = loan.status === "cancelled" ? borrower : firstName(loan.ownerName);
    entries.push({ text: `${actor} ${verb} the request`, when: fmtTime(loan.decidedAt), byYou: loan.status === "cancelled" ? !you : you });
  }
  if (loan.overdue) entries.push({ text: "Due date passed", when: fmtDate(loan.endDate), cls: "alert" });
  if (loan.returnedAt) entries.push({ text: "Marked returned", when: fmtTime(loan.returnedAt), byYou: you });
  else if (loan.status === "approved" && !loan.overdue) entries.push({ text: "Due back", when: fmtDate(loan.endDate), cls: "next" });

  async function onReturned() {
    try {
      await markReturned({ loanId: loan!._id });
      toast({ title: "Marked returned", body: `The ${loan!.toolName.toLowerCase()} is back on the wall.` });
    } catch (err) {
      toast({ title: "That didn't work", body: errorMessage(err), warn: true });
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{loan.toolName}, {you ? `lent to ${borrower}` : `from ${firstName(loan.ownerName)}`}</h1>
          <p>Everything that&apos;s happened on this loan.</p>
        </div>
      </div>
      <div className="loan-head">
        <ToolIcon name={loan.toolCategory ? categoryIcon(loan.toolCategory) : "wrench"} />
        <div>
          {loan.overdue ? (
            <span className="stamp st-overdue">Overdue by {daysLate(loan.endDate)} days</span>
          ) : (
            <LoanStamp status={loan.status} />
          )}
          <dl>
            <div><dt>{you ? "Borrower" : "Lender"}</dt><dd>{you ? loan.borrowerName : loan.ownerName}</dd></div>
            <div><dt>From</dt><dd>{fmtDate(loan.startDate)}</dd></div>
            <div><dt>Due back</dt><dd>{fmtDate(loan.endDate)}</dd></div>
          </dl>
          {loan.note && <p className="sub" style={{ marginTop: ".5rem" }}>&ldquo;{loan.note}&rdquo;</p>}
        </div>
        {you && loan.status === "approved" && <button className="btn go" onClick={onReturned}>Mark returned</button>}
      </div>
      <ol className="timeline">
        {entries.map((e, i) => (
          <li key={i} className={e.cls}>
            <strong>
              {e.text}
              {e.byYou && <span className="by you">You</span>}
            </strong>
            <span className="when">{e.when}</span>
          </li>
        ))}
      </ol>
    </>
  );
}
