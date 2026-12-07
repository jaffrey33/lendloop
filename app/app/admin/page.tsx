"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { categoryIcon, categoryLabel } from "@/lib/categories";
import { errorMessage, fmtDate, fmtTime } from "@/lib/format";
import { ToolIcon } from "@/components/ToolIcon";
import { LoanStamp } from "@/components/Stamp";
import { useToast } from "@/components/Toast";

const TABS = [
  ["loans", "All loans"],
  ["automation", "Automation"],
  ["lenders", "Lenders"],
  ["listings", "Listings"],
] as const;
type Tab = (typeof TABS)[number][0];

function Stats() {
  const s = useQuery(api.admin.stats);
  const tiles = [
    [s?.activeLoans, "Active loans", false],
    [s?.overdue, "Overdue right now", !!s?.overdue],
    [s?.deliveredPct == null ? "–" : `${s.deliveredPct}%`, "Notifications delivered this week", false],
    [s?.failedRuns, "Automation runs failed", !!s?.failedRuns],
  ] as const;
  return (
    <div className="stats">
      {tiles.map(([value, label, bad]) => (
        <div key={label} className={`stat${bad ? " bad" : ""}`}>
          <b>{value ?? "…"}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

function AllLoans() {
  const loans = useQuery(api.admin.listAllLoans);
  if (!loans) return <p className="empty loading" aria-busy="true">Loading…</p>;
  if (!loans.length) return <p className="empty">No loans yet.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Tool</th><th>Lender</th><th>Borrower</th><th>Dates</th><th>Status</th></tr></thead>
        <tbody>
          {loans.map((l) => (
            <tr key={l._id}>
              <td><Link href={`/app/loans/${l._id}`}>{l.toolName}</Link></td>
              <td>{l.ownerName}</td>
              <td>{l.borrowerName}</td>
              <td>{fmtDate(l.startDate)} to {fmtDate(l.endDate)}</td>
              <td><LoanStamp status={l.status} overdue={l.overdue} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const NOTICE_LABEL = {
  requested: "Request notice",
  approved: "Approval notice",
  declined: "Decline notice",
  cancelled: "Cancellation notice",
  returned: "Return notice",
  tool_removed: "Removed-tool notice",
} as const;
const STATUS_STAMP = { sent: ["st-available", "Sent"], queued: ["st-pending", "Queued"], failed: ["st-overdue", "Failed"] } as const;

function Automation() {
  const events = useQuery(api.admin.listAutomationEvents);
  const retry = useMutation(api.admin.retryEvent);
  const toast = useToast();

  async function onRetry(eventId: Id<"automationEvents">) {
    try {
      await retry({ eventId });
      toast({ title: "Retrying", body: "The same event is being sent again. Its status updates here." });
    } catch (err) {
      toast({ title: "Couldn't retry", body: errorMessage(err), warn: true });
    }
  }

  if (!events) return <p className="empty loading" aria-busy="true">Loading…</p>;
  if (!events.length) return <p className="empty">No automation events yet. They appear as soon as someone asks to borrow a tool.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Event</th><th>Loan</th><th>Status</th><th>Tries</th><th>Last error</th><th></th></tr></thead>
        <tbody>
          {events.map((e) => {
            const [cls, label] = STATUS_STAMP[e.status];
            const what = e.kind === "overdue_reminder" ? "Overdue reminder" : e.kind === "workflow_failure" ? "n8n run failed" : e.notice ? NOTICE_LABEL[e.notice] : "Notice";
            const loan = [e.toolName, e.recipientName && `to ${e.recipientName}`].filter(Boolean).join(", ");
            return (
              <tr key={e._id}>
                <td>{what}<br /><span className="sub">{fmtTime(e._creationTime)}</span></td>
                <td>{e.loanId ? <Link href={`/app/loans/${e.loanId}`}>{loan}</Link> : "–"}</td>
                <td><span className={`stamp ${cls}`}>{label}</span></td>
                <td>{e.attempts}</td>
                <td>{e.lastError ?? ""}</td>
                <td>{e.canRetry && <button className="btn small ghost" onClick={() => onRetry(e._id)}>Retry now</button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Lenders() {
  const lenders = useQuery(api.admin.lenders);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const toast = useToast();

  async function toggle(userId: Id<"users">, name: string, trusted: boolean) {
    try {
      await setTrusted({ userId, trusted });
      toast({ title: trusted ? "Marked as Trusted Lender" : "Trusted Lender removed", body: `${name}'s tools ${trusted ? "now show" : "no longer show"} the badge.` });
    } catch (err) {
      toast({ title: "That didn't work", body: errorMessage(err), warn: true });
    }
  }

  if (!lenders) return <p className="empty loading" aria-busy="true">Loading…</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Lender</th><th>Tools listed</th><th>Loans completed</th><th>Trusted Lender</th></tr></thead>
        <tbody>
          {lenders.map((u) => (
            <tr key={u._id}>
              <td>{u.name}{u.role === "admin" && " (admin)"}</td>
              <td>{u.toolsListed}</td>
              <td>{u.loansCompleted}</td>
              <td>
                <label className="switch">
                  <input type="checkbox" checked={u.trustedLender} onChange={(e) => toggle(u._id, u.name, e.target.checked)} />
                  <span>{u.trustedLender ? "Trusted" : "Not yet"}</span>
                </label>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Listings() {
  const tools = useQuery(api.tools.listForMembers);
  const remove = useMutation(api.admin.removeAnyListing);
  const toast = useToast();

  async function onRemove(toolId: Id<"tools">, name: string, owner: string) {
    if (!confirm(`Remove ${name} (${owner}) from the wall? Pending requests for it will be cancelled.`)) return;
    try {
      await remove({ toolId });
      toast({ title: "Listing removed", body: `${name} from ${owner} is off the wall.` });
    } catch (err) {
      toast({ title: "Couldn't remove it", body: errorMessage(err), warn: true });
    }
  }

  if (!tools) return <p className="empty loading" aria-busy="true">Loading…</p>;
  return (
    <div className="panel">
      <ul className="rows">
        {tools.map((t) => (
          <li className="row" key={t._id}>
            <ToolIcon name={categoryIcon(t.category)} />
            <div>
              <h3>{t.name}</h3>
              <p className="sub">{t.ownerName}, {categoryLabel(t.category)}</p>
            </div>
            <div className="actions">
              <button className="btn small danger" onClick={() => onRemove(t._id, t.name, t.ownerName)}>Remove listing</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminPage() {
  const me = useQuery(api.users.me);
  const [tab, setTab] = useState<Tab>("loans");

  if (me === undefined) return <p className="empty loading" aria-busy="true">Loading…</p>;
  // UX only: every admin function checks the role on the server as well.
  if (me?.role !== "admin") return <p className="empty">Admins only.</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Admin</h1>
          <p>All loans across the neighborhood, automation health, and who counts as a Trusted Lender.</p>
        </div>
      </div>
      <Stats />
      <div className="tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" id={`tb-${key}`} aria-controls={`tab-${key}`} aria-selected={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>
      <div className="tabpanel" id={`tab-${tab}`} role="tabpanel" aria-labelledby={`tb-${tab}`}>
        {tab === "loans" && <AllLoans />}
        {tab === "automation" && <Automation />}
        {tab === "lenders" && <Lenders />}
        {tab === "listings" && <Listings />}
      </div>
    </>
  );
}
