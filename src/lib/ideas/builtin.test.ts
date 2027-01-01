import assert from "node:assert/strict";
import { test } from "node:test";
import { generateIdeas, riff, suggestPillars, type IdeaContext } from "./builtin.ts";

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
