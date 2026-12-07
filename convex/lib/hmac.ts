// HMAC-SHA256 over `${timestamp}.${rawBody}`, hex encoded. Same scheme both directions, different secret each way.
// Web Crypto only, so it runs in the default Convex runtime and in HTTP actions.

export const SIG_HEADER = "X-LendLoop-Signature";
export const TS_HEADER = "X-LendLoop-Timestamp";
const MAX_SKEW_SECONDS = 300;

const enc = new TextEncoder();
const key = (secret: string) =>
  crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export async function sign(secret: string, timestamp: string, body: string) {
  const mac = await crypto.subtle.sign("HMAC", await key(secret), enc.encode(`${timestamp}.${body}`));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signedHeaders(secret: string, body: string, now = Date.now()) {
  const timestamp = String(Math.floor(now / 1000));
  return { [TS_HEADER]: timestamp, [SIG_HEADER]: await sign(secret, timestamp, body) };
}

// True only for a fresh timestamp and a matching signature. subtle.verify does the comparison,
// so it isn't a plain string compare that leaks timing.
export async function verify(secret: string, timestamp: string | null, signature: string | null, body: string, now = Date.now()) {
  if (!timestamp || !signature || !/^\d+$/.test(timestamp) || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
  const bytes = new Uint8Array(signature.match(/../g)!.map((h) => parseInt(h, 16)));
  return crypto.subtle.verify("HMAC", await key(secret), bytes, enc.encode(`${timestamp}.${body}`));
}
