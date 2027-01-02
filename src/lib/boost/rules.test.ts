import assert from "node:assert/strict";
import { test } from "node:test";
import { createHmac } from "node:crypto";
import { boostRecipients, commentDraft, draftCount, emailDecision, firstHourLeft, greeting, MAX_EMAILS_PER_DAY, publicAppUrl, quoteFrom } from "./rules.ts";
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

test("links from before the token named the person still parse, and only with a valid signature", () => {
  const secret = "s3cret";
  const sig = (id: string) => createHmac("sha256", secret).update(`boost-unsubscribe:${id}`).digest("base64url");
  assert.deepEqual(readUnsubscribeToken(`cm123abc.${sig("cm123abc")}`, secret), { nudgeId: "cm123abc" });
  assert.equal(readUnsubscribeToken(`cm999xyz.${sig("cm123abc")}`, secret), null);
  assert.equal(readUnsubscribeToken(`cm123abc.${sig("cm123abc")}x`, secret), null);
  assert.equal(readUnsubscribeToken("cm123abc", secret), null);
  assert.equal(readUnsubscribeToken(`cm123abc.${sig("cm123abc")}.extra`, secret), null);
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
