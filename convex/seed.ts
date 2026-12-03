import { internalMutation } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

// Demo neighbors and tools so the wall isn't empty. npx convex run seed:run
// Seeded users have fake clerkIds, so nobody can sign in as them.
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
    const toolIds = [];
    for (const [owner, name, category, condition] of tools) {
      toolIds.push(
        await ctx.db.insert("tools", {
          ownerId: ids[owner], name, category, condition, description: "", createdAt: Date.now(),
        }),
      );
    }
    // One tool out right now, so the shadow board shows an outline.
    const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    await ctx.db.insert("loans", {
      toolId: toolIds[0], ownerId: ids[0], borrowerId: ids[2],
      startDate: day(-1), endDate: day(9), status: "approved", decidedAt: Date.now(),
    });
    return `Seeded ${people.length} neighbors and ${tools.length} tools.`;
  },
});
