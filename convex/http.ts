import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import { SIG_HEADER, TS_HEADER, verify } from "./lib/hmac";

// Endpoints n8n calls. Each request is signed with N8N_INBOUND_SECRET over `${timestamp}.${rawBody}`
// (an empty body for GET); anything unsigned, tampered or older than 5 minutes gets 401.
// shortcut: a captured request can be replayed inside the 5-minute window; every endpoint here is idempotent,
// so a replay changes nothing. Add a nonce table if a non-idempotent endpoint ever lands here.
const signed = (handle: (ctx: ActionCtx, body: unknown) => Promise<unknown>) =>
  httpAction(async (ctx, req) => {
    const secret = process.env.N8N_INBOUND_SECRET;
    if (!secret) return Response.json({ error: "Not configured." }, { status: 503 });
    const raw = await req.text();
    if (!(await verify(secret, req.headers.get(TS_HEADER), req.headers.get(SIG_HEADER), raw))) {
      return Response.json({ error: "Bad or expired signature." }, { status: 401 });
    }
    let body: unknown;
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      return Response.json({ error: "Body must be JSON." }, { status: 400 });
    }
    try {
      return Response.json((await handle(ctx, body)) ?? { ok: true });
    } catch (err) {
      // Argument validation and ConvexErrors from the mutation: the caller sent something wrong.
      return Response.json({ error: String(err instanceof Error ? err.message : err).slice(0, 300) }, { status: 400 });
    }
  });

const http = httpRouter();

http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: signed((ctx) => ctx.runQuery(internal.automation.overdueLoans, {})),
});

http.route({
  path: "/n8n/reminder-status",
  method: "POST",
  handler: signed((ctx, body) => ctx.runMutation(internal.automation.recordReminder, body as never)),
});

http.route({
  path: "/n8n/workflow-failure",
  method: "POST",
  handler: signed((ctx, body) => ctx.runMutation(internal.automation.recordFailure, body as never)),
});

export default http;
