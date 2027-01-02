import assert from "node:assert/strict";
import { test } from "node:test";
import { boostRecipients, commentDraft, draftCount, emailDecision, firstHourLeft, MAX_EMAILS_PER_DAY, quoteFrom } from "./rules.ts";
import { readUnsubscribeToken, unsubscribeToken } from "./token.ts";

test("recipients leave out the author, people who turned nudges off, and anyone already nudged", () => {
  const got = boostRecipients({
    authorId: "ana",
    memberIds: ["ana", "ben", "cam", "dee", "ben", "eve"],
    nudgesOff: new Set(["cam"]),
    alreadyNudged: new Set(["dee"]),
  });
  assert.deepEqual(got, ["ben", "eve"]);
});

test("a team of one nudges nobody", () => {
  assert.deepEqual(boostRecipients({ authorId: "ana", memberIds: ["ana"], nudgesOff: new Set(), alreadyNudged: new Set() }), []);
});

const posted = new Date("2027-01-02T10:00:00Z");
const base = {
  now: new Date("2027-01-02T10:05:00Z"),
  createdAt: posted,
  boostOn: true,
  onTeam: true,
  status: "new",
  emailsOn: true,
  nudgesOn: true,
  sentLastDay: 0,
  sentSameAuthorRecently: false,
};

test("an email goes out inside the first hour when nothing stops it", () => {
  assert.equal(emailDecision(base), "send");
});

test("the daily cap stops the email at the limit, not before", () => {
  assert.equal(emailDecision({ ...base, sentLastDay: MAX_EMAILS_PER_DAY - 1 }), "send");
  assert.equal(emailDecision({ ...base, sentLastDay: MAX_EMAILS_PER_DAY }), "capped");
});

test("a second post from the same colleague within the hour sends no second email", () => {
  assert.equal(emailDecision({ ...base, sentSameAuthorRecently: true }), "capped");
});

test("opting out of emails, or of all nudges, stops the email", () => {
  assert.equal(emailDecision({ ...base, emailsOn: false }), "opted_out");
  assert.equal(emailDecision({ ...base, nudgesOn: false }), "opted_out");
});

test("no email after the first hour", () => {
  assert.equal(emailDecision({ ...base, now: new Date("2027-01-02T11:00:00Z") }), "send");
  assert.equal(emailDecision({ ...base, now: new Date("2027-01-02T11:00:01Z") }), "too_late");
});

test("boost turned off, a teammate who left, or a nudge already handled sends nothing", () => {
  assert.equal(emailDecision({ ...base, boostOn: false }), "off");
  assert.equal(emailDecision({ ...base, onTeam: false }), "left");
  assert.equal(emailDecision({ ...base, status: "done" }), "handled");
  assert.equal(emailDecision({ ...base, status: "dismissed" }), "handled");
  // An opted-out person is recorded as opted out even when the cap is also hit.
  assert.equal(emailDecision({ ...base, emailsOn: false, sentLastDay: 9 }), "opted_out");
});

test("first hour countdown", () => {
  assert.equal(firstHourLeft(posted, new Date("2027-01-02T10:00:00Z")), 60);
  assert.equal(firstHourLeft(posted, new Date("2027-01-02T10:59:30Z")), 1);
  assert.equal(firstHourLeft(posted, new Date("2027-01-02T11:30:00Z")), 0);
});

test("unsubscribe tokens round-trip and can't be forged or moved to another nudge", () => {
  const secret = "s3cret";
  const token = unsubscribeToken("cm123abc", secret);
  assert.equal(readUnsubscribeToken(token, secret), "cm123abc");
  assert.equal(readUnsubscribeToken(token, "other-secret"), null);
  const [, sig] = token.split(".");
  assert.equal(readUnsubscribeToken(`cm999xyz.${sig}`, secret), null);
  assert.equal(readUnsubscribeToken(`${token}x`, secret), null);
  assert.equal(readUnsubscribeToken("cm123abc", secret), null);
  assert.equal(readUnsubscribeToken(`${token}.extra`, secret), null);
  assert.ok(!token.includes("@"));
});

const text = "We cut onboarding from two weeks to two days. Here's what changed: https://example.com #onboarding";

test("drafts quote the post's first sentence without links or hashtags", () => {
  assert.equal(quoteFrom(text), "We cut onboarding from two weeks to two days");
  assert.equal(quoteFrom("Big news!"), null);
  assert.equal(quoteFrom(null), null);
});

test("teammates get different starting drafts, each with a [bracket] to fill in", () => {
  const drafts = ["ben", "cam", "dee", "eve", "fay", "gus"].map((id) => commentDraft({ authorName: "Ana Li", text, network: "linkedin", seed: `${id}:share1` }));
  assert.ok(new Set(drafts).size >= 3, "drafts vary by teammate");
  for (const d of drafts) {
    assert.match(d, /\[[^\]]+\]/);
    assert.ok(d.includes("Ana") && !d.includes("Ana Li"), "uses the first name only");
    assert.ok(!d.includes("—"));
  }
});

test("another draft cycles through every template and comes back around", () => {
  const n = draftCount(text);
  const seen = new Set(Array.from({ length: n }, (_, round) => commentDraft({ authorName: "Ana", text, network: "linkedin", seed: "ben:s", round })));
  assert.equal(seen.size, n);
  assert.equal(commentDraft({ authorName: "Ana", text, network: "linkedin", seed: "ben:s", round: n }), commentDraft({ authorName: "Ana", text, network: "linkedin", seed: "ben:s", round: 0 }));
});

test("without a quotable line, drafts don't quote", () => {
  for (let round = 0; round < 6; round++) {
    assert.ok(!commentDraft({ authorName: "Ana", text: "🚀", network: "linkedin", seed: "ben", round }).includes('"'));
  }
});

test("X drafts fit in a reply", () => {
  const long = `${"A really long opening sentence about something that matters ".repeat(3)}.`;
  for (let round = 0; round < 6; round++) {
    const d = commentDraft({ authorName: "Bartholomew-Maximilian".repeat(8), text: long, network: "twitter", seed: "x", round });
    assert.ok([...d].length <= 280, d);
  }
});
