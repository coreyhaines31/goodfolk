import assert from "node:assert/strict";
import { test } from "node:test";
import { RECENT_POSTS, formatMultiple, median, rankBreakouts, scoreBreakout, scoreOwnPosts, scoreWithHistory, topPercents } from "./score.ts";

const posts = (...engagements: number[]) => engagements.map((e, i) => ({ id: `r${i}`, impressions: null, engagements: e }));

test("median handles odd and even counts without mutating input", () => {
  const values = [9, 1, 5];
  assert.equal(median(values), 5);
  assert.deepEqual(values, [9, 1, 5]);
  assert.equal(median([10, 2, 4, 8]), 6);
  assert.equal(median([]), null);
});

test("breakout divides by the author's median and leaves the post itself out", () => {
  // Recent: 10, 20, 30, and the breakout post (600). Median of the others is 20, so 30x.
  const recent = [...posts(10, 20, 30), { id: "hit", impressions: null, engagements: 600 }];
  const score = scoreBreakout({ id: "hit", impressions: null, engagements: 600 }, recent);
  assert.deepEqual(score, { metric: "engagements", authorMedian: 20, breakout: 30 });
});

test("breakout uses impressions only when the post and enough history have them", () => {
  const recent = [
    { impressions: 1000, engagements: 10 },
    { impressions: 3000, engagements: 30 },
    { impressions: 2000, engagements: 20 },
  ];
  assert.equal(scoreBreakout({ impressions: 50_000, engagements: 40 }, recent)?.metric, "impressions");
  assert.equal(scoreBreakout({ impressions: 50_000, engagements: 40 }, recent)?.breakout, 25);
  // No impressions on the post: fall back to engagements (median 20, so 2x).
  assert.deepEqual(scoreBreakout({ impressions: null, engagements: 40 }, recent), { metric: "engagements", authorMedian: 20, breakout: 2 });
  // Only two recent posts with impressions: not enough, so engagements.
  const thin = [{ impressions: 100, engagements: 5 }, { impressions: 200, engagements: 5 }, { impressions: null, engagements: 5 }];
  assert.equal(scoreBreakout({ impressions: 9000, engagements: 50 }, thin)?.metric, "engagements");
});

test("breakout needs enough history and never divides by zero", () => {
  assert.equal(scoreBreakout({ impressions: null, engagements: 50 }, posts(1, 2)), null);
  assert.equal(scoreBreakout({ impressions: null, engagements: 50 }, posts(0, 0, 0))?.breakout, 50);
});

test("top percent ranks within the feed and ties share the better rank", () => {
  const feed = Array.from({ length: 20 }, (_, i) => 20 - i); // 20, 19, ..., 1
  const tops = topPercents(feed);
  assert.equal(tops[0], 5);
  assert.equal(tops[19], 100);
  assert.deepEqual(topPercents([3, 8, 8, 1]), [75, 25, 25, 100]);
  assert.equal(topPercents(Array.from({ length: 300 }, (_, i) => i))[299], 1);
});

// A teammate's share. Day n is n days after Jan 1, so a higher day is more recent.
const share = (id: string, day: number, engagements: number | null, opts: { userId?: string; network?: string; impressions?: number } = {}) => ({
  id,
  userId: opts.userId ?? "ana",
  network: opts.network ?? "linkedin",
  createdAt: new Date(Date.UTC(2026, 0, 1 + day)),
  measured: engagements !== null,
  impressions: opts.impressions ?? null,
  engagements: engagements ?? 0,
});

test("own posts are scored against the person's other recent posts on the same network", () => {
  const scores = scoreOwnPosts([
    share("a", 1, 10),
    share("b", 2, 20),
    share("c", 3, 30),
    share("hit", 4, 100),
    // X posts carry impressions and don't count toward the LinkedIn median.
    share("x1", 1, 1, { network: "twitter", impressions: 100 }),
    share("x2", 2, 1, { network: "twitter", impressions: 200 }),
    share("x3", 3, 1, { network: "twitter", impressions: 300 }),
    share("xhit", 4, 1, { network: "twitter", impressions: 1000 }),
  ]);
  // LinkedIn median of a, b, c (leaving "hit" out) is 20, so 5x on engagements. With "hit" left
  // in, the median would be 25 and the multiple 4x.
  assert.deepEqual(scores.get("hit"), { kind: "scored", isBreakout: true, metric: "engagements", authorMedian: 20, breakout: 5 });
  // The X post is scored on impressions against the other X posts: median 200, so 5x.
  assert.deepEqual(scores.get("xhit"), { kind: "scored", isBreakout: true, metric: "impressions", authorMedian: 200, breakout: 5 });
  // "b" (20) is below the median of a, c and hit (30), so under 1x.
  const b = scores.get("b");
  assert.equal(b?.kind === "scored" && b.isBreakout, false);
});

test("unmeasured posts are not measured, and too little history gives no multiple", () => {
  const scores = scoreOwnPosts([share("a", 1, 10), share("b", 2, 20), share("c", 3, 500), share("open-in", 4, null), share("bo", 1, 90, { userId: "bo" })]);
  assert.deepEqual(scores.get("open-in"), { kind: "not_measured" });
  // Ana has only two other measured posts, and unmeasured posts don't count toward her history.
  assert.deepEqual(scores.get("c"), { kind: "too_little_history" });
  // Someone else's posts never count toward Ana's normal.
  assert.deepEqual(scores.get("bo"), { kind: "too_little_history" });
});

