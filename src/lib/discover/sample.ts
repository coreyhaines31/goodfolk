import type { Network } from "@/lib/networks";
import { matchTopic } from "./niche";
import type { DiscoverProvider, NichePost } from "./provider";
import { MIN_BREAKOUT, scoreBreakout } from "./score";

// Made-up posts so a workspace can see how Discover works before a data source is connected.
// The people, handles and numbers are fictional; the UI labels every one "Example data" and
// never links them as real posts. Each author has a usual level, and their recent posts spread
// around it, so scoring runs through the same code as live data.

type Author = { name: string; handle: string; network: Network; usual: number; impressions?: number };
type Seed = { author: Author; topic: string; hoursAgo: number; text: string; likes: number; comments: number; reposts: number; impressions?: number };

const spread = [0.55, 0.7, 0.85, 0.95, 1, 1.05, 1.2, 1.35, 1.6];

const maya: Author = { name: "Maya Okafor", handle: "maya-okafor", network: "linkedin", usual: 38 };
const theo: Author = { name: "Theo Brandt", handle: "theobrandt", network: "twitter", usual: 14, impressions: 2400 };
const priya: Author = { name: "Priya Raman", handle: "priya-raman-ops", network: "linkedin", usual: 120 };
const sam: Author = { name: "Sam Whitlock", handle: "samwhitlock", network: "twitter", usual: 60, impressions: 9000 };
const ines: Author = { name: "Inès Laurent", handle: "ines-laurent", network: "linkedin", usual: 22 };
const dev: Author = { name: "Dev Patel", handle: "devbuilds", network: "twitter", usual: 6, impressions: 700 };
const hana: Author = { name: "Hana Kim", handle: "hana-kim-cs", network: "linkedin", usual: 55 };
const marcus: Author = { name: "Marcus Bell", handle: "marcusbell", network: "twitter", usual: 30, impressions: 5200 };
const lucia: Author = { name: "Lucía Herrera", handle: "lucia-herrera", network: "linkedin", usual: 210 };
const owen: Author = { name: "Owen Achebe", handle: "owenachebe", network: "twitter", usual: 9, impressions: 1500 };

