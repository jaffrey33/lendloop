import { expect, test } from "vitest";
import { sign, signedHeaders, SIG_HEADER, TS_HEADER, verify } from "./lib/hmac";

const body = JSON.stringify({ eventId: "e1", toolName: "Ladder" });

test("a fresh, matching signature verifies", async () => {
  const h = await signedHeaders("s3cret", body);
  expect(await verify("s3cret", h[TS_HEADER], h[SIG_HEADER], body)).toBe(true);
});

test("a changed body, wrong secret, stale or future timestamp, or junk signature fails", async () => {
  const now = Date.now();
  const h = await signedHeaders("s3cret", body, now);
  expect(await verify("s3cret", h[TS_HEADER], h[SIG_HEADER], body + " ", now)).toBe(false);
  expect(await verify("other", h[TS_HEADER], h[SIG_HEADER], body, now)).toBe(false);
  expect(await verify("s3cret", h[TS_HEADER], h[SIG_HEADER], body, now + 301_000)).toBe(false);
  expect(await verify("s3cret", h[TS_HEADER], h[SIG_HEADER], body, now - 301_000)).toBe(false);
  expect(await verify("s3cret", h[TS_HEADER], "zz", body, now)).toBe(false);
  expect(await verify("s3cret", null, h[SIG_HEADER], body, now)).toBe(false);
});

test("matches a known HMAC-SHA256 vector, so n8n's Node crypto agrees", async () => {
  // node -e "crypto.createHmac('sha256','key').update('1700000000.{}').digest('hex')"
  expect(await sign("key", "1700000000", "{}")).toBe("9d713ed406bb7076d4123f0dc2c39d2df5c654ed4b0cd56b52c8b4c940bd63ae");
});
