import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMultiple, median, scoreBreakout, topPercents } from "./score.ts";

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

test("multiples read like 25x and 2.4x", () => {
  assert.equal(formatMultiple(25.4), "25x");
  assert.equal(formatMultiple(2.47), "2.4x");
  assert.equal(formatMultiple(3), "3x");
});
