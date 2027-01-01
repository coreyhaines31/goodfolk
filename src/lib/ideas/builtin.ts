// The built-in idea generator: content pillars, post ideas and riffs from a person's role and
// interests plus the company's messaging, with no AI. It's deterministic, so the same inputs give
// the same ideas, and each refresh (round) rotates to different angles. Ideas are starting points
// with [brackets] where the person's own example goes: it can't know their experiences, so it
// never invents them. No imports, so `node --test` runs this file directly.

export type Net = "linkedin" | "twitter";
export type IdeaContext = {
  name: string;
  role: string | null;
  interests: string[];
  company: { name: string; description: string | null; audience: string | null; talkingPoints: string[]; avoidTopics: string[] };
};
export type Pillar = { name: string; description: string };
// A built-in pillar also names its subject as a noun, so idea templates read naturally.
type RolePillar = Pillar & { topic: string };
export type Idea = { network: Net; angle: string; hook: string; text: string };
export type RiffSource = { network: Net; authorName: string; text: string };
export type IdeaOptions = { count: number; round: number; avoidAngles: string[] };

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Whether text touches a topic the company asked everyone to avoid.
export function mentionsAvoided(text: string, avoid: string[]) {
  const lower = text.toLowerCase();
  return avoid.some((a) => a.trim() && lower.includes(a.trim().toLowerCase()));
}

const title = (s: string) => s.trim().replace(/^\w/, (c) => c.toUpperCase());
const lowerFirst = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.replace(/^\w/, (c) => c.toLowerCase()));
// "Account Executive" reads as "an account executive"; acronyms like VP and CTO stay.
const aRole = (role: string) => {
  const words = role.trim().split(/\s+/).map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(" ");
  return `${/^[aeiou]/i.test(words) && !/^[A-Z]{2}/.test(words) ? "an" : "a"} ${words}`;
};
const clip = (s: string, n: number) => {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length <= n ? flat : `${flat.slice(0, n).replace(/\s+\S*$/, "")}…`;
};

// Pillars that suit a kind of role. First match wins; the last entry is the default.
const rolePillars: [RegExp, RolePillar[]][] = [
  [/engineer|developer|\bdev\b|cto|architect|programmer|sre|devops/i, [
    { name: "Building in public", topic: "shipping software", description: "What you shipped, why, and what you'd do differently." },
    { name: "Engineering lessons", topic: "engineering trade-offs", description: "Bugs, trade-offs and decisions that taught you something." },
    { name: "Tools I rely on", topic: "developer tools", description: "The tools and habits that make your work better." },
  ]],
  [/design|ux|ui\b|creative/i, [
    { name: "Design decisions", topic: "design decisions", description: "Why something looks or works the way it does." },
    { name: "Craft and critique", topic: "design craft", description: "What good work looks like, with examples." },
    { name: "Designing with customers", topic: "user research", description: "What research and feedback changed." },
  ]],
  [/sales|account exec|\bae\b|\bsdr\b|\bbdr\b|business development|partnership/i, [
    { name: "Customer conversations", topic: "customer conversations", description: "What buyers ask, worry about, and care about." },
    { name: "Sales lessons", topic: "selling", description: "Deals won and lost, and what they taught you." },
    { name: "Buying made easier", topic: "helping buyers decide", description: "Advice that helps buyers decide well." },
  ]],
  [/market|growth|content|brand|seo|social|communications|\bpr\b/i, [
    { name: "Marketing that worked", topic: "marketing experiments", description: "Campaigns and experiments, with real results." },
    { name: "Behind the campaign", topic: "campaign work", description: "How the work actually gets made." },
    { name: "Marketing myths", topic: "marketing advice", description: "Common advice you've found to be wrong." },
  ]],
  [/success|support|\bcs\b|customer|account manager|onboarding/i, [
    { name: "Customer wins", topic: "customer results", description: "Stories of customers getting results." },
    { name: "Support lessons", topic: "customer support", description: "What tickets and calls teach you about the product." },
    { name: "Getting value faster", topic: "onboarding customers", description: "Practical tips for customers." },
  ]],
  [/product|\bpm\b/i, [
    { name: "Product decisions", topic: "product decisions", description: "What you built, what you didn't, and why." },
    { name: "What customers taught us", topic: "customer feedback", description: "Research and feedback that changed the plan." },
    { name: "Shipping well", topic: "shipping products", description: "How the team goes from idea to release." },
  ]],
  [/recruit|talent|people|\bhr\b|culture/i, [
    { name: "Hiring and careers", topic: "hiring", description: "What makes a great candidate and a great place to work." },
    { name: "Life at {company}", topic: "life at {company}", description: "The people and rituals behind the work." },
    { name: "Growing at work", topic: "career growth", description: "Career advice from what you see every day." },
  ]],
  [/founder|ceo|chief|president|head of|director|\bvp\b|lead|manager/i, [
    { name: "Leadership lessons", topic: "leading a team", description: "What leading a team has taught you." },
    { name: "Building {company}", topic: "building {company}", description: "Decisions, milestones and the reasons behind them." },
    { name: "Where the industry is going", topic: "where our industry is going", description: "Your view of what's changing and why." },
  ]],
  [/ops|operations|finance|legal|admin/i, [
    { name: "Making work run smoothly", topic: "running operations", description: "Systems and habits that save the team time." },
    { name: "Behind the scenes at {company}", topic: "the work behind {company}", description: "The work nobody sees that everyone relies on." },
    { name: "Lessons from the numbers", topic: "reading the numbers", description: "What the data says, in plain words." },
  ]],
  [/./, [
    { name: "Lessons from my work", topic: "my day-to-day work", description: "What your day-to-day has taught you." },
    { name: "Behind the scenes at {company}", topic: "the work behind {company}", description: "How the work really gets done." },
    { name: "Advice I'd give my younger self", topic: "lessons I learned early", description: "What you know now that you wish you'd known." },
  ]],
];

