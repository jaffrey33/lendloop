import { ConvexError, v } from "convex/values";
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
