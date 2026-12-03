import { query } from "./_generated/server";
import { todayUTC } from "./lib/dates";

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