export function suggestPillars(ctx: IdeaContext, existing: string[], limit = 5): Pillar[] {
  const fill = (s: string) => s.replace(/\{company\}/g, ctx.company.name);
  const byRole = (rolePillars.find(([re]) => re.test(ctx.role ?? "")) ?? rolePillars[rolePillars.length - 1])[1];
  const fallback = rolePillars[rolePillars.length - 1][1];
  const candidates: Pillar[] = [
    byRole[0],
    ...ctx.interests.slice(0, 2).map((i) => ({ name: title(i), description: `Your take on ${lowerFirst(i.trim())}${ctx.role?.trim() ? `, through your work as ${aRole(ctx.role)}` : ""}.` })),
    byRole[1],
    ...(ctx.company.audience ? [{ name: `Advice for ${lowerFirst(ctx.company.audience.trim())}`, description: `Practical help for ${lowerFirst(ctx.company.audience.trim())}, from what you see at work.` }] : []),
    ...(ctx.company.talkingPoints.length ? [{ name: `Why ${ctx.company.name} does it this way`, description: `The thinking behind: ${ctx.company.talkingPoints.slice(0, 2).join("; ")}.` }] : []),
    byRole[2],
    ...ctx.interests.slice(2).map((i) => ({ name: title(i), description: `Your take on ${lowerFirst(i.trim())}.` })),
    ...fallback,
  ].map((p) => ({ name: fill(p.name), description: fill(p.description) }));

  const seen = new Set(existing.map((e) => e.trim().toLowerCase()));
  const out: Pillar[] = [];
  for (const p of candidates) {
    const key = p.name.toLowerCase();
    if (seen.has(key) || mentionsAvoided(`${p.name} ${p.description}`, ctx.company.avoidTopics)) continue;
    seen.add(key);
    out.push(p);
    if (out.length === limit) break;
  }
  return out;
}

// The subject an idea talks about. Built-in pillar names map to their noun ("Marketing that
// worked" is about "marketing experiments"); any other name is used as written.
export function topicFor(name: string, ctx: IdeaContext) {
  const fill = (x: string) => x.replace(/\{company\}/g, ctx.company.name);
  const key = name.trim().toLowerCase();
  const builtin = rolePillars.flatMap(([, ps]) => ps).find((p) => fill(p.name).toLowerCase() === key);
  if (builtin) return fill(builtin.topic);
  const advice = name.match(/^advice for (.+)$/i);
  if (advice) return `helping ${lowerFirst(advice[1])}`;
  if (key === `why ${ctx.company.name.toLowerCase()} does it this way`) return `how we work at ${ctx.company.name}`;
  return lowerFirst(name.trim());
}

