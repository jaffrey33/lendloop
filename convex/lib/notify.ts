import type { Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { notice } from "../schema";

export type Notice = Infer<typeof notice>;

// Outbox: the event row commits with the loan change, and the send runs after. A retry
// only re-sends; it never repeats the loan change. The dedupe key makes a second enqueue a no-op.
export async function enqueueNotice(ctx: MutationCtx, loan: Doc<"loans">, what: Notice, recipientId: Id<"users">) {
  const dedupeKey = `${loan._id}:${what}`;
  const seen = await ctx.db.query("automationEvents").withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", dedupeKey)).first();
  if (seen) return;
  const tool = await ctx.db.get(loan.toolId);
  const eventId = await ctx.db.insert("automationEvents", {
    loanId: loan._id,
    kind: "request_notification",
    dedupeKey,
    notice: what,
    recipientId,
    toolName: tool?.name ?? "Removed tool",
    status: "queued",
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.notify.send, { eventId });
}
