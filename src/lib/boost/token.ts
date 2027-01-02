import { createHmac, timingSafeEqual } from "node:crypto";

// Unsubscribe links in boost emails work without signing in. The token is a nudge ID (random, and
// meaningless on its own) plus an HMAC of it, so it names no person or workspace and can't be
// forged or pointed at someone else. No app imports, so `node --test` runs this file directly.

const sign = (nudgeId: string, secret: string) => createHmac("sha256", secret).update(`boost-unsubscribe:${nudgeId}`).digest("base64url");

export function unsubscribeToken(nudgeId: string, secret: string) {
  return `${nudgeId}.${sign(nudgeId, secret)}`;
}

// The nudge ID a token was made for, or null when it's malformed or the signature doesn't match.
export function readUnsubscribeToken(token: string, secret: string) {
  const [nudgeId, sig, ...rest] = token.split(".");
  if (!nudgeId || !sig || rest.length || !/^[\w-]{1,64}$/.test(nudgeId)) return null;
  const given = Buffer.from(sig);
  const expected = Buffer.from(sign(nudgeId, secret));
  return given.length === expected.length && timingSafeEqual(given, expected) ? nudgeId : null;
}
