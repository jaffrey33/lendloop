import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const dana = { subject: "user_dana", email: "dana@example.com", name: "Dana K." };

describe("users", () => {
  test("ensureUser needs a signed-in caller", async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(api.users.ensureUser, {})).rejects.toThrow("Sign in first");
  });

  test("ensureUser creates a plain user once", async () => {
    const t = convexTest(schema, modules);
    const asDana = t.withIdentity(dana);
    const first = await asDana.mutation(api.users.ensureUser, {});
    const second = await asDana.mutation(api.users.ensureUser, {});
    expect(second).toEqual(first);
    expect(await asDana.query(api.users.me, {})).toMatchObject({ name: "Dana K.", role: "user" });
  });

  test("ensureUser fills in email and name once the token carries them, never blanks them", async () => {
    const t = convexTest(schema, modules);
    await t.withIdentity({ subject: "user_dana" }).mutation(api.users.ensureUser, {});
    await t.withIdentity(dana).mutation(api.users.ensureUser, {});
    await t.withIdentity({ subject: "user_dana" }).mutation(api.users.ensureUser, {});
    const users = await t.run((ctx) => ctx.db.query("users").collect());
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ email: "dana@example.com", name: "Dana K." });
  });

  test("makeAdmin promotes by email", async () => {
    const t = convexTest(schema, modules);
    const asDana = t.withIdentity(dana);
    await asDana.mutation(api.users.ensureUser, {});
    await t.mutation(internal.users.makeAdmin, { email: "dana@example.com" });
    expect(await asDana.query(api.users.me, {})).toMatchObject({ role: "admin" });
  });
});

describe("tools.listPublic", () => {
  test("returns only the public projection and marks started approved loans", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, {});
    const tools = await t.query(api.tools.listPublic, {});
    expect(tools).toHaveLength(8);
    for (const tool of tools) expect(Object.keys(tool).sort()).toEqual(["_id", "category", "name", "onLoan"]);
    expect(tools.filter((x) => x.onLoan).map((x) => x.name)).toEqual(["Garden spade", "Cordless drill"]);
  });
});
