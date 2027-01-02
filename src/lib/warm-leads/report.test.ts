import assert from "node:assert/strict";
import { test } from "node:test";
import { linkedinProfile, readEngagerRow } from "./linkedin-rows.ts";
import { pickShares } from "./queue.ts";
import { isDirectReply } from "./x-rows.ts";
import { dedupeFound, engagementTime, engagementsCsv, groupByTeammate, inRange, rollupCsv, rollupEngagers, type EngagementRecord } from "./report.ts";
import { lastFullWeek, parseWeek, weekEnd, weekLabel, weekStart } from "./week.ts";

const at = (iso: string) => new Date(iso);
let n = 0;
const rec = (over: Partial<EngagementRecord>): EngagementRecord => ({
  id: `e${n++}`,
  network: "twitter",
  kind: "like",
  engagerKey: "twitter:1",
  engagerName: "Ada",
  engagerHandle: "@ada",
  engagerUrl: "https://x.com/ada",
  engagerHeadline: null,
  commentText: null,
  at: at("2026-12-22T10:00:00Z"),
  timeKnown: true,
  teammateId: "u1",
  teammateName: "Sam",
  shareId: "s1",
  postTitle: "Launch",
  postUrl: "https://x.com/sam/status/1",
  ...over,
});

test("weeks start on Monday 00:00 UTC, including from a Sunday night", () => {
  // Sunday Jan 3, 2027, 23:59 UTC still belongs to the week of Monday Dec 28.
  assert.equal(weekStart(at("2027-01-03T23:59:59Z")).toISOString(), "2026-12-28T00:00:00.000Z");
  // Monday 00:00 starts a new week.
  assert.equal(weekStart(at("2027-01-04T00:00:00Z")).toISOString(), "2027-01-04T00:00:00.000Z");
  assert.equal(weekEnd(at("2026-12-28T00:00:00Z")).toISOString(), "2027-01-04T00:00:00.000Z");
  // On Saturday Jan 2, 2027, the last full week is Dec 21 to 27.
  assert.equal(lastFullWeek(at("2027-01-02T09:00:00Z")).toISOString(), "2026-12-21T00:00:00.000Z");
});

