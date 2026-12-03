import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type MutationCtx } from "./_generated/server";
import { userMutation, userQuery } from "./lib/auth";
import { todayUTC } from "./lib/dates";
import { deleteTool } from "./lib/loans";
import { category, condition } from "./schema";

// No auth. Returns an explicit projection: no owner, condition or description leaves the server.
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const today = todayUTC();
    // shortcut: reads every tool and approved loan, fine for a neighborhood; paginate past a few thousand rows.
    const [tools, approved] = await Promise.all([
      ctx.db.query("tools").order("desc").collect(),
      ctx.db
        .query("loans")
        .withIndex("by_status_endDate", (q) => q.eq("status", "approved"))
        .collect(),
    ]);
    const out = new Set(approved.filter((l) => l.startDate <= today).map((l) => l.toolId));
    return tools.map((t) => ({ _id: t._id, name: t.name, category: t.category, onLoan: out.has(t._id) }));
  },
});

// Signed-in wall: owner names, availability and whether you already asked. No emails.
export const listForMembers = userQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUTC();
    // shortcut: same full scan as listPublic; paginate past a few thousand tools.
    const [tools, approved, myLoans, users] = await Promise.all([
      ctx.db.query("tools").order("desc").collect(),
      ctx.db.query("loans").withIndex("by_status_endDate", (q) => q.eq("status", "approved")).collect(),
      ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id)).collect(),
      ctx.db.query("users").collect(),
    ]);
    const people = new Map(users.map((u) => [u._id, u]));
    const asked = new Set(myLoans.filter((l) => l.status === "pending").map((l) => l.toolId));
    const byTool = new Map<Id<"tools">, Doc<"loans">[]>();
    for (const l of approved) byTool.set(l.toolId, [...(byTool.get(l.toolId) ?? []), l]);

    return tools.map((t) => {
      const loans = (byTool.get(t._id) ?? []).sort((a, b) => a.startDate.localeCompare(b.startDate));
      const current = loans.find((l) => l.startDate <= today);
      const next = loans.find((l) => l.startDate > today);
      const owner = people.get(t.ownerId);
      return {
        _id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        description: t.description,
        ownerId: t.ownerId,
        ownerName: owner?.name ?? "Unknown",
        trustedLender: owner?.trustedLender ?? false,
        isMine: t.ownerId === ctx.user._id,
        youAsked: asked.has(t._id),
        status: current ? (current.endDate < today ? "overdue" : "on_loan") : next ? "reserved" : "available",
        until: current?.endDate ?? null,
        reservedFrom: next?.startDate ?? null,
      } as const;
    });
  },
});

const toolFields = { name: v.string(), category, condition, description: v.string() };

function clean({ name, description }: { name: string; description: string }) {
  const n = name.trim(), d = description.trim();
  if (!n) throw new ConvexError("Give the tool a name so neighbors can find it.");
  if (n.length > 60) throw new ConvexError("Keep the name under 60 characters.");
  if (d.length > 280) throw new ConvexError("Keep the description under 280 characters.");
  return { name: n, description: d };
}

export const create = userMutation({
  args: toolFields,
  handler: async (ctx, args) => {
    return await ctx.db.insert("tools", {
      ...args, ...clean(args), ownerId: ctx.user._id, createdAt: Date.now(),
    });
  },
});

async function ownTool(ctx: MutationCtx & { user: Doc<"users"> }, toolId: Id<"tools">) {
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.ownerId !== ctx.user._id) throw new ConvexError("Only the tool's owner can change it.");
  return tool;
}

export const update = userMutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...args }) => {
    await ownTool(ctx, toolId);
    await ctx.db.patch(toolId, { ...args, ...clean(args) });
  },
});

export const remove = userMutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    await deleteTool(ctx, await ownTool(ctx, toolId));
  },
});
