import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_LINKEDIN, STALE_MS, safePostUrl, targetsToRead, watchedMatcher } from "./targets.ts";

const now = Date.parse("2027-01-02T12:00:00Z");
const readAgo = (ms: number | null) => (ms === null ? null : new Date(now - ms));
const target = (id: string, network: string, ago: number | null) => ({ id, network, fetchedAt: readAgo(ago) });
const ids = (ts: { id: string }[]) => ts.map((t) => t.id);
const both = () => true;

test("reads only targets not read in the last 20 hours", () => {
  const targets = [target("x-fresh", "twitter", STALE_MS - 60_000), target("x-stale", "twitter", STALE_MS + 60_000), target("x-new", "twitter", null), target("li-fresh", "linkedin", 3_600_000)];
  const r = targetsToRead(targets, both, now);
  assert.deepEqual(ids(r.x), ["x-stale", "x-new"]);
  assert.deepEqual(ids(r.linkedin), []);
});

test("LinkedIn reads at most 10 a round, least recently read first, then nothing until they go stale", () => {
  // 15 targets: five never read, ten read 21 to 30 hours ago.
  const targets = [
    ...Array.from({ length: 10 }, (_, i) => target(`old${i}`, "linkedin", STALE_MS + (i + 1) * 3_600_000)),
    ...Array.from({ length: 5 }, (_, i) => target(`new${i}`, "linkedin", null)),
  ];
  const first = targetsToRead(targets, both, now).linkedin;
  assert.equal(first.length, MAX_LINKEDIN);
  assert.deepEqual(ids(first).slice(0, 5), ["new0", "new1", "new2", "new3", "new4"]);
  assert.deepEqual(ids(first).slice(5), ["old9", "old8", "old7", "old6", "old5"]);
  // Mark the first round read now: the second round is the other five, and a third has nothing.
  const afterFirst = targets.map((t) => (first.includes(t) ? { ...t, fetchedAt: new Date(now) } : t));
  const second = targetsToRead(afterFirst, both, now).linkedin;
  assert.deepEqual(ids(second).sort(), ["old0", "old1", "old2", "old3", "old4"]);
  const afterSecond = afterFirst.map((t) => (second.includes(t) ? { ...t, fetchedAt: new Date(now) } : t));
  assert.deepEqual(targetsToRead(afterSecond, both, now), { x: [], linkedin: [] });
});

test("targets on a network without a key are never due; force rereads fresh ones", () => {
  const targets = [target("x", "twitter", null), target("li", "linkedin", 60_000)];
  assert.deepEqual(targetsToRead(targets, (n) => n === "linkedin", now), { x: [], linkedin: [] });
  assert.deepEqual(ids(targetsToRead(targets, both, now, true).linkedin), ["li"]);
});

test("only https links on the post's own network are safe", () => {
  assert.equal(safePostUrl("https://x.com/a/status/1", "twitter"), "https://x.com/a/status/1");
  assert.equal(safePostUrl("https://www.linkedin.com/feed/update/urn:li:activity:1", "linkedin"), "https://www.linkedin.com/feed/update/urn:li:activity:1");
  for (const [url, network] of [
    ["http://x.com/a/status/1", "twitter"],
    ["https://x.com.evil.example/a", "twitter"],
    ["https://notx.com/a", "twitter"],
    ["https://evil.example/?u=https://x.com", "twitter"],
    ["https://user:pw@x.com/a", "twitter"],
    ["javascript:alert(1)//x.com", "twitter"],
    ["https://www.linkedin.com/in/a", "twitter"],
    ["https://x.com/a", "facebook"],
    ["not a url", "linkedin"],
  ]) {
    assert.equal(safePostUrl(url, network), null, url);
  }
});

test("watched accounts match LinkedIn links without www and X handles in any case", () => {
  const watched = watchedMatcher({ x: ["SamWhitlock"], linkedin: ["https://www.linkedin.com/in/maya-okafor"] });
  assert.equal(watched("linkedin", null, "https://linkedin.com/in/Maya-Okafor/"), true);
  assert.equal(watched("linkedin", null, "https://uk.linkedin.com/in/maya-okafor"), true);
  assert.equal(watched("linkedin", null, "https://www.linkedin.com/in/someone-else"), false);
  assert.equal(watched("twitter", "@samwhitlock", null), true);
  assert.equal(watched("twitter", "@sam", null), false);
});
