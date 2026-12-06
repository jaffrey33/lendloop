"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { categoryIcon } from "@/lib/categories";
import { daysLate, errorMessage, firstName, fmtDate, fmtTime } from "@/lib/format";
import { eventText } from "@/lib/activity";
import { ToolIcon } from "@/components/ToolIcon";
import { LoanStamp } from "@/components/Stamp";
import { useToast } from "@/components/Toast";

type Entry = { text: string; when: string; at: number; cls?: "auto" | "alert" | "next"; byYou?: boolean; auto?: boolean };

// Workflow B runs daily at 9:00 UTC and skips a loan already reminded that day.
function nextReminder(sentAt: number[]) {
  const d = new Date();
  const today = d.toISOString().slice(0, 10);
  d.setUTCHours(9, 0, 0, 0);
  const sentToday = sentAt.some((at) => new Date(at).toISOString().slice(0, 10) === today);
  if (sentToday || d.getTime() <= Date.now()) d.setUTCDate(d.getUTCDate() + 1);
  return d.getTime();
}

export default function LoanPage() {
  const { id } = useParams<{ id: string }>();
  const loan = useQuery(api.loans.get, { loanId: id });
  const markReturned = useMutation(api.loans.markReturned);
  const toast = useToast();

  if (loan === undefined) return <p className="empty loading" aria-busy="true">Loading…</p>;
  if (loan === null) {
    return <p className="empty">This loan doesn&apos;t exist or isn&apos;t yours to see. <Link href="/app/requests">Back to your requests</Link></p>;
  }

  const borrower = firstName(loan.borrowerName);
  const you = loan.viewerIsOwner;
  const entries: Entry[] = [
    { text: `${borrower} asked to borrow it for ${fmtDate(loan.startDate)} to ${fmtDate(loan.endDate)}`, when: fmtTime(loan._creationTime), at: loan._creationTime, byYou: !you },
  ];
  for (const e of loan.events) {
    const { text, bad } = eventText(e);
    const when = e.error ? `${fmtTime(e.at)}. ${e.error}` : fmtTime(e.at);
    entries.push({ text, when, at: e.at, cls: bad ? "alert" : "auto", auto: true });
  }
  if (loan.decidedAt) {
    const verb = { approved: "approved", returned: "approved", declined: "declined", cancelled: "cancelled", pending: "" }[loan.status];
    const actor = loan.status === "cancelled" ? borrower : firstName(loan.ownerName);
    entries.push({ text: `${actor} ${verb} the request`, when: fmtTime(loan.decidedAt), at: loan.decidedAt, byYou: loan.status === "cancelled" ? !you : you });
  }
  // The day after the end date starts at midnight UTC, before that day's 9:00 reminder.
  if (loan.overdue) entries.push({ text: "Due date passed", when: fmtDate(loan.endDate), at: Date.parse(loan.endDate) + 864e5, cls: "alert" });
  if (loan.returnedAt) entries.push({ text: "Marked returned", when: fmtTime(loan.returnedAt), at: loan.returnedAt, byYou: you });
  entries.sort((a, b) => a.at - b.at);
  if (loan.overdue) entries.push({ text: "Next reminder", when: `${fmtTime(nextReminder(loan.events.filter((e) => e.kind === "overdue_reminder" && e.status === "sent").map((e) => e.at)))}, unless it's marked returned`, at: Infinity, cls: "next" });
  else if (loan.status === "approved") entries.push({ text: "Due back", when: fmtDate(loan.endDate), at: Infinity, cls: "next" });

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
              {e.auto && <span className="by">Automatic</span>}
            </strong>
            <span className="when">{e.when}</span>
          </li>
        ))}
      </ol>
    </>
  );
}
