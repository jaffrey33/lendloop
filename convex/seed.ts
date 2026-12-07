import { internalMutation } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

// Demo neighbors, tools and a loan in every state, so the wall isn't empty. npx convex run seed:run
// Seeded users have fake clerkIds, so nobody can sign in as them. Their loans are history:
// no notifications are queued, but the overdue one gets Workflow B's daily reminder.
export const run = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (await ctx.db.query("tools").first()) return "Already seeded.";
    const people = ["Mina O.", "Teo R.", "Sam P.", "Priya N."];
    const ids = await Promise.all(
      people.map((name, i) =>
        ctx.db.insert("users", {
          clerkId: `seed|${i}`,
          email: `${name.split(" ")[0].toLowerCase()}@example.com`,
          name,
          role: "user",
          trustedLender: i === 0,
        }),
      ),
    );
    const tools: [number, string, Doc<"tools">["category"], Doc<"tools">["condition"]][] = [
      [0, "Cordless drill", "power_tools", "good"],
      [1, "Circular saw", "power_tools", "well_used"],
      [2, "Claw hammer", "hand_tools", "like_new"],
      [0, "Adjustable wrench set", "hand_tools", "good"],
      [3, "LED camp lantern", "camping", "like_new"],
      [3, "4-person tent", "camping", "good"],
      [1, "Pasta roller", "kitchen", "good"],
      [2, "Garden spade", "garden", "well_used"],
    ];
    const toolIds: Id<"tools">[] = [];
    for (const [owner, name, category, condition] of tools) {
      toolIds.push(
        await ctx.db.insert("tools", {
          ownerId: ids[owner], name, category, condition, description: "", createdAt: Date.now(),
        }),
      );
    }
    const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const ago = (days: number) => Date.now() - days * 864e5;
    const loan = (tool: number, borrower: number, from: number, to: number, extra: Partial<Doc<"loans">> = {}) =>
      ctx.db.insert("loans", {
        toolId: toolIds[tool], ownerId: ids[tools[tool][0]], borrowerId: ids[borrower],
        startDate: day(from), endDate: day(to), status: "pending", ...extra,
      });
    await loan(0, 2, -1, 9, { status: "approved", decidedAt: ago(2) }); // out now: an outline on the shadow board
    await loan(7, 3, -6, -3, { status: "approved", decidedAt: ago(7) }); // overdue
    await loan(5, 0, 6, 8, { note: "For a weekend at the lake. I'll dry it before I bring it back." });
    await loan(6, 0, -20, -18, { status: "returned", decidedAt: ago(21), returnedAt: ago(18) });
    await loan(1, 3, -10, -9, { status: "declined", decidedAt: ago(11) });
    return `Seeded ${people.length} neighbors, ${tools.length} tools and 5 loans.`;
  },
});
