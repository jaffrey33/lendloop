import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";

// Runs on every sign-in; creates the user row the first time and keeps email/name in step with Clerk.
export const ensureUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Sign in first.");
    const email = identity.email;
    const name = identity.name || identity.givenName;
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (existing) {
      // Only overwrite with values the token actually carries, never with blanks.
      const patch = {
        ...(email && email !== existing.email ? { email } : {}),
        ...(name && name !== existing.name ? { name } : {}),
      };
      if (Object.keys(patch).length) await ctx.db.patch(existing._id, patch);
      return existing._id;
    }
    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      email: email ?? "",
      name: name ?? "Neighbor",
      role: "user", // admins are only ever made with makeAdmin below
      trustedLender: false,
    });
  },
});

// What the UI needs about the signed-in person; null while signed out or not yet synced.
export const me = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    return user && { _id: user._id, name: user.name, role: user.role, trustedLender: user.trustedLender };
  },
});

// npx convex run users:makeAdmin '{"email":"you@example.com"}'
export const makeAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!user) throw new ConvexError(`No user with email ${email}. Sign in once first.`);
    await ctx.db.patch(user._id, { role: "admin" });
  },
});
