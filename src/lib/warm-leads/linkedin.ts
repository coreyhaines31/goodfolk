import "server-only";
import { call as treg, tregConfigured } from "@/lib/treg";
import { linkedinProfile, readEngagerRow } from "./linkedin-rows";
import type { EngagerSource, FoundEngagement } from "./provider";
import { RateLimited } from "./queue";

// LinkedIn engagers through Treg (TREG_API_KEY). LinkedIn's own API shares who reacted or
// commented only with apps approved for its Community Management API, so Treg reads the public
// comments and reactions on the post instead. That data is thinner: providers return a page of
// people and can miss some, reactions often come without a date, and nobody shares who reposted.
// Each post costs two Treg calls, about $0.0015 to $0.004 each.

const LIMIT = 50;

export const linkedinEngagers: EngagerSource = {
  id: "linkedin",
  network: "linkedin",
  label: "LinkedIn via Treg",
  coverage: { like: "partial", comment: "partial", repost: "none" },
  status() {
    return tregConfigured()
      ? {
          ready: true,
          summary: "Comments and reactions through Treg, which reads public LinkedIn data and can miss people. LinkedIn doesn't share who reposted.",
          needs: null,
        }
      : { ready: false, summary: "LinkedIn engagers aren't connected.", needs: "TREG_API_KEY, to read LinkedIn comments and reactions" };
  },
  async fetchEngagers(share) {
    const params = { post_urn: share.externalId, post_id: share.externalId.match(/\d{15,}/)?.[0], limit: LIMIT };
    const own = share.user.linkedinUrl ? (linkedinProfile(share.user.linkedinUrl)?.key ?? null) : null;
    const found: FoundEngagement[] = [];
    const failures: string[] = [];
    const truncatedKinds: string[] = [];

    const kinds = [
      ["comment", "treg.linkedin.post.comments", "comments"],
      ["like", "treg.linkedin.post.reactions", "reactions"],
    ] as const;
    for (const [kind, endpoint, field] of kinds) {
      try {
        const output = await treg<Record<string, unknown>>(endpoint, params);
        const rows = Array.isArray(output?.[field]) ? (output[field] as unknown[]) : [];
        for (const row of rows) {
          const person = readEngagerRow(row);
          // The teammate's own replies in their comments aren't leads.
          if (!person || person.key === own) continue;
          found.push({
            kind,
            engagerKey: `linkedin:${person.key}`,
            engagerName: person.name,
            engagerHandle: null,
            engagerUrl: person.url,
            engagerHeadline: person.headline,
            commentText: kind === "comment" ? person.text : null,
            engagedAt: person.at,
            externalId: kind === "comment" ? person.id : null,
          });
        }
        if (rows.length >= LIMIT) truncatedKinds.push(field);
      } catch (err) {
        // treg.ts reports the status in its message; a 429 means Treg or its provider is rate limiting.
        if (/ returned 429\b/.test((err as Error).message)) throw new RateLimited(`Treg rate limit on ${field}`);
        failures.push(`${field}: ${(err as Error).message.slice(0, 200)}`);
      }
    }
    if (failures.length === kinds.length) throw new Error(failures.join(" · "));
    const notes = [
      ...truncatedKinds.map((k) => `Showing the first ${LIMIT} LinkedIn ${k}.`),
      ...failures.map((f) => `Couldn't read LinkedIn ${f.split(":")[0]} this time.`),
    ];
    return { found, note: notes.join(" ") || null };
  },
};
