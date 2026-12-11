# Brand Context — goodfolk
<!-- This file is .agents/brand.md. Every design skill reads it first. Update it whenever a project establishes something new. -->

*Last updated: 2026-12-11*
*Sources ingested: the goodfolk app (stock shadcn base-nova theme, no brand), the v1 spec, and screenshots of six competitor homepages in `.agents/assets/landscape/`*

## Brand at a Glance
**Name:** goodfolk (lowercase, one word)
**Name usability:** Passes the radio test (two plain English words, said as written) and the mouth test. One risk: people may write "Good Folk", "GoodFolks" or "goodfolks". Pick one written form and hold it.
**One-liner:** Your team shares the company's story from their own LinkedIn and X accounts, in their own words.
**Category:** Employee advocacy / employee-generated content (EGC) software, for teams of 5 to 200. It's source-available and self-hostable, with AI post ideas and an inspiration feed.
**REO depth:** Revolution, the default for a brand that doesn't exist yet. The app runs on the stock shadcn theme, so there's no equity to keep. Only the name is fixed.

## Competitive Visual Landscape
**Direct set (to confirm):** EveryoneSocial, DSMN8, GaggleAMP, Clearview Social, Sociabble (now Poppulo).
**Secondary:** Taplio (AI LinkedIn writing, overlaps on post ideas); Hootsuite Amplify and Sprout Social Employee Advocacy (add-ons to big suites); Haiilo (blocked our crawler).
**Board:** `.agents/assets/landscape/landscape.jpg`

**The lane they all share:** white or pale-lavender pages, a geometric grotesk headline, one saturated button color (blue or violet for EveryoneSocial, Taplio and Poppulo; orange for DSMN8 and GaggleAMP; magenta for Clearview), stock photos of a smiling professional with a laptop, floating fake LinkedIn-post cards, and a "#1 rated" badge over a customer logo wall. Every one of them talks to the buyer about reach, ROI and "activating" employees. None of them looks like it was made by people.