test("a post's usual is the 20 measured posts nearest it in time", () => {
  // Twenty old posts at 100, then twenty recent ones at 10, then a post at 40.
  const old = Array.from({ length: 20 }, (_, i) => share(`old${i}`, i, 100));
  const recent = Array.from({ length: 20 }, (_, i) => share(`new${i}`, 100 + i, 10));
  const scores = scoreOwnPosts([...old, ...recent, share("late", 200, 40)]);
  // The latest post is scored against the 19 posts before it, all at 10: 4x.
  const late = scores.get("late");
  assert.equal(late?.kind === "scored" && late.breakout, 4);
  // An old post is scored against its own neighbors (100), not today's lower normal (10).
  const early = scores.get("old5");
  assert.equal(early?.kind === "scored" && early.breakout, 1);
});

test("a breakout is 2x or more, and the team ranks by number of breakouts", () => {
  // Ana's usual is 10. Posts at exactly 2x count; 1.9x doesn't.
  const posts = [
    share("a1", 1, 10),
    share("a2", 2, 10),
    share("a3", 3, 10),
    share("a-two", 4, 20),
    share("a-almost", 5, 19),
    share("a-big", 6, 300),
    // Bo is a big account with one huge post; Cy is small with two 2x posts and one 3x.
    share("b1", 1, 1000, { userId: "bo" }),
    share("b2", 2, 1000, { userId: "bo" }),
    share("b3", 3, 1000, { userId: "bo" }),
    share("b-huge", 4, 50_000, { userId: "bo" }),
    share("c1", 1, 2, { userId: "cy" }),
    share("c2", 2, 2, { userId: "cy" }),
    share("c3", 3, 2, { userId: "cy" }),
    share("c-a", 4, 4, { userId: "cy" }),
    share("c-b", 5, 4, { userId: "cy" }),
    share("c-c", 6, 6, { userId: "cy" }),
  ];
  const scores = scoreOwnPosts(posts);
  const almost = scores.get("a-almost");
  assert.equal(almost?.kind === "scored" && almost.isBreakout, false);
  const two = scores.get("a-two");
  assert.equal(two?.kind === "scored" && two.isBreakout, true);

  const people = [{ userId: "bo", name: "Bo" }, { userId: "ana", name: "Ana" }, { userId: "cy", name: "Cy" }, { userId: "dee", name: "Dee" }];
  const board = rankBreakouts(people, posts, scores);
  assert.deepEqual(
    board.map((r) => [r.name, r.breakouts, r.rank]),
    [["Cy", 3, 1], ["Ana", 2, 2], ["Bo", 1, 3], ["Dee", 0, 4]],
  );
  assert.equal(board.find((r) => r.name === "Dee")?.best, null);
  assert.equal(board.find((r) => r.name === "Bo")?.best, 50);
});

test("posts early in the view are scored against history from before it", () => {
  // Three older posts at 10 sit before the view; the view opens with a post at 30.
  const history = [share("h1", 1, 10), share("h2", 2, 10), share("h3", 3, 10)];
  const view = [share("first", 10, 30), share("second", 11, 10)];
  // Without history, "first" has only one other post.
  assert.deepEqual(scoreOwnPosts(view).get("first"), { kind: "too_little_history" });
  const scores = scoreWithHistory(view, history);
  assert.deepEqual(scores.get("first"), { kind: "scored", isBreakout: true, metric: "engagements", authorMedian: 10, breakout: 3 });
  // Only posts in the view get a score.
  assert.deepEqual([...scores.keys()], ["first", "second"]);
});

test("the latest 20 measured posts before the view give the same scores as all history", () => {
  // Fifty older posts that climb from 1 to 50, then a view of sparse posts at 40 and 80. An
  // unmeasured post and someone else's posts in history never count.
  const all = Array.from({ length: 50 }, (_, i) => share(`h${i}`, i, i + 1));
  const other = Array.from({ length: 5 }, (_, i) => share(`bo${i}`, 45 + i, 1000, { userId: "bo" }));
  const view = [share("v1", 60, 40), share("v2", 61, 80), share("v3", 62, null), share("bo-v", 60, 2000, { userId: "bo" })];
  const full = scoreWithHistory(view, [...all, ...other]);
  const trimmed = scoreWithHistory(view, [...all.slice(-RECENT_POSTS), ...other]);
  assert.deepEqual(trimmed, full);
  // v1 reaches 18 posts back (33 to 50) plus v2 (80): median 42. Half a window of history isn't enough.
  const v1 = full.get("v1");
  assert.equal(v1?.kind === "scored" && v1.authorMedian, 42);
  assert.notDeepEqual(scoreWithHistory(view, all.slice(-RECENT_POSTS / 2)), full);
});

test("history counts toward baselines but not toward the team leaderboard", () => {
  // Ana's history has a breakout; her view doesn't.
  const history = [share("h1", 1, 10), share("h2", 2, 10), share("h3", 3, 10), share("h-hit", 4, 100)];
  const view = [share("v1", 10, 10), share("v2", 11, 12)];
  const board = rankBreakouts([{ userId: "ana", name: "Ana" }], view, scoreWithHistory(view, history));
  assert.deepEqual(
    board.map((r) => [r.breakouts, r.scoredPosts]),
    [[0, 2]],
  );
});

test("multiples read like 25x and 2.4x", () => {
  assert.equal(formatMultiple(25.4), "25x");
  assert.equal(formatMultiple(2.47), "2.4x");
  assert.equal(formatMultiple(3), "3x");
});
