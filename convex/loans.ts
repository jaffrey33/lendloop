import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { userMutation, userQuery } from "./lib/auth";
import { todayUTC } from "./lib/dates";
import { assertNoApprovedOverlap, assertTransition, isDate, loanEvents, loanView } from "./lib/loans";
import { enqueueNotice } from "./lib/notify";

export const request = userMutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, { toolId, startDate, endDate, note }) => {
    const tool = await ctx.db.get(toolId);
    if (!tool) throw new ConvexError("That tool is no longer on the wall.");
    if (tool.ownerId === ctx.user._id) throw new ConvexError("You can't borrow your own tool.");
    if (!isDate(startDate) || !isDate(endDate)) throw new ConvexError("Pick both dates.");
    if (startDate < todayUTC()) throw new ConvexError("The pick-up date can't be in the past.");
    if (endDate < startDate) throw new ConvexError("The return date has to be on or after the pick-up date.");
    const trimmed = note?.trim();
    if (trimmed && trimmed.length > 200) throw new ConvexError("Keep the note under 200 characters.");

    const mine = await ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id)).collect();
    if (mine.some((l) => l.toolId === toolId && l.status === "pending")) {
      throw new ConvexError("You already asked for this tool. Cancel that request to ask for other dates.");
    }
    await assertNoApprovedOverlap(ctx, toolId, { startDate, endDate });

    const loanId = await ctx.db.insert("loans", {
      toolId, ownerId: tool.ownerId, borrowerId: ctx.user._id, startDate, endDate,
      note: trimmed || undefined, status: "pending",
    });
    await enqueueNotice(ctx, (await ctx.db.get(loanId))!, "requested", tool.ownerId);
    return loanId;
  },
});

export const cancel = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await ctx.db.get(loanId);
    if (!loan || loan.borrowerId !== ctx.user._id) throw new ConvexError("Only the borrower can cancel this request.");
    assertTransition(loan.status, "cancelled");
    await ctx.db.patch(loanId, { status: "cancelled", decidedAt: Date.now() });
    await enqueueNotice(ctx, loan, "cancelled", loan.ownerId);
  },
});

export const decide = userMutation({
  args: { loanId: v.id("loans"), decision: v.union(v.literal("approve"), v.literal("decline")) },
  handler: async (ctx, { loanId, decision }) => {
    const loan = await ctx.db.get(loanId);
    if (!loan || loan.ownerId !== ctx.user._id) throw new ConvexError("Only the tool's owner can decide on this request.");
    const status = decision === "approve" ? "approved" : "declined";
    assertTransition(loan.status, status);
    if (status === "approved") await assertNoApprovedOverlap(ctx, loan.toolId, loan);
    await ctx.db.patch(loanId, { status, decidedAt: Date.now() });
    await enqueueNotice(ctx, loan, status, loan.borrowerId);
  },
});

export const markReturned = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await ctx.db.get(loanId);
    if (!loan || loan.ownerId !== ctx.user._id) throw new ConvexError("Only the tool's owner can mark it returned.");
    assertTransition(loan.status, "returned");
    await ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() });
    await enqueueNotice(ctx, loan, "returned", loan.borrowerId);
  },
});

const newestFirst = (a: Doc<"loans">, b: Doc<"loans">) => b._creationTime - a._creationTime;

// Cards show one line of activity: the loan's most recent automation event.
const withLatestEvent = (ctx: QueryCtx & { user: Doc<"users"> }) => async (l: Doc<"loans">) => ({
  ...(await loanView(ctx, l)),
  latestEvent: (await loanEvents(ctx, l, ctx.user)).at(-1) ?? null,
});

export const mine = userQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id)).collect();
    return Promise.all(loans.sort(newestFirst).map(withLatestEvent(ctx)));
  },
});

export const incoming = userQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db.query("loans").withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id)).collect();
    return Promise.all(loans.sort(newestFirst).map(withLatestEvent(ctx)));
  },
});

// One loan, for its lender, its borrower or an admin. Anyone else (or a bad id from the URL) gets null,
// so the page can't tell "not yours" from "doesn't exist".
export const get = userQuery({
  args: { loanId: v.string() },
  handler: async (ctx, { loanId }) => {
    const id = ctx.db.normalizeId("loans", loanId);
    const loan = id && (await ctx.db.get(id));
    const allowed = loan && (loan.ownerId === ctx.user._id || loan.borrowerId === ctx.user._id || ctx.user.role === "admin");
    if (!allowed) return null;
    return {
      ...(await loanView(ctx, loan)),
      viewerIsOwner: loan.ownerId === ctx.user._id,
      events: await loanEvents(ctx, loan, ctx.user),
    };
  },
});
