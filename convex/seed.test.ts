import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

test("the seed has one overdue loan for Workflow B, queues no notifications, and runs once", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  expect(await t.query(internal.automation.overdueLoans, {})).toEqual([
    expect.objectContaining({ borrowerFirstName: "Priya", toolName: "Garden spade" }),
  ]);
  expect(await t.run((ctx) => ctx.db.query("automationEvents").collect())).toEqual([]);
  expect(await t.mutation(internal.seed.run, {})).toBe("Already seeded.");
});
