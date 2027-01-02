// The weekly warm leads report: who engaged with which teammate's posts, grouped per teammate and
// rolled up to one row per engager for sales, plus the CSV export. No runtime imports, so
// `node --test` runs this file directly.

export type EngagementKind = "like" | "comment" | "repost";
export const KINDS: EngagementKind[] = ["like", "comment", "repost"];

export type EngagementRecord = {
  id: string;
  network: string;
  kind: EngagementKind;
  // Stable per person on one network ("twitter:<user id>", "linkedin:/in/jane-doe").
  engagerKey: string;
  engagerName: string;
  engagerHandle: string | null;
  engagerUrl: string | null;
  engagerHeadline: string | null;
  commentText: string | null;
  // When the network says it happened, else when goodfolk first saw it (X doesn't date likes or
  // reposts, and LinkedIn providers often don't date reactions). timeKnown says which.
  at: Date;
  timeKnown: boolean;
  teammateId: string;
  teammateName: string;
  shareId: string;
  postTitle: string;
  postUrl: string | null;
};

// When an engagement counts for the report.
export const engagementTime = (e: { engagedAt: Date | null; firstSeenAt: Date }) => ({
  at: e.engagedAt ?? e.firstSeenAt,
  timeKnown: e.engagedAt !== null,
});

export const inRange = (at: Date, start: Date, end: Date) => at >= start && at < end;

type Found = { kind: EngagementKind; engagerKey: string; commentText: string | null; engagedAt: Date | null };

// One engagement per person and kind on a post, as stored: someone who reposted and also quoted,
// or replied twice, counts once. It keeps the earliest date and the latest text.
export function dedupeFound<T extends Found>(found: T[]): T[] {
  const byKey = new Map<string, { row: T; textAt: number }>();
  // Undated text counts as older than dated text.
  const time = (d: Date | null) => d?.getTime() ?? -Infinity;
  for (const f of found) {
    const key = `${f.kind}\u0000${f.engagerKey}`;
    const seen = byKey.get(key);
    if (!seen) {
      byKey.set(key, { row: { ...f }, textAt: f.commentText ? time(f.engagedAt) : -Infinity });
      continue;
    }
    if (f.commentText && (!seen.row.commentText || time(f.engagedAt) > seen.textAt)) {
      seen.row.commentText = f.commentText;
      seen.textAt = time(f.engagedAt);
    }
    if (f.engagedAt && (!seen.row.engagedAt || f.engagedAt < seen.row.engagedAt)) seen.row.engagedAt = f.engagedAt;
  }
  return [...byKey.values()].map((s) => s.row);
}

export type TeammateGroup = { teammateId: string; teammateName: string; engagers: number; records: EngagementRecord[] };

// Each teammate's engagements, newest first; teammates with the most engagements come first.
export function groupByTeammate(records: EngagementRecord[]): TeammateGroup[] {
  const groups = new Map<string, TeammateGroup>();
  for (const r of records) {
    const group = groups.get(r.teammateId) ?? { teammateId: r.teammateId, teammateName: r.teammateName, engagers: 0, records: [] };
    group.records.push(r);
    groups.set(r.teammateId, group);
  }
  for (const g of groups.values()) {
    g.records.sort((a, b) => b.at.getTime() - a.at.getTime());
    g.engagers = new Set(g.records.map((r) => r.engagerKey)).size;
  }
  return [...groups.values()].sort((a, b) => b.records.length - a.records.length || a.teammateName.localeCompare(b.teammateName));
}

export type EngagerRollup = {
  engagerKey: string;
  network: string;
  name: string;
  handle: string | null;
  url: string | null;
  headline: string | null;
  count: number;
  kinds: Record<EngagementKind, number>;
  teammates: { id: string; name: string; count: number }[];
  posts: number;
  firstSeen: Date;
  lastSeen: Date;
};