**Unclaimed territory:** warmth that isn't the AI-startup cream-and-serif default; anything that looks hand-made or human; the employee's point of view (not the marketer's); and a non-blue, non-orange color world.

## Emotional Target (Big Three)
1. **Handled.** The week is already packed, like a lunch someone made you. Nothing ever opens on a blank box.
2. **Game on, friendly.** Pub-quiz rivalry, not a sales floor: everyone sees the score and the gap, and losing is still fun.
3. **Sounds like me.** Human, hand-made, a little imperfect; the opposite of brand-approved copy.

## Muses
| Muse | What we steal (the visual cue) |
|------|-------------------------------|
| County fair prize ribbons | Pleated satin rosettes, pinked tails, gold-foil "1st" lettering |
| Pub quiz / bowling league scoresheets | Chalk standings, pencil tally marks in fives, chunky condensed numerals |
| Risograph zines and folk handbills | Two spot inks out of register, grain, hand lettering, uncoated paper |
| The Sunday meal-prep spread | Everything portioned and labelled for the week (a metaphor for the weekly plan) |

**Concept directions:** County Fair, League Night, Folk Press. **Picked: Folk Press, revised. Approved 2026-12-11.** Boards: https://ampcode.com/artifacts/visuals/goodfolk-creative-directions-10248fe1-7dce-43f0-ad15-7812c2162658

**Founder constraints on the pick:**
- Green, yellow, and red are reserved for actions and status (go / heads up / stop). No brand element uses them.
- Not too whimsical: near-straight cards, no doodles or stickers; hand-made marks limited to ink misregistration and one underline.

**Revised proposal:** paper #F2EEE5, press navy #1F2A44 (text, ink), overprint aqua #86C5D4 (texture and misregistration only, never interactive), overprint #2F5C73. Actions: green #1F9D55, yellow #E8A90C, red #CF3A2E. Type: Archivo Expanded 800 (headlines), Archivo Condensed 800 (scores), Atkinson Hyperlegible 400/700 (body). All three are OFL; confirm at the source before shipping.

## Audience
**Primary:** the marketing lead or founder at a 5 to 200 person company who wants the team posting every week without writing every word.
**The emotional center:** the reluctant sharer, a practitioner whose real job is client work, often with zero followers, for whom posting is daunting extra effort. First customer: Conversion Factory.
The buyer runs a *program* (incentives, monthly competitions, per-person analytics); the sharer needs it to take 30 to 60 minutes a week.

## Visual System
Full spec and rationale in `.agents/design.md`.

### Color
| Role | Color | Value |
|------|-------|-------|
| Background | Paper | #F2EEE5 |
| Text, ink | Press navy | #1F2A44 |
| Texture only | Overprint aqua | #86C5D4 |
| Deep accent | Overprint | #2F5C73 |
| Action: go | Green | #1F9D55 |
| Action: heads up | Yellow | #E8A90C |
| Action: stop | Red | #CF3A2E |
**Action-color protection:** green, yellow, and red mean go, heads up, and stop, and appear nowhere else (not in the logo, illustration, or decoration). Aqua is never interactive.

### Typography
| Role | Typeface | Weights | Style rules |
|------|----------|---------|-------------|
| Display | Archivo Expanded (wdth 125) | 800 | Tight tracking, sentence case |
| Scores | Archivo Condensed (wdth 62) | 700–800 | Numerals and day labels |
| Body | Atkinson Hyperlegible | 400, 700 | All reading text |
**Prohibited:** Bowlby One and other novelty display faces; the house-banned faces.

### Pattern & Texture
Ink misregistration on headlines (aqua layer offset 3–4px), aqua halftone bands that fade out, fine paper grain on brand surfaces only, at most one hand-drawn aqua underline per surface.

### Iconography
3px navy stroke, round caps, 48 grid; aqua offset copy on brand surfaces only.

### Photography
Grayscale, printed in our inks over aqua. No stock professionals.

## Logo
**Mark:** "Quoted folk", two identical opening quote marks that are also two people: a round head over a comma-shaped body. Your people, in their own words.
**Locked assets:** `.agents/assets/logo/`
- `logo-lockup.svg` (primary, navy) · `logo-lockup-inverse.svg` (paper, for navy grounds) · `-black` · `-white` · `-gray`
- `logo-icon.svg` (mark alone) · `logo-icon-inverse.svg` · `-black` · `-white`
- `avatar.svg` (paper mark on a navy square; crop to a circle) · `app-icon.svg` (rounded square) · `favicon.svg`
- `raster/`: PNG of every file (lockups 2000px wide, icons 1024px), JPEGs of the primary set, `favicon-16/32/48/180/192/512.png`, `favicon.ico`
**Lockup:** the mark's height equals the wordmark's ascender height, the mark sits on the baseline, and the gap is 31% of the mark's width. Wordmark: Archivo Expanded 800, tracked -2%, outlined to paths (no font dependency).
**Clear space:** at least the height of one quote head on every side.
**Minimum size:** lockup 96px wide on screen, 20mm in print; icon 16px.
**Colors:** navy #1F2A44, or paper #F2EEE5 on navy; black, white, or gray #6B7286 where color isn't possible. Never green, yellow, red, or aqua.
**Misuse:** never recolor, crop, box, stretch, re-space, rebuild the lockup, re-typeset the wordmark, add effects or misregistration to the mark, or add a tagline to the lockup. Place the file; don't redraw it.
**SAD verdict (2026-12-11):** Simple: pass (one construction from 16px up, works in one color). Appropriate: pass ("sounds like me" through the quote, "folk" through the two people; calm, not cute). Distinct, shelf: pass against EveryoneSocial, DSMN8, GaggleAMP, Clearview Social, Poppulo, and Taplio. Distinct, lookalike sweep: **unassessed** (Google Lens, Pinterest visual search, and WIPO image search not run). Run it before printing anything, and have counsel search before registering the mark.


## Voice
**Tone:** a good league coach: warm, plain-spoken, a bit cheeky, keeps score out loud and fairly. Never growth-hacker, never sales-manager.
**Personality:** encouraging, playful, practical, fair.

## Fixed Core vs. Flexible Range
**Fixed core:** lowercase goodfolk; the Big Three; a friendly scoreboard that never shames the bottom of the table; one hand-made element on every surface; nothing opens blank.
**Flexible range:** each competition season gets its own ribbon color and theme; wins and month-end results can go loud; working surfaces (composer, schedule) stay calm.
**A flex is legitimate when:** it still produces the Emotional Target above, even if it drops the everyday type/color/layout.

## In Use
- The goodfolk web app (Next.js, shadcn/ui on Base UI, Tailwind v4 tokens in `src/app/globals.css`)

## Toolkit
**Tier:** 2, a generator connected to the agent
**Connected to the agent:** Amp Painter (image generation and editing, PNG or SVG); Treg image generation (Gemini Image, GPT Image, Seedream) through Executor
**Generators the operator runs by hand:** *(not asked yet)*
**Design canvas:** none detected
**Last confirmed:** 2026-12-11
