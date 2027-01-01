import "server-only";
import type { Network } from "@/lib/networks";
import { linkedinProvider } from "./linkedin";
import { sampleProvider } from "./sample";
import { xProvider } from "./x";

// Where Discover posts come from. Each provider searches one source for the workspace's niche and
// scores each post against its author's own recent posts (see score.ts). Providers are picked
// from env: X recent search with X_BEARER_TOKEN, LinkedIn through Treg with TREG_API_KEY. With
// neither, the feed shows sample posts, always labeled as example data.

export type NicheQuery = { topics: string[]; keywords: string[]; accounts: string[]; network?: Network };

export type NichePost = {
  network: Network;
  externalId: string;
  url: string;
  authorName: string;
  authorHandle: string | null;
  authorUrl: string | null;
  // Stable per author, so admins can hide everything from one person.
  authorKey: string;
  text: string;
  topic: string | null;
  postedAt: Date;
  likes: number;
  comments: number;
  reposts: number;
  impressions: number | null;
  metric: "impressions" | "engagements";
  authorMedian: number;
  breakout: number;
};

export interface DiscoverProvider {
  id: string;
  label: string;
  // True for made-up posts. The UI labels them "Example data" and never links them as real.
  example: boolean;
  network: Network | "all";
  fetchNichePosts(query: NicheQuery): Promise<NichePost[]>;
}

export function discoverProviders(): DiscoverProvider[] {
  const live = [process.env.X_BEARER_TOKEN && xProvider, process.env.TREG_API_KEY && linkedinProvider].filter(Boolean) as DiscoverProvider[];
  return live.length > 0 ? live : [sampleProvider];
}
