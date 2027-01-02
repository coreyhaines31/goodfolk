import assert from "node:assert/strict";
import { test } from "node:test";
import { boostRecipients, commentDraft, draftCount, emailDecision, firstHourLeft, greeting, inFirstHour, MAX_EMAILS_PER_DAY, publicAppUrl, quoteFrom, sendBudgetMs, stillAllowed } from "./rules.ts";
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

test("the check right before sending stops for the same reasons as the claim", () => {
  const ok = { boostOn: true, onTeam: true, status: "new", emailsOn: true, nudgesOn: true };
  assert.equal(stillAllowed(ok), "send");
  assert.equal(stillAllowed({ ...ok, emailsOn: false }), "opted_out");
  assert.equal(stillAllowed({ ...ok, nudgesOn: false }), "opted_out");
  assert.equal(stillAllowed({ ...ok, status: "dismissed" }), "handled");
  assert.equal(stillAllowed({ ...ok, onTeam: false }), "left");
  assert.equal(stillAllowed({ ...ok, boostOn: false, emailsOn: false }), "off");
});

test("the first-hour check right before sending uses the same boundary as the claim", () => {
  assert.equal(inFirstHour(posted, new Date("2027-01-02T11:00:00Z")), true);
  assert.equal(inFirstHour(posted, new Date("2027-01-02T11:00:00.001Z")), false);
});

test("a send always stops before its locks can be released", () => {
  const limits = { txTimeoutMs: 30_000, safetyMs: 5_000, sendTimeoutMs: 15_000, minMs: 2_000 };
  // No lock wait: the full send timeout fits.
  assert.equal(sendBudgetMs({ ...limits, txStartedAt: 0, now: 100 }), 15_000);
  // Both 5s lock waits used up: 30 - 5 - 10.5 = 14.5s left, under the send timeout.
  assert.equal(sendBudgetMs({ ...limits, txStartedAt: 0, now: 10_500 }), 14_500);
  // The request's deadline never passes the point `safetyMs` before the transaction expires.
  for (const now of [0, 5_000, 12_000, 20_000, 22_999]) {
    const budget = sendBudgetMs({ ...limits, txStartedAt: 0, now });
    assert.ok(budget === 0 || now + budget <= 30_000 - 5_000, String(now));
  }
  // Too little left: don't send.
  assert.equal(sendBudgetMs({ ...limits, txStartedAt: 0, now: 23_500 }), 0);
  assert.equal(sendBudgetMs({ ...limits, txStartedAt: 0, now: 40_000 }), 0);
});

test("first hour countdown", () => {
  assert.equal(firstHourLeft(posted, new Date("2027-01-02T10:00:00Z")), 60);
  assert.equal(firstHourLeft(posted, new Date("2027-01-02T10:59:30Z")), 1);
  assert.equal(firstHourLeft(posted, new Date("2027-01-02T11:30:00Z")), 0);
});

test("unsubscribe tokens name the person and workspace, reveal neither, and can't be forged", () => {
  const secret = "s3cret";
  const token = unsubscribeToken("org_123", "user_456", secret);
  assert.deepEqual(readUnsubscribeToken(token, secret), { organizationId: "org_123", userId: "user_456" });
  assert.ok(!token.includes("org_123") && !token.includes("user_456") && !Buffer.from(token.slice(3), "base64url").toString("latin1").includes("user_456"));
  assert.equal(readUnsubscribeToken(token, "other-secret"), null);
  // Flip one byte of the sealed payload: authentication fails instead of naming someone else.
  const raw = Buffer.from(token.slice(3), "base64url");
  raw[raw.length - 1] ^= 1;
  assert.equal(readUnsubscribeToken(`v2.${raw.toString("base64url")}`, secret), null);
  assert.equal(readUnsubscribeToken("v2.", secret), null);
  assert.equal(readUnsubscribeToken("v2.!!!", secret), null);
  // Two emails to the same person get different links that both work.
  const again = unsubscribeToken("org_123", "user_456", secret);
  assert.notEqual(again, token);
  assert.deepEqual(readUnsubscribeToken(again, secret), { organizationId: "org_123", userId: "user_456" });
});

test("email links need a public address", () => {
  assert.equal(publicAppUrl("https://goodfolksocial.com/"), "https://goodfolksocial.com");
  assert.equal(publicAppUrl(" https://app.goodfolksocial.com "), "https://app.goodfolksocial.com");
  assert.equal(publicAppUrl("https://example.com/goodfolk/"), "https://example.com/goodfolk");
  for (const bad of [undefined, "", "   ", "not a url", "ftp://goodfolksocial.com", "http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000", "http://app.localhost", "http://10.0.0.5", "http://192.168.1.2", "http://172.20.0.1", "http://devbox.local", "http://web:3000", "http://api.internal"]) {
    assert.equal(publicAppUrl(bad), null, String(bad));
  }
  assert.equal(publicAppUrl("http://172.32.0.1"), "http://172.32.0.1", "outside 172.16/12 is public");
});

test("greeting uses the first name, or none", () => {
  assert.equal(greeting("Ana Li"), "Hi Ana,");
  assert.equal(greeting("  Ben  "), "Hi Ben,");
  assert.equal(greeting(""), "Hi,");
  assert.equal(greeting("   "), "Hi,");
  assert.equal(greeting(null), "Hi,");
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
