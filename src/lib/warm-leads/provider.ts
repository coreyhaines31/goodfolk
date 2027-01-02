import "server-only";
import type { Network } from "@/lib/networks";
import { linkedinEngagers } from "./linkedin";
import type { EngagementKind } from "./report";
import { xEngagers } from "./x";

// Where warm leads come from. Each source reads, for one post goodfolk published, the people who
// liked, commented on or reposted it. Sources only read: nothing here reacts, replies, reposts or
// messages anyone, and the app only links to the original post and the person's profile.

export type FoundEngagement = {
  kind: EngagementKind;
  engagerKey: string;
  engagerName: string;
  engagerHandle: string | null;
  engagerUrl: string | null;
  engagerHeadline: string | null;
  commentText: string | null;
  engagedAt: Date | null;
  // The network's own ID for a reply, comment or quote, so each is stored once.
  externalId: string | null;
};

export type ShareToRead = {
  id: string;
  network: string;
  externalId: string;
  user: { id: string; linkedinUrl: string | null };
};

// "full": everyone the network lists. "partial": a third party's public read, which misses people.
// "none": the network doesn't say who.
export type Coverage = Record<EngagementKind, "full" | "partial" | "none">;

export type SourceStatus = {
  ready: boolean;
  // What this source reads right now, in plain words.
  summary: string;
  // What an admin needs to set for it to work (or work fully), or null.
  needs: string | null;
};

export interface EngagerSource {
  id: string;
  network: Network;
  label: string;
  coverage: Coverage;
  status(): SourceStatus;
  // note says what this read missed, such as likes that need a reconnect. Throws when nothing could be read.
  fetchEngagers(share: ShareToRead): Promise<{ found: FoundEngagement[]; note: string | null }>;
}

export const engagerSources: EngagerSource[] = [xEngagers, linkedinEngagers];
