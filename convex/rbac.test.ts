import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const tool = { name: "Ladder", category: "hand_tools", condition: "good", description: "" } as const;

// Owner Olive lists a ladder, borrower Ben asks for it, Mal is an unrelated user, Ada is admin.
async function setup() {
  const t = convexTest(schema, modules);
  const as = (name: string) => t.withIdentity({ subject: name, email: `${name}@example.com`, name });
  const [olive, ben, mal, ada] = ["olive", "ben", "mal", "ada"].map(as);
  for (const u of [olive, ben, mal, ada]) await u.mutation(api.users.ensureUser, {});
  await t.mutation(internal.users.makeAdmin, { email: "ada@example.com" });
  const toolId = await olive.mutation(api.tools.create, tool);
  const loanId = await ben.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(3) });
  return { t, olive, ben, mal, ada, toolId, loanId };
}

describe("tools", () => {
  test("only the owner can edit or delete a tool", async () => {
    const { mal, toolId } = await setup();
    await expect(mal.mutation(api.tools.update, { toolId, ...tool, name: "Mine now" })).rejects.toThrow("Only the tool's owner");
    await expect(mal.mutation(api.tools.remove, { toolId })).rejects.toThrow("Only the tool's owner");
  });

  test("names and descriptions are validated", async () => {
    const { olive } = await setup();
    await expect(olive.mutation(api.tools.create, { ...tool, name: "  " })).rejects.toThrow("Give the tool a name");
    await expect(olive.mutation(api.tools.create, { ...tool, description: "x".repeat(281) })).rejects.toThrow("280");
  });

  test("a lent-out tool can't be deleted; deleting cancels pending requests", async () => {
    const { olive, ben, ada, toolId, loanId } = await setup();
    await olive.mutation(api.loans.decide, { loanId, decision: "approve" });
    await expect(olive.mutation(api.tools.remove, { toolId })).rejects.toThrow("lent out");
    await expect(ada.mutation(api.admin.removeAnyListing, { toolId })).rejects.toThrow("lent out");

    const other = await olive.mutation(api.tools.create, { ...tool, name: "Drill" });
    await ben.mutation(api.loans.request, { toolId: other, startDate: day(1), endDate: day(2) });
    await olive.mutation(api.tools.remove, { toolId: other });
    const mine = await ben.query(api.loans.mine, {});
    expect(mine.find((l) => l.toolName === "Removed tool")?.status).toBe("cancelled");
  });

  test("the members' wall carries no emails", async () => {
    const { ben } = await setup();
    const wall = await ben.query(api.tools.listForMembers, {});
    expect(JSON.stringify(wall)).not.toContain("@example.com");
    expect(wall[0]).toMatchObject({ ownerName: "olive", youAsked: true, isMine: false, status: "available" });
  });
});

describe("loans", () => {
  test("request rules: not your own tool, no past dates, end after start, no double ask", async () => {
    const { olive, ben, toolId } = await setup();
    await expect(olive.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) })).rejects.toThrow("your own tool");
    await expect(ben.mutation(api.loans.request, { toolId, startDate: day(-1), endDate: day(2) })).rejects.toThrow("in the past");
    await expect(ben.mutation(api.loans.request, { toolId, startDate: day(3), endDate: day(2) })).rejects.toThrow("on or after");
    await expect(ben.mutation(api.loans.request, { toolId, startDate: day(5), endDate: day(6) })).rejects.toThrow("already asked");
  });

  test("only the owner decides and marks returned; only the borrower cancels", async () => {
    const { ben, mal, olive, loanId } = await setup();
    await expect(ben.mutation(api.loans.decide, { loanId, decision: "approve" })).rejects.toThrow("Only the tool's owner");
    await expect(mal.mutation(api.loans.decide, { loanId, decision: "approve" })).rejects.toThrow("Only the tool's owner");
    await expect(olive.mutation(api.loans.cancel, { loanId })).rejects.toThrow("Only the borrower");
    await olive.mutation(api.loans.decide, { loanId, decision: "approve" });
    await expect(ben.mutation(api.loans.markReturned, { loanId })).rejects.toThrow("Only the tool's owner");
  });

  test("state machine: no approving a returned loan, no cancelling an approved one", async () => {
    const { ben, olive, loanId } = await setup();
    await olive.mutation(api.loans.decide, { loanId, decision: "approve" });
    await expect(ben.mutation(api.loans.cancel, { loanId })).rejects.toThrow("already approved");
    await olive.mutation(api.loans.markReturned, { loanId });
    await expect(olive.mutation(api.loans.decide, { loanId, decision: "approve" })).rejects.toThrow("already returned");
  });

  test("overlapping dates: rejected on request and re-checked on approve", async () => {
    const { ben, mal, olive, toolId, loanId } = await setup();
    const clash = await mal.mutation(api.loans.request, { toolId, startDate: day(2), endDate: day(4) });
    await olive.mutation(api.loans.decide, { loanId, decision: "approve" });
    await expect(olive.mutation(api.loans.decide, { loanId: clash, decision: "approve" })).rejects.toThrow("already lent out");
    await mal.mutation(api.loans.cancel, { loanId: clash });
    await expect(mal.mutation(api.loans.request, { toolId, startDate: day(3), endDate: day(5) })).rejects.toThrow("already lent out");
    expect((await ben.query(api.loans.mine, {}))[0].status).toBe("approved");
  });

  test("a loan is visible to its lender, borrower and admins only", async () => {
    const { ada, ben, mal, olive, loanId } = await setup();
    for (const u of [olive, ben, ada]) expect((await u.query(api.loans.get, { loanId }))?._id).toBe(loanId);
    expect(await mal.query(api.loans.get, { loanId })).toBeNull();
    expect(await mal.query(api.loans.get, { loanId: "not-an-id" })).toBeNull();
  });
});

describe("admin", () => {
  test("admin functions reject regular users", async () => {
    const { mal, olive, toolId } = await setup();
    const { _id } = (await mal.query(api.users.me, {}))!;
    await expect(mal.query(api.admin.listAllLoans, {})).rejects.toThrow("Admins only");
    await expect(mal.query(api.admin.stats, {})).rejects.toThrow("Admins only");
    await expect(mal.query(api.admin.lenders, {})).rejects.toThrow("Admins only");
    await expect(mal.mutation(api.admin.removeAnyListing, { toolId })).rejects.toThrow("Admins only");
    await expect(olive.mutation(api.admin.setTrustedLender, { userId: _id, trusted: true })).rejects.toThrow("Admins only");
  });

  test("admins can remove any listing and set Trusted Lender", async () => {
    const { ada, olive, toolId } = await setup();
    const { _id } = (await olive.query(api.users.me, {}))!;
    await ada.mutation(api.admin.setTrustedLender, { userId: _id, trusted: true });
    expect((await olive.query(api.users.me, {}))!.trustedLender).toBe(true);
    await ada.mutation(api.admin.removeAnyListing, { toolId });
    expect(await ada.query(api.tools.listForMembers, {})).toHaveLength(0);
  });
});