const seeds: Seed[] = [
  {
    author: maya,
    topic: "Employee advocacy",
    hoursAgo: 20,
    likes: 812,
    comments: 164,
    reposts: 41,
    text: "We asked 40 people at our company to post once a week. Six months later, 11 still do.\n\nThe 11 weren't the extroverts. They were the ones who had a 20-minute slot on Monday mornings and a teammate who commented first.\n\nHabits beat talent. Calendars beat motivation. Give people the first comment and the first draft, and they'll do the rest.",
  },
  {
    author: theo,
    topic: "B2B marketing",
    hoursAgo: 9,
    likes: 388,
    comments: 52,
    reposts: 61,
    impressions: 61000,
    text: "Hot take: your best B2B content is in your sales team's sent folder. The emails that got replies already passed the only test that matters.",
  },
  {
    author: priya,
    topic: "Leadership",
    hoursAgo: 30,
    likes: 2104,
    comments: 388,
    reposts: 97,
    text: "I stopped writing status updates for my boss and started writing them for the team two levels below me.\n\nSame facts. Different reader.\n\nThe result: fewer \"quick questions\", faster decisions, and my boss reads them anyway because they're the only ones that make sense.",
  },
  {
    author: sam,
    topic: "Sales",
    hoursAgo: 4,
    likes: 1290,
    comments: 210,
    reposts: 180,
    impressions: 240000,
    text: "Every cold email I've sent that worked had one thing in common: it would have been weird to send to anyone else.",
  },
  {
    author: ines,
    topic: "Hiring",
    hoursAgo: 52,
    likes: 431,
    comments: 96,
    reposts: 12,
    text: "Our best hire this year came from a LinkedIn post one of our engineers wrote about a bug. Not a job post. A bug.\n\nShe read it, thought \"I want to work with people who write like this\", and applied the same day.\n\nYour team's posts are your careers page. Most companies just don't know it yet.",
  },
  {
    author: dev,
    topic: "Product",
    hoursAgo: 14,
    likes: 122,
    comments: 31,
    reposts: 18,
    impressions: 16800,
    text: "shipped a tiny feature today that deletes 3 clicks from the most common task in our app. no launch, no blog post. support tickets on it dropped by half by lunch.",
  },
  {
    author: hana,
    topic: "Customer success",
    hoursAgo: 70,
    likes: 960,
    comments: 143,
    reposts: 30,
    text: "The renewal call is not where you save an account. It's where you find out whether you already did.\n\nThree things I check 90 days out:\n→ Who logged in last month who didn't the month before\n→ Which champion changed jobs\n→ The last time we taught them something new\n\nIf any of these are bad news, the renewal call is already late.",
  },
  {
    author: marcus,
    topic: "Employee advocacy",
    hoursAgo: 26,
    likes: 540,
    comments: 88,
    reposts: 74,
    impressions: 98000,
    text: "Brand account: 40k followers, 300 impressions a post.\nOur support lead: 900 followers, 12k impressions a post.\n\nPeople follow people.",
  },
  {
    author: lucia,
    topic: "B2B marketing",
    hoursAgo: 96,
    likes: 3010,
    comments: 502,
    reposts: 160,
    text: "I audited 50 B2B homepages this month. 41 of them said some version of \"the all-in-one platform for modern teams.\"\n\nIf you can swap your logo for a competitor's and the page still makes sense, you don't have positioning. You have a template.\n\nWrite the sentence only you could say. Then put it above the fold.",
  },
  {
    author: owen,
    topic: "Leadership",
    hoursAgo: 40,
    likes: 204,
    comments: 40,
    reposts: 35,
    impressions: 27500,
    text: "Best management advice I got: when someone brings you a problem, ask \"what would you do if I weren't here?\" Nine times out of ten they already know.",
  },
  {
    author: maya,
    topic: "Hiring",
    hoursAgo: 120,
    likes: 190,
    comments: 41,
    reposts: 8,
    text: "Candidates now read your team's posts before the interview. Twice this month someone quoted a colleague's post back to us.\n\nIt's the most honest employer branding there is, because nobody in marketing wrote it.",
  },
  {
    author: sam,
    topic: "Sales",
    hoursAgo: 150,
    likes: 410,
    comments: 66,
    reposts: 45,
    impressions: 52000,
    text: "Discovery call rule: if you talk more than 30% of the time, you're pitching, not discovering.",
  },
  {
    author: priya,
    topic: "Product",
    hoursAgo: 180,
    likes: 640,
    comments: 120,
    reposts: 22,
    text: "We killed our most-requested feature before building it.\n\nWe asked the 30 customers who wanted it what they'd do the day it shipped. 24 described the same workaround they use today, just faster.\n\nSo we made the workaround faster. Two weeks instead of two quarters.",
  },
  {
    author: dev,
    topic: "Product",
    hoursAgo: 200,
    likes: 44,
    comments: 12,
    reposts: 6,
    impressions: 5200,
    text: "the changelog is the most-read page nobody on the team writes for. started writing it like a letter to customers. replies went from zero to a dozen a week.",
  },
  {
    author: hana,
    topic: "Employee advocacy",
    hoursAgo: 230,
    likes: 310,
    comments: 70,
    reposts: 15,
    text: "I posted on LinkedIn for the first time this year. 14 followers. I was terrified.\n\nA customer I'd never met in person messaged me: \"this is exactly what we're struggling with.\" We're on a call next week.\n\nYou don't need an audience. You need one right person to see it.",
  },
  {
    author: marcus,
    topic: "B2B marketing",
    hoursAgo: 260,
    likes: 95,
    comments: 20,
    reposts: 14,
    impressions: 14500,
    text: "Webinar attendance is a vanity metric. The real number is how many people asked a question.",
  },
];

// The author's usual posts, spread around their normal level. Deterministic per author.
function history(author: Author) {
  return spread.map((f, i) => ({
    id: `${author.handle}-recent-${i}`,
    engagements: Math.round(author.usual * f),
    impressions: author.impressions ? Math.round(author.impressions * spread[(i + 3) % spread.length]) : null,
  }));
}

export const sampleProvider: DiscoverProvider = {
  id: "sample",
  label: "Example data",
  example: true,
  network: "all",
  async fetchNichePosts({ topics, keywords, network }) {
    const now = Date.now();
    const terms = [...topics, ...keywords];
    const posts: NichePost[] = [];
    seeds.forEach((seed, i) => {
      const { author } = seed;
      if (network && author.network !== network) return;
      const engagements = seed.likes + seed.comments + seed.reposts;
      const score = scoreBreakout({ impressions: seed.impressions ?? null, engagements }, history(author));
      if (!score || score.breakout < MIN_BREAKOUT) return;
      posts.push({
        network: author.network,
        externalId: `sample-${i}`,
        // Not a real post: the UI shows "Example" instead of a link for this source.
        url: `https://example.com/goodfolk-sample/${i}`,
        authorName: author.name,
        authorHandle: author.network === "twitter" ? `@${author.handle}` : null,
        authorUrl: null,
        authorKey: `sample:${author.handle}`,
        text: seed.text,
        // Tag with the workspace's own topic when the post fits it, so filters feel real.
        topic: matchTopic(`${seed.topic} ${seed.text}`, terms) ?? seed.topic,
        postedAt: new Date(now - seed.hoursAgo * 3_600_000),
        likes: seed.likes,
        comments: seed.comments,
        reposts: seed.reposts,
        impressions: seed.impressions ?? null,
        ...score,
      });
    });
    return posts;
  },
};
