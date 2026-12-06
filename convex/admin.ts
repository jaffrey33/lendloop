import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { adminMutation, adminQuery } from "./lib/auth";
import { todayUTC } from "./lib/dates";
import { deleteTool, isOverdue, loanView } from "./lib/loans";

// shortcut: admin views scan whole tables; fine for one neighborhood, paginate past a few thousand rows.

export const listAllLoans = adminQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db.query("loans").order("desc").collect();
    return Promise.all(loans.map((l) => loanView(ctx, l)));
  },
});

export const removeAnyListing = adminMutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const tool = await ctx.db.get(toolId);
    if (!tool) throw new ConvexError("That listing is already gone.");
    await deleteTool(ctx, tool);
  },
});

export const setTrustedLender = adminMutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    if (!(await ctx.db.get(userId))) throw new ConvexError("No such user.");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

export const stats = adminQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUTC();
    const weekAgo = Date.now() - 7 * 864e5;
    const [approved, events] = await Promise.all([
      ctx.db.query("loans").withIndex("by_status_endDate", (q) => q.eq("status", "approved")).collect(),
      ctx.db.query("automationEvents").collect(),
    ]);
    const thisWeek = events.filter((e) => e._creationTime >= weekAgo && e.kind !== "workflow_failure");
    const delivered = thisWeek.filter((e) => e.status === "sent").length;
    const settled = thisWeek.filter((e) => e.status !== "queued").length;
    return {
      activeLoans: approved.filter((l) => l.startDate <= today).length,
      overdue: approved.filter((l) => isOverdue(l, today)).length,
      deliveredPct: settled ? Math.round((delivered / settled) * 100) : null,
      failedRuns: events.filter((e) => e.status === "failed").length,
    };
  },
});

export const lenders = adminQuery({
  args: {},
  handler: async (ctx) => {
    const [users, tools, returned] = await Promise.all([
      ctx.db.query("users").collect(),
      ctx.db.query("tools").collect(),
      ctx.db.query("loans").withIndex("by_status_endDate", (q) => q.eq("status", "returned")).collect(),
    ]);
    return users
      .map((u) => ({
        _id: u._id,
        name: u.name,
        role: u.role,
        trustedLender: u.trustedLender,
        toolsListed: tools.filter((t) => t.ownerId === u._id).length,
        loansCompleted: returned.filter((l) => l.ownerId === u._id).length,
      }))
      .sort((a, b) => b.loansCompleted - a.loansCompleted || b.toolsListed - a.toolsListed);
  },
});

// The Automation tab: newest events first, with the loan and recipient by name.
export const listAutomationEvents = adminQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("automationEvents").order("desc").take(50);
    return Promise.all(
      rows.map(async (e) => {
        const loan = e.loanId ? await ctx.db.get(e.loanId) : null;
        const to = e.recipientId ?? loan?.borrowerId;
        const [tool, user] = await Promise.all([loan && !e.toolName ? ctx.db.get(loan.toolId) : null, to ? ctx.db.get(to) : null]);
        return {
          _id: e._id,
          _creationTime: e._creationTime,
          kind: e.kind,
          notice: e.notice ?? null,
          status: e.status,
          attempts: e.attempts,
          lastError: e.lastError ?? null,
          loanId: e.loanId ?? null,
          toolName: e.toolName ?? tool?.name ?? null,
          recipientName: user?.name ?? null,
          // Only request notifications are sent by Convex; a failed reminder is picked up by the next daily run.
          canRetry: e.kind === "request_notification" && e.status === "failed",
        };
      }),
    );
  },
});

// Re-sends the same event id, so a receiver deduping on eventId still sees one message.
// The try count carries on, so a manual retry gets one attempt before the event is marked failed again.
export const retryEvent = adminMutation({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const e = await ctx.db.get(eventId);
    if (!e || e.kind !== "request_notification" || e.status !== "failed") {
      throw new ConvexError("Only a failed request notification can be retried.");
    }
    await ctx.db.patch(eventId, { status: "queued" });
    await ctx.scheduler.runAfter(0, internal.notify.send, { eventId });
  },
});