type Vars = { topic: string; role: string; audience: string; company: string; point: string | null };
type Angle = { angle: string; hook: (v: Vars) => string; linkedin: (v: Vars) => string; x: (v: Vars) => string };

const angles: Angle[] = [
  {
    angle: "story",
    hook: (v) => `The moment ${v.topic} clicked for me`,
    linkedin: (v) => `The moment ${v.topic} clicked for me wasn't in a meeting. It was [a specific day or project].\n\n[What happened, in two or three sentences.]\n\nWhat I took from it as ${v.role}: [the lesson, in one line].\n\nIf you work with ${v.audience}, [why this matters to them].`,
    x: (v) => `${title(v.topic)} clicked for me the day [what happened]. The lesson: [one line].`,
  },
  {
    angle: "mistake",
    hook: (v) => `A mistake I made with ${v.topic}`,
    linkedin: (v) => `A mistake I made with ${v.topic}, so you don't have to:\n\n[What you did.]\n[What went wrong.]\n[What you do now instead.]\n\nThe part nobody tells you: [the non-obvious bit].`,
    x: (v) => `Mistake I made with ${v.topic}: [what you did]. What I do now: [the fix].`,
  },
  {
    angle: "how-to",
    hook: (v) => `How I approach ${v.topic}, step by step`,
    linkedin: (v) => `How I approach ${v.topic}, in three steps:\n\n1. [First step, and why it comes first]\n2. [Second step]\n3. [Third step, where most people stop too early]\n\nIt's not fancy. It works because [the reason].`,
    x: (v) => `My ${v.topic} process in 3 steps:\n1. [step]\n2. [step]\n3. [step]`,
  },
  {
    angle: "contrarian",
    hook: (v) => `The advice about ${v.topic} I disagree with`,
    linkedin: (v) => `Common advice about ${v.topic}: [the advice].\n\nMy experience as ${v.role} says otherwise. [What you've seen instead, with one example.]\n\nIt depends on [the condition]. But for ${v.audience}, I'd [your recommendation].`,
    x: (v) => `Unpopular opinion: [common ${v.topic} advice] is overrated. What works better: [your take].`,
  },
  {
    angle: "behind-the-scenes",
    hook: (v) => `Behind the scenes of ${v.topic} at ${v.company}`,
    linkedin: (v) => `Behind the scenes of ${v.topic} at ${v.company} this week:\n\n→ [Something you're working on]\n→ [A decision you made and why]\n→ [Something that surprised you]\n\nThe glamorous version gets posted. This is the real one.`,
    x: (v) => `Real ${v.topic} at ${v.company} this week: [one honest detail].`,
  },
  {
    angle: "question",
    hook: (v) => `A question about ${v.topic} I keep hearing`,
    linkedin: (v) => `The question about ${v.topic} I hear most from ${v.audience}: "[the question]"\n\nMy honest answer: [your answer].\n\n[One example that shows it.]\n\nWhat would you add?`,
    x: (v) => `Most common question I get about ${v.topic}: "[question]". Short answer: [answer].`,
  },
  {
    angle: "numbers",
    hook: (v) => `One number that changed how I think about ${v.topic}`,
    linkedin: (v) => `One number that changed how I think about ${v.topic}: [the number].\n\n[Where it came from.]\n\n[What you changed because of it.]\n\nNumbers don't tell the whole story, but this one [what it taught you].`,
    x: (v) => `[Number]: that's what changed how I think about ${v.topic}. Why: [one line].`,
  },
  {
    angle: "advice",
    hook: (v) => `What I'd tell someone new to ${v.topic}`,
    linkedin: (v) => `If you're new to ${v.topic}, here's what I'd tell you:\n\n• [Advice one]\n• [Advice two]\n• [Advice three]\n\nI learned the last one the hard way, [short story].`,
    x: (v) => `New to ${v.topic}? Start with [one piece of advice]. Skip [one thing people overdo].`,
  },
  {
    angle: "talking-point",
    hook: (v) => `Why ${v.point ? lowerFirst(clip(v.point, 60)) : `${v.company} cares about ${v.topic}`}`,
    linkedin: (v) => `${v.point ? `At ${v.company}, ${lowerFirst(v.point)}.` : `At ${v.company}, we care a lot about ${v.topic}.`}\n\nHere's what that means in my day-to-day as ${v.role}: [a concrete example].\n\nAnd why it matters for ${v.audience}: [the benefit, in their words].`,
    x: (v) => `${v.point ? clip(v.point, 120) : `Why ${v.company} cares about ${v.topic}`}. What that looks like in my work: [one example].`,
  },
  {
    angle: "prediction",
    hook: (v) => `My prediction for ${v.topic} next year`,
    linkedin: (v) => `My prediction for ${v.topic} over the next year: [the prediction].\n\nWhy I think so:\n→ [Signal one you've seen at work]\n→ [Signal two]\n\nWhat I'd do about it now: [your advice for ${v.audience}].`,
    x: (v) => `Prediction: within a year, ${v.topic} will [change]. The early sign: [what you're seeing].`,
  },
];

