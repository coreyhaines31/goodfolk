import assert from "node:assert/strict";
import { test } from "node:test";
import { LINKEDIN_MAX, X_MAX, draftComment, postShape, quoteFrom, usableDraft } from "./comment.ts";

const story =
  "We asked 40 people at our company to post once a week. Six months later, 11 still do.\n\nThe 11 weren't the extroverts — they had a slot on Monday mornings. #advocacy 🚀 https://example.com/x";
const list = "Three things I check 90 days out:\n→ Who logged in last month\n→ Which champion changed jobs\n→ The last time we taught them something";
const question = "We're debating this internally.\n\nWhat would you cut first if the budget halved?";
const take = "Hot take: your best B2B content is in your sales team's sent folder.";
const number = "Brand account: 40k followers, 300 impressions a post. Our support lead gets 12k.";

const ae = { role: "Account Executive", focus: null };

test("reads the post's shape", () => {
  assert.equal(postShape(story), "story");
  assert.equal(postShape(list), "list");
  assert.equal(postShape(question), "question");
  assert.equal(postShape(take), "take");
  assert.equal(postShape(number), "number");
});

test("quotes the post's first sentence without links, hashtags, emoji or em dashes", () => {
  assert.equal(quoteFrom(story), "We asked 40 people at our company to post once a week");
  const messy = quoteFrom("Big news — we shipped it 🚀 #launch https://x.co/abc\nMore later.");
  assert.equal(messy, "Big news, we shipped it");
});

test("a story comment quotes the post and leaves the person's own example in brackets", () => {
  const text = draftComment(ae, { network: "linkedin", text: story }, "seed-a");
  assert.match(text, /We asked 40 people at our company to post once a week/);
  assert.match(text, /\[[^\]]+\]/);
  assert.match(text, /as an account executive/);
  for (const banned of ["—", "#", "🚀", "http", "Great post"]) assert.ok(!text.includes(banned), `contains ${banned}: ${text}`);
});

test("a list comment picks out an item from the list", () => {
  const text = draftComment(ae, { network: "linkedin", text: list }, "seed-a");
  assert.match(text, /Who logged in last month/);
});

test("comments fit each network and stay the same for the same seed", () => {
  const long = `${"A long opening sentence that keeps going and going about a very specific topic ".repeat(4)}.`;
  for (const text of [story, list, question, take, number, long]) {
    for (const seed of ["a", "b", "c", "d"]) {
      const li = draftComment({ role: "Head of Customer Success", focus: "Getting value faster" }, { network: "linkedin", text }, seed);
      const x = draftComment(ae, { network: "twitter", text }, seed);
      assert.ok(li.length <= LINKEDIN_MAX, li);
      assert.ok(x.length <= X_MAX, x);
      assert.match(li, /\[[^\]]+\]/);
      assert.match(x, /\[[^\]]+\]/);
      assert.equal(draftComment(ae, { network: "twitter", text }, seed), x);
    }
  }
});

test("without a role it speaks from 'my work'; a matching pillar steers the last placeholder", () => {
  const text = draftComment({ role: null, focus: "Customer conversations" }, { network: "linkedin", text: question }, "seed-a");
  assert.ok(!/as an? /.test(text), text);
  assert.match(text, /, through customer conversations\]/);
  const x = draftComment({ role: null, focus: "Customer conversations" }, { network: "twitter", text: question }, "seed-a");
  assert.equal(x, "[Your answer in one line]. In my work, [one reason, through customer conversations].");
});

test("a question quoted inside a story doesn't make the post a question", () => {
  assert.equal(postShape('Best advice I got: ask "what would you do if I weren\'t here?" Nine times out of ten they know.'), "story");
  assert.equal(postShape("Every cold email that worked would have been weird to send to anyone else."), "story");
});

test("different seeds give teammates different openings on the same post", () => {
  const openings = new Set(["a", "b", "c", "d", "e", "f"].map((s) => draftComment(ae, { network: "linkedin", text: story }, s).slice(0, 20)));
  assert.ok(openings.size > 1);
});

test("model drafts with links or hashtags are refused, and em dashes are cleaned", () => {
  assert.equal(usableDraft("Same here — habits beat talent.", "linkedin", []), "Same here, habits beat talent.");
  for (const text of ["More on this at https://acme.com/blog", "See www.acme.com", "We wrote about it on acme.io/blog", "So true #advocacy", "#growth matters"]) {
    assert.equal(usableDraft(text, "linkedin", []), null, text);
  }
  // "#1" is refused too (it renders as a hashtag on X); plain sentences pass.
  assert.equal(usableDraft("We were #1 on the list. Then we stopped.", "twitter", []), null);
  assert.equal(usableDraft("Our team ranked first. Then we stopped.", "twitter", []), "Our team ranked first. Then we stopped.");
  assert.equal(usableDraft("Layoffs taught me this.", "twitter", ["layoffs"]), null);
  assert.equal(usableDraft("x".repeat(281), "twitter", []), null);
});