test("week params snap to Monday and can't point past the current week", () => {
  const now = at("2027-01-02T09:00:00Z");
  assert.equal(parseWeek("2026-12-24", now)?.toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(parseWeek("2026-12-28", now)?.toISOString(), "2026-12-28T00:00:00.000Z");
  assert.equal(parseWeek("2027-01-04", now), null);
  assert.equal(parseWeek("2026-13-45", now), null);
  assert.equal(parseWeek("yesterday", now), null);
  assert.equal(parseWeek(undefined, now), null);
});

test("week labels handle a week that crosses into a new year", () => {
  assert.equal(weekLabel(at("2026-12-21T00:00:00Z")), "Dec 21 – 27, 2026");
  assert.equal(weekLabel(at("2026-12-28T00:00:00Z")), "Dec 28, 2026 – Jan 3, 2027");
  assert.equal(weekLabel(at("2026-11-30T00:00:00Z")), "Nov 30 – Dec 6, 2026");
});

test("an engagement counts when it happened, else when goodfolk first saw it", () => {
  const seen = at("2026-12-28T08:00:00Z");
  assert.deepEqual(engagementTime({ engagedAt: at("2026-12-27T23:00:00Z"), firstSeenAt: seen }), { at: at("2026-12-27T23:00:00Z"), timeKnown: true });
  assert.deepEqual(engagementTime({ engagedAt: null, firstSeenAt: seen }), { at: seen, timeKnown: false });
  const start = at("2026-12-21T00:00:00Z");
  assert.equal(inRange(at("2026-12-27T23:59:59Z"), start, weekEnd(start)), true);
  assert.equal(inRange(at("2026-12-28T00:00:00Z"), start, weekEnd(start)), false);
  assert.equal(inRange(start, start, weekEnd(start)), true);
});

test("a person counts once per kind on a post, keeping the earliest date and the latest text", () => {
  const f = (kind: "like" | "comment" | "repost", engagerKey: string, commentText: string | null, engagedAt: string | null) => ({
    kind,
    engagerKey,
    commentText,
    engagedAt: engagedAt ? at(engagedAt) : null,
  });
  const out = dedupeFound([
    // Replies out of order: the latest text is "third", the earliest date is the 21st.
    f("comment", "a", "first", "2026-12-21T00:00:00Z"),
    f("comment", "a", "third", "2026-12-23T00:00:00Z"),
    f("comment", "a", "second", "2026-12-22T00:00:00Z"),
    // An undated repost and a dated quote by the same person: one repost, with the quote's text and date.
    f("repost", "a", null, null),
    f("repost", "a", "quoting this", "2026-12-24T00:00:00Z"),
    // Same person, different kind: kept separately.
    f("like", "a", null, null),
    f("like", "b", null, null),
  ]);
  assert.deepEqual(
    out.map((o) => [o.kind, o.engagerKey, o.commentText, o.engagedAt?.toISOString().slice(0, 10) ?? null]),
    [
      ["comment", "a", "third", "2026-12-21"],
      ["repost", "a", "quoting this", "2026-12-24"],
      ["like", "a", null, null],
      ["like", "b", null, null],
    ],
  );
});

test("grouping puts each teammate's engagements together, newest first, busiest teammate first", () => {
  const groups = groupByTeammate([
    rec({ teammateId: "u1", teammateName: "Sam", at: at("2026-12-21T09:00:00Z") }),
    rec({ teammateId: "u2", teammateName: "Kim", engagerKey: "twitter:2", at: at("2026-12-22T09:00:00Z") }),
    rec({ teammateId: "u1", teammateName: "Sam", kind: "comment", at: at("2026-12-23T09:00:00Z") }),
    rec({ teammateId: "u1", teammateName: "Sam", engagerKey: "twitter:3", at: at("2026-12-22T09:00:00Z") }),
  ]);
  assert.deepEqual(
    groups.map((g) => [g.teammateName, g.records.length, g.engagers]),
    [
      ["Sam", 3, 2],
      ["Kim", 1, 1],
    ],
  );
  assert.deepEqual(
    groups[0].records.map((r) => r.at.toISOString().slice(0, 10)),
    ["2026-12-23", "2026-12-22", "2026-12-21"],
  );
});

test("the rollup gives one row per engager with counts, types, teammates, posts, and first and last seen", () => {
  const rows = rollupEngagers([
    // Ada: liked Sam's post, replied to it, and reposted Kim's. Three engagements, two teammates, two posts.
    rec({ at: at("2026-12-22T10:00:00Z") }),
    rec({ kind: "comment", commentText: "Nice", at: at("2026-12-21T08:00:00Z") }),
    rec({ kind: "repost", teammateId: "u2", teammateName: "Kim", shareId: "s2", at: at("2026-12-26T18:00:00Z"), engagerName: "Ada L." }),
    // Bo: two engagements, one teammate.
    rec({ engagerKey: "twitter:2", engagerName: "Bo", at: at("2026-12-23T10:00:00Z") }),
    rec({ engagerKey: "twitter:2", engagerName: "Bo", kind: "repost", at: at("2026-12-24T10:00:00Z") }),
    // The same person on LinkedIn is a separate lead: networks don't share IDs.
    rec({ network: "linkedin", engagerKey: "linkedin:/in/ada", engagerName: "Ada", at: at("2026-12-23T10:00:00Z") }),
  ]);
  assert.deepEqual(
    rows.map((r) => [r.engagerKey, r.count]),
    [
      ["twitter:1", 3],
      ["twitter:2", 2],
      ["linkedin:/in/ada", 1],
    ],
  );
  const ada = rows[0];
  assert.deepEqual(ada.kinds, { like: 1, comment: 1, repost: 1 });
  assert.deepEqual(ada.teammates, [
    { id: "u1", name: "Sam", count: 2 },
    { id: "u2", name: "Kim", count: 1 },
  ]);
  assert.equal(ada.posts, 2);
  assert.equal(ada.firstSeen.toISOString(), "2026-12-21T08:00:00.000Z");
  assert.equal(ada.lastSeen.toISOString(), "2026-12-26T18:00:00.000Z");
  // The newest record's name wins.
  assert.equal(ada.name, "Ada L.");
});

test("rollup ties break on more teammates, then the most recent engagement", () => {
  const rows = rollupEngagers([
    rec({ engagerKey: "a", engagerName: "A", teammateId: "u1", at: at("2026-12-26T00:00:00Z") }),
    rec({ engagerKey: "b", engagerName: "B", teammateId: "u1", at: at("2026-12-21T00:00:00Z") }),
    rec({ engagerKey: "b", engagerName: "B", teammateId: "u2", at: at("2026-12-22T00:00:00Z") }),
    rec({ engagerKey: "c", engagerName: "C", teammateId: "u1", at: at("2026-12-21T00:00:00Z") }),
    rec({ engagerKey: "c", engagerName: "C", teammateId: "u1", at: at("2026-12-25T00:00:00Z") }),
    rec({ engagerKey: "d", engagerName: "D", teammateId: "u1", at: at("2026-12-24T00:00:00Z") }),
    rec({ engagerKey: "d", engagerName: "D", teammateId: "u1", at: at("2026-12-23T00:00:00Z") }),
  ]);
  assert.deepEqual(
    rows.map((r) => r.name),
    ["B", "C", "D", "A"],
  );
});

test("CSV quotes commas, quotes and newlines, and defuses spreadsheet formulas", () => {
  const rows = rollupEngagers([rec({ engagerName: '=HYPERLINK("http://evil")', engagerHeadline: 'CEO, "Acme"\nWe hire', teammateName: "Sam" })]);
  const csv = rollupCsv(rows);
  const [header, line] = csv.split("\r\n");
  assert.equal(header.split(",")[0], "Name");
  // X handles start with @, which older spreadsheets also treat as a formula.
  assert.ok(line.startsWith(`"'=HYPERLINK(""http://evil"")",X,'@ada,https://x.com/ada,`), line);
  assert.ok(csv.includes('"CEO, ""Acme""\nWe hire"'));
  assert.ok(csv.endsWith("\r\n"));

  const mine = engagementsCsv([rec({ kind: "comment", commentText: "-1 for this", timeKnown: false, at: at("2026-12-22T10:05:00Z") })]);
  const cols = mine.split("\r\n")[1].split(",");
  assert.deepEqual(cols.slice(5), ["Replied", "'-1 for this", "Launch", "https://x.com/sam/status/1", "2026-12-22 10:05 UTC", "when goodfolk first saw it"]);
});

test("LinkedIn engager rows are read from any provider's shape", () => {
  // A comment row with the commenter nested and the comment's own URL at the top.
  const comment = readEngagerRow({
    url: "https://www.linkedin.com/feed/update/urn:li:activity:7477791740645564416?commentUrn=x",
    text: "Congrats on the launch!",
    created_at: "2026-12-22T15:30:00Z",
    author: { name: "Jane Doe", headline: "VP Sales at Acme", profile_url: "https://www.linkedin.com/in/Jane-Doe-1a2b3c/?trk=x", text: "ignored" },
  });
  assert.deepEqual(comment, {
    key: "/in/jane-doe-1a2b3c",
    name: "Jane Doe",
    url: "https://www.linkedin.com/in/Jane-Doe-1a2b3c",
    headline: "VP Sales at Acme",
    text: "Congrats on the launch!",
    at: new Date("2026-12-22T15:30:00Z"),
  });

  // A flat reaction row with first and last names and no date.
  const reaction = readEngagerRow({ reaction_type: "LIKE", first_name: "Li", last_name: "Wei", occupation: "Founder", linkedin_url: "linkedin.com/in/liwei" });
  assert.equal(reaction?.key, "/in/liwei");
  assert.equal(reaction?.name, "Li Wei");
  assert.equal(reaction?.url, "https://www.linkedin.com/in/liwei");
  assert.equal(reaction?.at, null);

  // Epoch seconds, and a company profile.
  assert.equal(readEngagerRow({ actor: { name: "Acme", url: "https://www.linkedin.com/company/acme" }, timestamp: 1_766_400_000 })?.at?.toISOString(), "2025-12-22T10:40:00.000Z");

  // No way to tell who it is: dropped rather than guessed.
  assert.equal(readEngagerRow({ name: "Someone" }), null);
  assert.equal(readEngagerRow({ url: "https://www.linkedin.com/in/x" }), null);
});

test("LinkedIn profiles need a real linkedin.com host and get a clean www link", () => {
  assert.deepEqual(linkedinProfile("https://uk.linkedin.com/in/Jane-Doe/?trk=feed"), { key: "/in/jane-doe", url: "https://www.linkedin.com/in/Jane-Doe" });
  assert.deepEqual(linkedinProfile("linkedin.com/company/acme/about"), { key: "/company/acme", url: "https://www.linkedin.com/company/acme" });
  // A different site that only mentions linkedin.com doesn't count.
  assert.equal(linkedinProfile("https://evil.example/?next=https://www.linkedin.com/in/jane"), null);
  assert.equal(linkedinProfile("https://linkedin.com.evil.example/in/jane"), null);
  assert.equal(linkedinProfile("https://notlinkedin.com/in/jane"), null);
  assert.equal(linkedinProfile("javascript://www.linkedin.com/in/jane"), null);
  assert.equal(linkedinProfile("https://www.linkedin.com/posts/jane_activity-123"), null);
  // A malformed % sequence keeps the raw slug instead of throwing.
  assert.deepEqual(linkedinProfile("https://www.linkedin.com/in/ren%E9e"), { key: "/in/ren%e9e", url: "https://www.linkedin.com/in/ren%E9e" });
  assert.equal(linkedinProfile("https://www.linkedin.com/in/ren%C3%A9e")?.key, "/in/renée");
});

test("a malformed profile URL in one row doesn't drop the other rows", () => {
  const rows = [
    { author: { name: "Bad Percent", url: "https://www.linkedin.com/in/50%off" } },
    { author: { name: "Fine", url: "https://www.linkedin.com/in/fine" } },
    // A link to another site that mentions LinkedIn isn't a profile, so this person has no key.
    { author: { name: "Spoof", url: "https://evil.example/linkedin.com/in/ceo" } },
  ].map(readEngagerRow);
  assert.deepEqual(
    rows.map((r) => r?.key ?? null),
    ["/in/50%off", "/in/fine", null],
  );
});

test("only direct replies to the post count as comments", () => {
  assert.equal(isDirectReply({ referenced_tweets: [{ type: "replied_to", id: "100" }] }, "100"), true);
  // A reply to someone else's reply in the same thread.
  assert.equal(isDirectReply({ referenced_tweets: [{ type: "replied_to", id: "555" }] }, "100"), false);
  // Quoting the post isn't replying to it.
  assert.equal(isDirectReply({ referenced_tweets: [{ type: "quoted", id: "100" }] }, "100"), false);
  assert.equal(isDirectReply({}, "100"), false);
});

test("the job reads never-read posts first, then the longest unread, taking turns across workspaces", () => {
  const c = (id: string, organizationId: string, created: string, synced: string | null) => ({
    id,
    organizationId,
    createdAt: at(created),
    syncedAt: synced ? at(synced) : null,
  });
  const candidates = [
    // Workspace A is busy: five posts, two never read.
    c("a-new1", "A", "2027-01-01T00:00:00Z", null),
    c("a-new2", "A", "2026-12-31T00:00:00Z", null),
    c("a-read-recent", "A", "2026-12-30T00:00:00Z", "2027-01-01T12:00:00Z"),
    c("a-read-old", "A", "2026-12-20T00:00:00Z", "2026-12-28T00:00:00Z"),
    c("a-read-mid", "A", "2026-12-25T00:00:00Z", "2026-12-30T00:00:00Z"),
    // Workspace B has one old post, last read long ago.
    c("b-old", "B", "2026-12-19T00:00:00Z", "2026-12-27T00:00:00Z"),
  ];
  // All six: A's never-read posts lead, then B gets its turn before A's read posts.
  assert.deepEqual(
    pickShares(candidates, 10).map((x) => x.id),
    ["a-new1", "b-old", "a-new2", "a-read-old", "a-read-mid", "a-read-recent"],
  );
  // A tight budget still reaches the old post in the quiet workspace.
  assert.deepEqual(
    pickShares(candidates, 2).map((x) => x.id),
    ["a-new1", "b-old"],
  );
  assert.deepEqual(pickShares([], 5), []);
});