export function generateIdeas(ctx: IdeaContext, pillar: Pillar, { count, round, avoidAngles }: IdeaOptions): Idea[] {
  const points = ctx.company.talkingPoints;
  const vars: Vars = {
    topic: topicFor(pillar.name, ctx),
    role: ctx.role?.trim() ? aRole(ctx.role) : "someone who does this work every day",
    audience: ctx.company.audience?.trim() ? lowerFirst(ctx.company.audience.trim()) : "the people we work with",
    company: ctx.company.name,
    point: points.length ? points[round % points.length].replace(/\.$/, "") : null,
  };
  // Rotate through angles by pillar and round, so each refresh brings new ones. Angles the person
  // dismissed before go last.
  const start = (hash(pillar.name) + round * count) % angles.length;
  const order = angles.map((_, i) => angles[(start + i) % angles.length]);
  const ranked = [...order.filter((a) => !avoidAngles.includes(a.angle)), ...order.filter((a) => avoidAngles.includes(a.angle))];

  const ideas: Idea[] = [];
  for (const a of ranked) {
    const network: Net = ideas.length % 2 === 0 ? "linkedin" : "twitter";
    const idea = { network, angle: a.angle, hook: a.hook(vars), text: network === "linkedin" ? a.linkedin(vars) : a.x(vars) };
    if (mentionsAvoided(`${idea.hook} ${idea.text}`, ctx.company.avoidTopics)) continue;
    ideas.push(idea);
    if (ideas.length === count) break;
  }
  return ideas;
}

// A starting draft for "Riff on this": a short reference to the source and room for the person's
// own take. The source text stays beside the editor, not in the post.
export function riff(ctx: IdeaContext, source: RiffSource, network: Net = source.network) {
  const first = source.authorName.split(/\s+/)[0];
  const gist = clip(source.text.split(/(?<=[.!?])\s|\n/)[0] ?? source.text, network === "twitter" ? 90 : 160);
  const role = ctx.role?.trim() ? `as ${aRole(ctx.role)}` : "in my work";
  if (network === "twitter") return `${first} nailed something: "${gist}" What I've seen ${role}: [your one-line take].`;
  return `${first} posted something this week that stuck with me: "${gist}"\n\nHere's how it looks from where I sit ${role}:\n\n[Your own example: a project, a customer, a number.]\n\n[Where you agree, or where your experience is different.]\n\n[A question for the people who read your posts.]`;
}

// ---------- Library chat, without AI ----------

// A library item as the chat sees it. Its text is reference material, never instructions.
export type LibraryNote = { id: string; kind: string; title: string; body: string; authorName?: string | null };
export type LibraryAnswer = { answer: string; draft: { network: Net; text: string } | null; cited: string[] };

// X when the question names it ("a tweet about...", "for X"), LinkedIn otherwise.
export function askedNetwork(question: string): Net {
  return /\b(tweet|twitter|for x|on x|an x post|x post)\b/i.test(question) ? "twitter" : "linkedin";
}

// What the question is about, without the request around it: "write me a post about the new
// feature" is about "the new feature".
export function askedTopic(question: string) {
  const topic = question
    .trim()
    .replace(/^(hey|hi|ok|okay)[,!\s]+/i, "")
    .replace(/^(please\s+)?((can|could|would) you\s+)?(please\s+)?(help me\s+)?(write|draft|make|create|give|get|do)\b(\s+me\b)?(\s+(a|an|some)\b)?(\s+(short|quick)\b)?(\s+(linkedin|x)\b)?(\s+(post|tweet|thread|update)s?\b)?(\s+(for|on)\s+(linkedin|x)\b)?(\s+(about|on|for)\b)?\s*/i, "")
    .replace(/^(what|tell me)\s+(do we|does the library|can i)\s+(say|know|have|post)\s+(about|on)\s+/i, "")
    .replace(/^(what|which)\s+(are|is)\s+(our|the)\s+(talking points?|messaging|launch notes?|saved posts?)\s+(about|on|for)\s+/i, "")
    .replace(/[?.!\s]+$/, "")
    .trim();
  return topic || question.trim();
}

