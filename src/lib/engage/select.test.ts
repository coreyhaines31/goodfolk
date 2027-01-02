import assert from "node:assert/strict";
import { test } from "node:test";
import { DAILY_LIMIT, engageDay, interestsFrom, selectDaily, type Candidate, type SelectOptions } from "./select.ts";

const now = new Date("2027-01-02T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

let n = 0;
const post = (over: Partial<Candidate> = {}): Candidate => {
  n++;
  return {
    key: `linkedin:p${n}`,
    network: "linkedin",
    authorKey: `author${n}`,
    authorName: `Author ${n}`,
    text: "A post about something.",
    topic: null,
    postedAt: hoursAgo(10),
    reason: "niche",
    breakout: null,
    ...over,
  };
};

const options = (over: Partial<SelectOptions> = {}): SelectOptions => ({
  now,
  day: engageDay(now),
  userId: "u1",
  interests: [],
  acted: new Set(),
  blocked: new Set(),
  hiddenAuthors: new Set(),
  shownBefore: new Set(),
  teammatePicks: new Map(),
  avoidTopics: [],
  ...over,
});

const keys = (picks: { key: string }[]) => picks.map((p) => p.key);

test("the list day rolls over at 10:00 UTC", () => {
  assert.equal(engageDay(new Date("2027-01-02T09:59:59Z")), "2027-01-01");
  assert.equal(engageDay(new Date("2027-01-02T10:00:00Z")), "2027-01-02");
  // 11pm Pacific on Jan 2 is 07:00 UTC Jan 3: still Jan 2's list.
  assert.equal(engageDay(new Date("2027-01-03T07:00:00Z")), "2027-01-02");
});

test("leaves out posts older than a week, posts already acted on, and topics to avoid", () => {
  const fresh = post({ postedAt: hoursAgo(7 * 24 - 1) });
  const old = post({ postedAt: hoursAgo(7 * 24 + 1) });
  const done = post();
  const avoided = post({ text: "Our thoughts on the Layoffs this quarter" });
  const picks = selectDaily([fresh, old, done, avoided], options({ acted: new Set([done.key]), avoidTopics: ["layoffs"] }));
  assert.deepEqual(keys(picks), [fresh.key]);
});

test("Discover's hidden and dismissed posts and hidden authors stay out, even when a target posted them", () => {
  const hiddenPost = post({ key: "twitter:7", reason: "target" });
  const hiddenPostInDiscover = { ...hiddenPost, reason: "niche" as const, breakout: 5 };
  const byHiddenAuthor = post({ reason: "prospect", authorKey: "linkedin:/in/hidden" });
  const ok = post({ reason: "target" });
  const picks = selectDaily([hiddenPost, hiddenPostInDiscover, byHiddenAuthor, ok], options({ blocked: new Set(["twitter:7"]), hiddenAuthors: new Set(["linkedin:/in/hidden"]) }));
  assert.deepEqual(keys(picks), [ok.key]);
});

test("a prospect's post beats a fresher niche breakout", () => {
  const niche = post({ postedAt: hoursAgo(2), breakout: 4 });
  const prospect = post({ postedAt: hoursAgo(30), reason: "prospect" });
  const picks = selectDaily([niche, prospect], options());
  assert.deepEqual(keys(picks), [prospect.key, niche.key]);
  assert.deepEqual(picks[0].why, ["Prospect"]);
  assert.deepEqual(picks[1].why, ["4.0x their usual"]);
});

test("posts that fit the person's pillars rank first and say which pillar", () => {
  const interests = interestsFrom([{ name: "Customer conversations", description: "What buyers ask and worry about" }], ["pricing psychology"]);
  const plain = post({ text: "Shipped a new office plant policy today.", postedAt: hoursAgo(5) });
  const fits = post({ text: "Three questions buyers asked me about pricing this week.", postedAt: hoursAgo(12) });
  const picks = selectDaily([plain, fits], options({ interests }));
  assert.deepEqual(keys(picks), [fits.key, plain.key]);
  // The pillar shares two words with the post ("buyers", "asked"), the interest one ("pricing"): the pillar is named.
  assert.deepEqual(picks[0].why, ["Fits Customer conversations"]);
  assert.deepEqual(picks[1].why, []);
});

test("caps the list and takes at most two posts per author", () => {
  const same = Array.from({ length: 5 }, (_, i) => post({ authorKey: "prolific", postedAt: hoursAgo(1 + i) }));
  const others = Array.from({ length: 12 }, (_, i) => post({ postedAt: hoursAgo(20 + i) }));
  const picks = selectDaily([...same, ...others], options());
  assert.equal(picks.length, DAILY_LIMIT);
  assert.equal(picks.filter((p) => p.authorKey === "prolific").length, 2);
  assert.equal(selectDaily(others, options({ limit: 5 })).length, 5);
});

test("spreads the team out: a post teammates already have loses to the next best one", () => {
  const best = post({ postedAt: hoursAgo(1), breakout: 3 });
  const next = post({ postedAt: hoursAgo(8) });
  assert.deepEqual(keys(selectDaily([best, next], options({ limit: 1 }))), [best.key]);
  assert.deepEqual(keys(selectDaily([best, next], options({ limit: 1, teammatePicks: new Map([[best.key, 2]]) }))), [next.key]);
});

test("posts shown on an earlier day come after fresh ones, but still fill the list", () => {
  const seenStrong = post({ postedAt: hoursAgo(1), reason: "prospect" });
  const freshWeak = post({ postedAt: hoursAgo(100) });
  const picks = selectDaily([seenStrong, freshWeak], options({ shownBefore: new Set([seenStrong.key]) }));
  assert.deepEqual(keys(picks), [freshWeak.key, seenStrong.key]);
});

test("the same post from Discover and a target keeps the stronger reason and Discover's multiple", () => {
  const fromDiscover = post({ key: "twitter:42", reason: "niche", breakout: 6 });
  const fromTarget = { ...fromDiscover, reason: "target" as const, breakout: null };
  const picks = selectDaily([fromDiscover, fromTarget], options());
  assert.equal(picks.length, 1);
  assert.equal(picks[0].reason, "target");
  assert.equal(picks[0].breakout, 6);
});

test("ties break differently per person but the same way every time", () => {
  const ties = Array.from({ length: 10 }, () => post({ postedAt: hoursAgo(10) }));
  const a = keys(selectDaily(ties, options({ userId: "ana" })));
  assert.deepEqual(keys(selectDaily(ties, options({ userId: "ana" }))), a);
  assert.notDeepEqual(keys(selectDaily(ties, options({ userId: "ben" }))), a);
});

test("words every post uses, like 'post', don't count as fitting a pillar", () => {
  const interests = interestsFrom([{ name: "Employee advocacy", description: "Why teammates posting beats the brand account." }], []);
  const picks = selectDaily([post({ text: "Shipped a tiny feature. No launch, no blog post." })], options({ interests }));
  assert.deepEqual(picks[0].why, []);
});
