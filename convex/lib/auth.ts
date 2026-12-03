import { customCtx, customMutation, customQuery } from "convex-helpers/server/customFunctions";
import { ConvexError } from "convex/values";
import { mutation, query, type QueryCtx } from "../_generated/server";

// The caller is always resolved from the Clerk JWT, never from function arguments.
export async function currentUser(ctx: Pick<QueryCtx, "auth" | "db">) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("Sign in first.");
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();
  if (!user) throw new ConvexError("Your account isn't set up yet. Reload the page.");
  return user;
}

async function currentAdmin(ctx: Pick<QueryCtx, "auth" | "db">) {
  const user = await currentUser(ctx);
  if (user.role !== "admin") throw new ConvexError("Admins only.");
  return user;
}

export const userQuery = customQuery(query, customCtx(async (ctx) => ({ user: await currentUser(ctx) })));
export const userMutation = customMutation(mutation, customCtx(async (ctx) => ({ user: await currentUser(ctx) })));
export const adminQuery = customQuery(query, customCtx(async (ctx) => ({ user: await currentAdmin(ctx) })));
export const adminMutation = customMutation(mutation, customCtx(async (ctx) => ({ user: await currentAdmin(ctx) })));
