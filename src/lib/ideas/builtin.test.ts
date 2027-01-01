import assert from "node:assert/strict";
import { test } from "node:test";
import { askedNetwork, askedTopic, generateIdeas, libraryAnswer, riff, suggestPillars, type IdeaContext } from "./builtin.ts";
import { searchLibrary } from "../library/search.ts";

const ctx: IdeaContext = {
  name: "Ana Li",
  role: "Account Executive",
  interests: ["pricing psychology", "running"],
  company: {
    name: "Acme",
    description: "Payroll for small teams",
    audience: "Small business owners",
    talkingPoints: ["We run payroll in two minutes", "No hidden fees"],
    avoidTopics: ["layoffs"],
  },
};

test("pillars come from role, interests and company messaging, skipping existing ones", () => {
  const pillars = suggestPillars(ctx, ["Sales lessons"]);
  const names = pillars.map((p) => p.name);
  assert.equal(pillars.length, 5);
  assert.equal(names[0], "Customer conversations"); // the sales-role pillar
  assert.ok(names.includes("Pricing psychology"));
  assert.ok(names.includes("Advice for small business owners"));
  assert.ok(!names.includes("Sales lessons"));
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);
});

test("pillars and ideas never mention topics to avoid", () => {
  const avoiding = { ...ctx, interests: ["layoffs and restructuring", "running"] };
  assert.ok(suggestPillars(avoiding, []).every((p) => !/layoffs/i.test(p.name + p.description)));
  const ideas = generateIdeas({ ...ctx, company: { ...ctx.company, avoidTopics: ["mistake"] } }, { name: "Pricing", description: "" }, { count: 10, round: 0, avoidAngles: [] });
  assert.ok(ideas.length > 0);
  assert.ok(ideas.every((i) => !/mistake/i.test(i.hook + i.text)));
});

test("ideas alternate LinkedIn and X, fit X's limit, and change on refresh", () => {
  const pillar = { name: "Customer conversations", description: "" };
  const first = generateIdeas(ctx, pillar, { count: 4, round: 0, avoidAngles: [] });
  assert.deepEqual(first.map((i) => i.network), ["linkedin", "twitter", "linkedin", "twitter"]);
  assert.ok(first.filter((i) => i.network === "twitter").every((i) => [...i.text].length <= 280));
  assert.equal(new Set(first.map((i) => i.angle)).size, 4);
  const again = generateIdeas(ctx, pillar, { count: 4, round: 0, avoidAngles: [] });
  assert.deepEqual(again, first);
  const next = generateIdeas(ctx, pillar, { count: 4, round: 1, avoidAngles: [] });
  assert.notDeepEqual(next.map((i) => i.angle), first.map((i) => i.angle));
});

test("dismissed angles go to the back", () => {
  const pillar = { name: "Customer conversations", description: "" };
  const first = generateIdeas(ctx, pillar, { count: 4, round: 0, avoidAngles: [] });
  const avoided = first.map((i) => i.angle);
  const after = generateIdeas(ctx, pillar, { count: 4, round: 0, avoidAngles: avoided });
  assert.ok(after.every((i) => !avoided.includes(i.angle)));
});

test("a riff leaves room for the person's own take and fits X", () => {
  const source = { network: "twitter" as const, authorName: "Sam Whitlock", text: "Every cold email that worked had one thing in common: it would have been weird to send to anyone else. More below." };
  const x = riff(ctx, source);
  assert.ok([...x].length <= 280);
  assert.match(x, /\[your one-line take\]/);
  assert.match(x, /as an account executive/);
  assert.match(riff(ctx, { ...source, network: "linkedin" }), /\[Your own example/);
});

test("ideas talk about a built-in pillar's subject, not its title", () => {
  const ideas = generateIdeas({ ...ctx, role: "Head of Growth" }, { name: "Marketing that worked", description: "" }, { count: 4, round: 0, avoidAngles: [] });
  assert.ok(ideas.every((i) => !/marketing that worked/i.test(i.hook)));
  assert.ok(ideas.some((i) => /marketing experiments/.test(i.hook + i.text)));
  const custom = generateIdeas(ctx, { name: "Podcasting", description: "" }, { count: 2, round: 0, avoidAngles: [] });
  assert.ok(custom.some((i) => /podcasting/.test(i.hook)));
});

// ---------- Library chat without AI ----------

const note = (id: string, kind: string, title: string, body: string, authorName?: string) => ({ id, kind, title, body, authorName, tags: [], updatedAt: new Date(Date.UTC(2026, 11, 1)) });
const library = [
  note("saved", "saved_post", "Post by Sam Whitlock", "Bulk export changed how our team closes the month. Here's how.", "Sam Whitlock"),
  note("tp", "talking_point", "Exports take seconds, not hours", "Any report, any format, in seconds."),
  note("ln", "launch_note", "Bulk export is live", "Teams can now export every report at once. It ships to all plans today."),
  note("layoff", "launch_note", "Bulk export after the layoffs", "Internal only."),
];

test("the question's topic drops the request around it", () => {
  assert.equal(askedTopic("Write me a post about the new feature"), "the new feature");
  assert.equal(askedTopic("Can you draft a tweet about bulk export?"), "bulk export");
  assert.equal(askedTopic("What are our talking points about payroll?"), "payroll");
  assert.equal(askedNetwork("Can you draft a tweet about bulk export?"), "twitter");
  assert.equal(askedNetwork("Write me a post about exports"), "linkedin");
});

test("without AI, chat drafts from the best company item, cites what it used first, and skips topics to avoid", () => {
  const matches = searchLibrary(library, "write me a post about bulk export").map((r) => r.item);
  const out = libraryAnswer(ctx, "write me a post about bulk export", matches);
  assert.equal(out.cited[0], "ln"); // the launch note leads, not the saved post with the same words
  assert.ok(out.cited.includes("saved"));
  assert.ok(!out.cited.includes("layoff"));
  assert.ok(out.draft);
  assert.equal(out.draft.network, "linkedin");
  assert.match(out.draft.text, /New at Acme: bulk export is live\./);
  assert.match(out.draft.text, /\[a concrete example\]/);
  assert.ok(!/layoffs/i.test(out.draft.text + out.answer));
  assert.match(out.answer, /left out 1/);
  // Even when a saved post ranks higher, the draft leads with approved messaging.
  assert.equal(libraryAnswer(ctx, "exports", [library[0], library[1]]).cited[0], "tp");
  // A saved post is someone else's words: the draft never copies it.
  assert.ok(!out.draft.text.includes("changed how our team closes the month"));
});

test("without AI, an X draft fits X and a saved post alone becomes a riff", () => {
  const x = libraryAnswer(ctx, "tweet about bulk export", [library[2]]);
  assert.equal(x.draft?.network, "twitter");
  assert.ok([...x.draft!.text].length <= 280);
  assert.match(x.draft!.text, /\[one example\]\.$/);
  const riffed = libraryAnswer(ctx, "a post about month end", [library[0]]);
  assert.match(riffed.draft!.text, /^Sam posted something/);
  assert.deepEqual(riffed.cited, ["saved"]);
});

test("without AI, no matches or an avoided topic means no draft", () => {
  const none = libraryAnswer(ctx, "write about pricing", []);
  assert.equal(none.draft, null);
  assert.deepEqual(none.cited, []);
  assert.match(none.answer, /Nothing in the library you can see matches "pricing"/);
  const avoided = libraryAnswer(ctx, "write a post about layoffs", [library[2]]);
  assert.equal(avoided.draft, null);
  assert.deepEqual(avoided.cited, []);
});
