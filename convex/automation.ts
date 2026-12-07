import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { todayUTC } from "./lib/dates";
import { isDate } from "./lib/loans";

const overdueKey = (loanId: string, date: string) => `overdue:${loanId}:${date}`;

// Workflow B reads this: approved loans past their end date that haven't had today's reminder yet.
// Only what the reminder needs leaves Convex.
export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUTC();
    const late = await ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", today))
      .collect();
    const out = [];
    for (const loan of late) {
      const done = await ctx.db
        .query("automationEvents")
        .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", overdueKey(loan._id, today)))
        .first();
      if (done?.status === "sent") continue;
      const [borrower, tool] = await Promise.all([ctx.db.get(loan.borrowerId), ctx.db.get(loan.toolId)]);
      if (!borrower || !tool) continue;
      out.push({
        loanId: loan._id,
        borrowerEmail: borrower.email,
        borrowerFirstName: borrower.name.split(" ")[0],
        toolName: tool.name,
        endDate: loan.endDate,
      });
    }
    return out;
  },
});

// Workflow B's write-back. Keyed by loan and day, so n8n retries update one row instead of adding more;
// Convex mutations are serializable, so two concurrent retries can't both insert.
export const recordReminder = internalMutation({
  args: {
    loanId: v.id("loans"),
    reminderDate: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { loanId, reminderDate, status, error }) => {
    if (!isDate(reminderDate)) throw new ConvexError("reminderDate must be YYYY-MM-DD.");
    if (!(await ctx.db.get(loanId))) throw new ConvexError("No such loan.");
    const dedupeKey = overdueKey(loanId, reminderDate);
    const row = await ctx.db.query("automationEvents").withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", dedupeKey)).first();
    const fields = { status, lastError: error?.slice(0, 500), ...(status === "sent" ? { sentAt: Date.now() } : {}) };
    if (!row) {
      await ctx.db.insert("automationEvents", { loanId, kind: "overdue_reminder", dedupeKey, attempts: 1, ...fields });
    } else if (row.status !== "sent") {
      // A late "failed" never overwrites a "sent".
      await ctx.db.patch(row._id, { attempts: row.attempts + 1, ...fields });
    }
  },
});

// Workflow C's report. One row per failed execution, so a repeated report is a no-op.
export const recordFailure = internalMutation({
  args: { workflow: v.string(), executionId: v.string(), node: v.optional(v.string()), message: v.string() },
  handler: async (ctx, { workflow, executionId, node, message }) => {
    const dedupeKey = `failure:${executionId}`;
    const seen = await ctx.db.query("automationEvents").withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", dedupeKey)).first();
    if (seen) return;
    await ctx.db.insert("automationEvents", {
      kind: "workflow_failure",
      dedupeKey,
      status: "failed",
      attempts: 1,
      lastError: `${workflow}${node ? ` › ${node}` : ""}: ${message}`.slice(0, 500),
    });
  },
});
