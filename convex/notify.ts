import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { signedHeaders } from "./lib/hmac";

export const MAX_ATTEMPTS = 5;
const backoffMs = (attempt: number) => 60_000 * 2 ** (attempt - 1); // 1, 2, 4, 8 minutes

// The payload for Workflow A: the recipient's details only, never the other party's.
export const payload = internalQuery({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const e = await ctx.db.get(eventId);
    if (!e || e.status !== "queued" || !e.notice || !e.recipientId || !e.loanId) return null;
    const [loan, to] = await Promise.all([ctx.db.get(e.loanId), ctx.db.get(e.recipientId)]);
    if (!loan || !to) return null;
    return {
      eventId,
      type: e.notice,
      loanStatus: e.notice === "requested" ? "pending" : e.notice === "tool_removed" ? "cancelled" : e.notice,
      toolName: e.toolName,
      recipientEmail: to.email,
      recipientName: to.name,
      startDate: loan.startDate,
      endDate: loan.endDate,
    };
  },
});

export const send = internalAction({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }): Promise<void> => {
    const body = await ctx.runQuery(internal.notify.payload, { eventId });
    if (!body) return; // already sent, failed for good, or its loan/recipient is gone

    const url = process.env.N8N_WEBHOOK_URL, secret = process.env.N8N_OUTBOUND_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.notify.record, { eventId, error: "N8N_WEBHOOK_URL or N8N_OUTBOUND_SECRET isn't set.", final: true });
      return;
    }
    const raw = JSON.stringify(body);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await signedHeaders(secret, raw)) },
        body: raw,
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`n8n answered ${res.status} ${(await res.text()).slice(0, 200)}`);
      await ctx.runMutation(internal.notify.record, { eventId });
    } catch (err) {
      await ctx.runMutation(internal.notify.record, { eventId, error: String(err instanceof Error ? err.message : err) });
    }
  },
});

// One attempt's outcome. On failure it schedules the next try with backoff, or marks the event failed.
// shortcut: if n8n got the message but its 200 was lost, the retry delivers it twice; n8n could dedupe on eventId.
export const record = internalMutation({
  args: { eventId: v.id("automationEvents"), error: v.optional(v.string()), final: v.optional(v.boolean()) },
  handler: async (ctx, { eventId, error, final }) => {
    const e = await ctx.db.get(eventId);
    if (!e || e.status !== "queued") return;
    const attempts = e.attempts + 1;
    if (error === undefined) return await ctx.db.patch(eventId, { status: "sent", attempts, sentAt: Date.now(), lastError: undefined });
    const giveUp = final || attempts >= MAX_ATTEMPTS;
    await ctx.db.patch(eventId, { attempts, lastError: error.slice(0, 500), ...(giveUp ? { status: "failed" as const } : {}) });
    if (!giveUp) await ctx.scheduler.runAfter(backoffMs(attempts), internal.notify.send, { eventId });
  },
});