// One row per engager across the whole team: how often they engaged, how, with whom, and when.
// Warmest first: most engagements, then most teammates, then most recent.
export function rollupEngagers(records: EngagementRecord[]): EngagerRollup[] {
  const rows = new Map<string, EngagerRollup & { shareIds: Set<string> }>();
  // The time of each engager's newest record, whose name and headline are the freshest.
  const latest = new Map<string, number>();
  for (const r of records) {
    let row = rows.get(r.engagerKey);
    if (!row) {
      row = {
        engagerKey: r.engagerKey,
        network: r.network,
        name: r.engagerName,
        handle: r.engagerHandle,
        url: r.engagerUrl,
        headline: r.engagerHeadline,
        count: 0,
        kinds: { like: 0, comment: 0, repost: 0 },
        teammates: [],
        posts: 0,
        firstSeen: r.at,
        lastSeen: r.at,
        shareIds: new Set(),
      };
      rows.set(r.engagerKey, row);
    }
    row.count++;
    row.kinds[r.kind]++;
    row.shareIds.add(r.shareId);
    if (r.at < row.firstSeen) row.firstSeen = r.at;
    if (r.at > row.lastSeen) row.lastSeen = r.at;
    if (r.at.getTime() >= (latest.get(r.engagerKey) ?? -Infinity)) {
      latest.set(r.engagerKey, r.at.getTime());
      row.name = r.engagerName;
      row.handle = r.engagerHandle ?? row.handle;
      row.url = r.engagerUrl ?? row.url;
      row.headline = r.engagerHeadline ?? row.headline;
    }
    const teammate = row.teammates.find((t) => t.id === r.teammateId);
    if (teammate) teammate.count++;
    else row.teammates.push({ id: r.teammateId, name: r.teammateName, count: 1 });
  }
  return [...rows.values()]
    .map(({ shareIds, ...row }) => ({
      ...row,
      posts: shareIds.size,
      teammates: row.teammates.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.teammates.length - a.teammates.length ||
        b.lastSeen.getTime() - a.lastSeen.getTime() ||
        a.name.localeCompare(b.name),
    );
}

const kindLabel: Record<EngagementKind, string> = { like: "Liked", comment: "Commented", repost: "Reposted" };
export const describeKind = (kind: EngagementKind, network: string) =>
  kind === "comment" && network === "twitter" ? "Replied" : kind === "like" && network === "linkedin" ? "Reacted" : kindLabel[kind];

export const networkName = (network: string) => (network === "twitter" ? "X" : network === "linkedin" ? "LinkedIn" : network);

// Names and comments come from strangers on the internet, so a cell that a spreadsheet would run
// as a formula (=, +, -, @, tab, return) gets a leading apostrophe.
function cell(value: string | number | null): string {
  let text = value === null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const toCsv = (rows: (string | number | null)[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

const stamp = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

// Admins: the company rollup, one row per engager.
export function rollupCsv(rows: EngagerRollup[]): string {
  return toCsv([
    ["Name", "Network", "Handle", "Profile", "Headline", "Engagements", "Likes", "Comments", "Reposts", "Posts", "Teammates engaged with", "First seen", "Last seen"],
    ...rows.map((r) => [
      r.name,
      networkName(r.network),
      r.handle,
      r.url,
      r.headline,
      r.count,
      r.kinds.like,
      r.kinds.comment,
      r.kinds.repost,
      r.posts,
      r.teammates.map((t) => (t.count > 1 ? `${t.name} (${t.count})` : t.name)).join("; "),
      stamp(r.firstSeen),
      stamp(r.lastSeen),
    ]),
  ]);
}

// Members: every engagement on their own posts.
export function engagementsCsv(records: EngagementRecord[]): string {
  return toCsv([
    ["Name", "Network", "Handle", "Profile", "Headline", "Action", "Comment", "Post", "Post URL", "When", "When means"],
    ...records.map((r) => [
      r.engagerName,
      networkName(r.network),
      r.engagerHandle,
      r.engagerUrl,
      r.engagerHeadline,
      describeKind(r.kind, r.network),
      r.commentText,
      r.postTitle,
      r.postUrl,
      stamp(r.at),
      r.timeKnown ? "when it happened" : "when goodfolk first saw it",
    ]),
  ]);
}