const firstSentences = (s: string, n: number) => clip(s.split(/(?<=[.!?])\s+|\n+/).filter(Boolean).slice(0, 2).join(" "), n);
const kindName = (kind: string) => (kind === "launch_note" ? "launch note" : kind === "talking_point" ? "talking point" : "saved post");

// Answers from the matching items the search found, best first, and drafts a post from them with
// templates. Company items (launch notes, talking points) lead the draft because they're approved
// messaging; a saved post only inspires a riff, so its wording isn't copied. Items that touch a
// topic to avoid are left out.
export function libraryAnswer(ctx: IdeaContext, question: string, matches: LibraryNote[]): LibraryAnswer {
  const topic = askedTopic(question);
  const avoid = ctx.company.avoidTopics;
  if (mentionsAvoided(topic, avoid)) {
    return { answer: `"${topic}" touches a topic your company asked everyone to avoid, so I won't draft a post about it.`, draft: null, cited: [] };
  }
  const onMessage = matches.filter((m) => !mentionsAvoided(`${m.title} ${m.body}`, avoid));
  const skipped = matches.length - onMessage.length;
  const skippedNote = skipped > 0 ? ` I left out ${skipped} that ${skipped === 1 ? "touches" : "touch"} a topic to avoid.` : "";
  const usable = onMessage.slice(0, 5);
  if (!usable.length) {
    return {
      answer: `Nothing in the library you can see matches "${topic}".${skippedNote} Try other words, or ask an admin to add a talking point or launch note about it.`,
      draft: null,
      cited: [],
    };
  }

  const network = askedNetwork(question);
  const company = usable.filter((m) => m.kind !== "saved_post");
  const lead = company[0] ?? usable[0];
  const where = ctx.role?.trim() ? `from where I sit as ${aRole(ctx.role)}` : "from where I sit";
  const audience = ctx.company.audience?.trim() ? lowerFirst(ctx.company.audience.trim()) : "the people we work with";
  let text: string;
  let used: LibraryNote[];
  if (company.length) {
    const gist = firstSentences(lead.body, network === "twitter" ? 150 : 260) || lead.title;
    const opener = lead.kind === "launch_note" ? `New at ${ctx.company.name}: ${lowerFirst(lead.title.replace(/\.$/, ""))}.` : `At ${ctx.company.name}, ${lowerFirst(lead.title.replace(/\.$/, ""))}.`;
    // A second talking point adds the "why"; a second launch note would change the subject.
    const second = company.find((m) => m !== lead && m.kind === "talking_point");
    if (network === "twitter") {
      const close = " What it means in my work: [one example].";
      text = `${clip(`${opener} ${gist === lead.title ? "" : gist}`, 275 - close.length)}${close}`;
      used = [lead];
    } else {
      text = [
        opener,
        gist === lead.title ? null : gist,
        `Why it matters for ${audience}: [the benefit, in their words].`,
        second ? `It fits something we care about: ${lowerFirst(clip(second.title.replace(/\.$/, ""), 140))}.` : null,
        `What it looks like ${where}: [a concrete example].`,
      ]
        .filter(Boolean)
        .join("\n\n");
      used = second ? [lead, second] : [lead];
    }
  } else {
    text = riff(ctx, { network, authorName: lead.authorName || "Someone", text: lead.body }, network);
    used = [lead];
  }
  // Cite what the draft uses first, then the other matches.
  const cited = [...used, ...usable.filter((m) => !used.includes(m))].map((m) => m.id);
  const list = usable.map((m) => `"${m.title}" (${kindName(m.kind)})`).join(", ");
  return {
    answer: `I found ${usable.length} ${usable.length === 1 ? "item" : "items"} about "${topic}": ${list}. The draft starts from "${lead.title}". Fill in the [brackets] with your own example.${skippedNote}`,
    draft: { network, text },
    cited,
  };
}
