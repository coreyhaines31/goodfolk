import assert from "node:assert/strict";
import { test } from "node:test";
import { queryTerms, searchLibrary, type Searchable } from "./search.ts";

const day = (n: number) => new Date(Date.UTC(2026, 11, n));
const item = (id: string, over: Partial<Searchable> & { kind: string }): Searchable & { id: string } => ({
  id,
  title: "",
  body: "",
  tags: [],
  updatedAt: day(1),
  ...over,
});
const ids = (r: { item: { id: string } }[]) => r.map((x) => x.item.id);

test("request words don't count as search terms, and endings are trimmed", () => {
  const items = [
    item("words", { kind: "talking_point", title: "Write a post about us", body: "Me, my LinkedIn." }),
    item("price", { kind: "talking_point", title: "Price launch", body: "Simple prices." }),
  ];
  assert.deepEqual(queryTerms("write me a LinkedIn post about our"), []);
  assert.deepEqual(ids(searchLibrary(items, "Write me a LinkedIn post about our prices launches")), ["price"]);
});

test("a word in the title outranks the same word in the text", () => {
  const items = [
    item("body", { kind: "talking_point", title: "How we work", body: "Payroll runs in two minutes." }),
    item("title", { kind: "talking_point", title: "Payroll in two minutes", body: "Fast." }),
    item("none", { kind: "talking_point", title: "Hiring", body: "We hire slowly." }),
  ];
  assert.deepEqual(ids(searchLibrary(items, "payroll")), ["title", "body"]);
});

test("items matching every word beat items matching one word in many places", () => {
  const items = [
    item("one", { kind: "talking_point", title: "Pricing", body: "Pricing is simple.", tags: ["pricing"] }),
    item("both", { kind: "talking_point", title: "Annual billing", body: "New pricing for annual plans." }),
  ];
  assert.deepEqual(ids(searchLibrary(items, "annual pricing")), ["both", "one"]);
});

test("asking about a new feature or talking points surfaces that type, newest first, even without a word match", () => {
  const items = [
    item("tp", { kind: "talking_point", title: "No hidden fees", updatedAt: day(9) }),
    item("old", { kind: "launch_note", title: "Dark mode", updatedAt: day(2) }),
    item("new", { kind: "launch_note", title: "Bulk export", updatedAt: day(5) }),
    item("match", { kind: "launch_note", title: "Feature flags for teams", updatedAt: day(1) }),
  ];
  assert.deepEqual(ids(searchLibrary(items, "write me a post about the new feature")), ["match", "new", "old"]);
  assert.deepEqual(ids(searchLibrary(items, "what are our talking points?")), ["tp"]);
});

test("on a tie, company items come before saved posts", () => {
  const items = [
    item("saved", { kind: "saved_post", title: "Onboarding", updatedAt: day(9) }),
    item("note", { kind: "talking_point", title: "Onboarding", updatedAt: day(1) }),
  ];
  assert.deepEqual(ids(searchLibrary(items, "onboarding")), ["note", "saved"]);
});

test("tags and saved-post authors are searchable", () => {
  const items = [
    item("tag", { kind: "launch_note", title: "Q1 release", tags: ["Integrations"] }),
    item("author", { kind: "saved_post", title: "A post", body: "Great thread.", authorName: "Priya Raman" }),
  ];
  assert.deepEqual(ids(searchLibrary(items, "integration")), ["tag"]);
  assert.deepEqual(ids(searchLibrary(items, "priya")), ["author"]);
});
