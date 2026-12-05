import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { signedHeaders, SIG_HEADER, TS_HEADER, verify } from "./lib/hmac";
import schema from "./schema";
import { modules } from "./test.setup";

const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const tool = { name: "Ladder", category: "hand_tools", condition: "good", description: "" } as const;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook/lendloop-notify");
  vi.stubEnv("N8N_OUTBOUND_SECRET", "out-secret");
  vi.stubEnv("N8N_INBOUND_SECRET", "in-secret");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema, modules);
  const as = (name: string) => t.withIdentity({ subject: name, email: `${name}@example.com`, name: `${name} Smith` });
  const [olive, ben] = [as("olive"), as("ben")];
  for (const u of [olive, ben]) await u.mutation(api.users.ensureUser, {});
  const toolId = await olive.mutation(api.tools.create, tool);
  const events = () => t.run((ctx) => ctx.db.query("automationEvents").collect());
  const drain = () => t.finishAllScheduledFunctions(vi.runAllTimers);
  return { t, olive, ben, toolId, events, drain };
}

describe("outbox (Workflow A)", () => {
  test("each loan change queues one signed message for the right person, with only their details", async () => {
    const fetch = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetch);
    const { olive, ben, toolId, events, drain } = await setup();

    const loanId = await ben.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await olive.mutation(api.loans.decide, { loanId, decision: "approve" });
    await olive.mutation(api.loans.markReturned, { loanId });
    await drain();

    const sent = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => {
      const h = init.headers as Record<string, string>;
      return { body: JSON.parse(init.body as string), raw: init.body as string, ts: h[TS_HEADER], sig: h[SIG_HEADER] };
    });
    expect(sent.map((s) => [s.body.type, s.body.recipientEmail])).toEqual([
      ["requested", "olive@example.com"],
      ["approved", "ben@example.com"],
      ["returned", "ben@example.com"],
    ]);
    for (const s of sent) expect(await verify("out-secret", s.ts, s.sig, s.raw)).toBe(true);
    // The owner's message never carries the borrower's email, and the other way round.
    expect(sent[0].raw).not.toContain("ben@");
    expect(sent[1].raw).not.toContain("olive@");
    expect((await events()).map((e) => e.status)).toEqual(["sent", "sent", "sent"]);
  });

  test("a failing n8n is retried with backoff, then the event is marked failed", async () => {
    const fetch = vi.fn(async () => new Response("boom", { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    const { ben, toolId, events, drain } = await setup();
    await ben.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await drain();
    expect(fetch).toHaveBeenCalledTimes(5);
    const [e] = await events();
    expect(e).toMatchObject({ status: "failed", attempts: 5 });
    expect(e.lastError).toContain("500");
  });

  test("removing a tool tells the borrowers whose requests it cancelled", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok")));
    const { olive, ben, toolId, events, drain } = await setup();
    await ben.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await olive.mutation(api.tools.remove, { toolId });
    await drain();
    expect((await events()).map((e) => [e.notice, e.toolName, e.status])).toEqual([
      ["requested", "Ladder", "sent"],
      ["tool_removed", "Ladder", "sent"],
    ]);
  });
});

describe("signed endpoints for n8n", () => {
  const call = async (t: ReturnType<typeof convexTest>, path: string, body?: object, secret = "in-secret") => {
    const raw = body ? JSON.stringify(body) : "";
    return t.fetch(path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(await signedHeaders(secret, raw)) },
      body: body ? raw : undefined,
    });
  };

  test("unsigned or wrongly signed requests get 401", async () => {
    const { t } = await setup();
    expect((await t.fetch("/n8n/overdue-loans", { method: "GET" })).status).toBe(401);
    expect((await call(t, "/n8n/overdue-loans", undefined, "wrong")).status).toBe(401);
    expect((await call(t, "/n8n/workflow-failure", { workflow: "A", executionId: "1", message: "x" }, "wrong")).status).toBe(401);
  });

  test("overdue list and reminder write-back are idempotent per loan and day", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok")));
    const { t, olive, ben, toolId, events } = await setup();
    const loanId = await ben.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await olive.mutation(api.loans.decide, { loanId, decision: "approve" });
    vi.setSystemTime(Date.now() + 4 * 864e5); // two days late

    const list = await (await call(t, "/n8n/overdue-loans")).json();
    expect(list).toEqual([{ loanId, borrowerEmail: "ben@example.com", borrowerFirstName: "ben", toolName: "Ladder", endDate: day(-2) }]);

    const today = day(0);
    expect((await call(t, "/n8n/reminder-status", { loanId, reminderDate: today, status: "failed", error: "smtp" })).status).toBe(200);
    expect((await call(t, "/n8n/reminder-status", { loanId, reminderDate: today, status: "sent" })).status).toBe(200);
    expect((await call(t, "/n8n/reminder-status", { loanId, reminderDate: today, status: "sent" })).status).toBe(200);
    expect((await call(t, "/n8n/reminder-status", { loanId, reminderDate: today, status: "failed" })).status).toBe(200);
    const reminders = (await events()).filter((e) => e.kind === "overdue_reminder");
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({ status: "sent", attempts: 2 });
    expect(await (await call(t, "/n8n/overdue-loans")).json()).toEqual([]); // no second reminder today
  });

  test("bad input gets 400, and a repeated failure report is stored once", async () => {
    const { t, events } = await setup();
    expect((await call(t, "/n8n/reminder-status", { loanId: "nope", reminderDate: "2026-01-01", status: "sent" })).status).toBe(400);
    const report = { workflow: "Request notification", executionId: "42", node: "Discord", message: "timeout" };
    expect((await call(t, "/n8n/workflow-failure", report)).status).toBe(200);
    expect((await call(t, "/n8n/workflow-failure", report)).status).toBe(200);
    expect((await events()).map((e) => [e.kind, e.lastError])).toEqual([["workflow_failure", "Request notification › Discord: timeout"]]);
  });
});
