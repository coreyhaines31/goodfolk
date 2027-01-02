import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Unsubscribe links in boost emails work without signing in. A token names one person in one
// workspace, sealed with AES-256-GCM under a key derived from the app secret: it can't be read,
// forged or pointed at someone else, and it keeps working after the nudge or post it came with is
// deleted. Links from the first version (a nudge ID plus an HMAC of it) still parse.
// No app imports, so `node --test` runs this file directly.

export type UnsubscribeTarget = { organizationId: string; userId: string } | { nudgeId: string };

const key = (secret: string) => createHash("sha256").update(`boost-unsubscribe-key:${secret}`).digest();

export function unsubscribeToken(organizationId: string, userId: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const sealed = Buffer.concat([cipher.update(`${organizationId}:${userId}`, "utf8"), cipher.final()]);
  return `v2.${Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url")}`;
}

// Who a token was made for, or null when it's malformed, tampered with, or made with another secret.
export function readUnsubscribeToken(token: string, secret: string): UnsubscribeTarget | null {
  if (token.startsWith("v2.")) {
    const raw = Buffer.from(token.slice(3), "base64url");
    if (raw.length < 12 + 16 + 3) return null;
    try {
      const decipher = createDecipheriv("aes-256-gcm", key(secret), raw.subarray(0, 12));
      decipher.setAuthTag(raw.subarray(12, 28));
      const [organizationId, userId, ...rest] = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8").split(":");
      return organizationId && userId && !rest.length ? { organizationId, userId } : null;
    } catch {
      return null;
    }
  }
  // First version: `${nudgeId}.${HMAC of it}`.
  const [nudgeId, sig, ...rest] = token.split(".");
  if (!nudgeId || !sig || rest.length || !/^[\w-]{1,64}$/.test(nudgeId)) return null;
  const given = Buffer.from(sig);
  const expected = Buffer.from(createHmac("sha256", secret).update(`boost-unsubscribe:${nudgeId}`).digest("base64url"));
  return given.length === expected.length && timingSafeEqual(given, expected) ? { nudgeId } : null;
}
