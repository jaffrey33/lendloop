import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { todayUTC } from "./dates";
import { enqueueNotice } from "./notify";

type Status = Doc<"loans">["status"];

// Every status change goes through here, so a returned loan can never be approved again, etc.
const NEXT: Record<Status, Status[]> = {
  pending: ["approved", "declined", "cancelled"],
  approved: ["returned"],
  declined: [],
  cancelled: [],
  returned: [],
};

export function assertTransition(from: Status, to: Status) {
  if (!NEXT[from].includes(to)) throw new ConvexError(`This request is already ${from}.`);
}

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const overlaps = (a: { startDate: string; endDate: string }, b: { startDate: string; endDate: string }) =>
  a.startDate <= b.endDate && b.startDate <= a.endDate;

export async function assertNoApprovedOverlap(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  range: { startDate: string; endDate: string },
) {
  const loans = await ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", toolId)).collect();
  const clash = loans.find((l) => l.status === "approved" && overlaps(l, range));
  if (clash) throw new ConvexError(`It's already lent out ${clash.startDate} to ${clash.endDate}. Pick other dates.`);
}

// Overdue is computed, never stored: approved with an end date before today.
export const isOverdue = (l: Doc<"loans">, today = todayUTC()) => l.status === "approved" && l.endDate < today;

// What the UI sees of a loan: names, never emails.
export async function loanView(ctx: QueryCtx, loan: Doc<"loans">) {
  const [tool, owner, borrower] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(loan.ownerId),
    ctx.db.get(loan.borrowerId),
  ]);
  return {
    _id: loan._id,
    _creationTime: loan._creationTime,
    toolId: loan.toolId,
    toolName: tool?.name ?? "Removed tool",
    toolCategory: tool?.category ?? null,
    ownerId: loan.ownerId,
    ownerName: owner?.name ?? "Unknown",
    borrowerId: loan.borrowerId,
    borrowerName: borrower?.name ?? "Unknown",
    startDate: loan.startDate,
    endDate: loan.endDate,
    note: loan.note ?? null,
    status: loan.status,
    overdue: isOverdue(loan),
    decidedAt: loan.decidedAt ?? null,
    returnedAt: loan.returnedAt ?? null,
  };
}

// Shared by owners and admins: no deleting a tool that's lent out; pending requests on it are cancelled
// and those borrowers are told.
export async function deleteTool(ctx: MutationCtx, tool: Doc<"tools">) {
  const loans = await ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", tool._id)).collect();
  if (loans.some((l) => l.status === "approved")) {
    throw new ConvexError("It's lent out or reserved. Mark it returned before removing it.");
  }
  for (const l of loans) {
    if (l.status !== "pending") continue;
    await ctx.db.patch(l._id, { status: "cancelled" });
    await enqueueNotice(ctx, l, "tool_removed", l.borrowerId); // snapshots the tool's name before the delete below
  }
  await ctx.db.delete(tool._id);
}

// What a loan's lender or borrower sees of its automation: who was told what, and whether it got through.
// Names only; the raw error text is for admins.
export async function loanEvents(ctx: QueryCtx, loan: Doc<"loans">, viewer: Doc<"users">) {
  const rows = await ctx.db.query("automationEvents").withIndex("by_loan", (q) => q.eq("loanId", loan._id)).collect();
  return Promise.all(
    rows.map(async (e) => {
      const to = e.recipientId ?? loan.borrowerId; // reminders always go to the borrower
      const user = await ctx.db.get(to);
      return {
        _id: e._id,
        kind: e.kind,
        notice: e.notice ?? null,
        status: e.status,
        attempts: e.attempts,
        at: e.sentAt ?? e._creationTime,
        toYou: to === viewer._id,
        toName: user?.name.split(" ")[0] ?? "Someone",
        error: viewer.role === "admin" ? (e.lastError ?? null) : null,
      };
    }),
  );
}
