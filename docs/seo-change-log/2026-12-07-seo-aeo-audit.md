# SEO/AEO audit and fixes — 2026-12-07

Status: review branch `seo/aeo-audit`. Publication must be confirmed separately in Lovable (sync, then Share → Publish).

## Why

Goal: rank higher in Google and in AI assistants (ChatGPT, Claude, Gemini, Perplexity) for intervention services in the western US.

## Evidence (before)

Live crawl on 2026-12-07 of all 412 sitemap URLs, fetched as a non-JavaScript crawler (GPTBot user agent):

- 384 of 412 URLs (93%) served no real page content: an empty app root plus a generic ~75-word `<noscript>` summary. Only 32 pages had content (the 8 pinned family pages, 22 answer pages, the full guide, service areas).
- Without content: the home page, `/es`, `/contact`, `/book`, most western state pages (Arizona, California, Idaho, Nevada, Utah, Colorado, Montana, Wyoming, New Mexico, Alaska, Hawaii) and most western city pages.
- All 216 blog posts carried their text only inside `<noscript>`, flattened into one paragraph.
- `llms.txt` / `llms-full.txt`: "all 50 states and Canada", no western focus, "costs vary" instead of published prices, "24/7 availability", no CIP credential or Spanish.
- Crawler-visible titles for city pages came from a generic template and differed from the titles the browser shows.
- 150 of 203 indexable descriptions and 7 titles ended in a baked-in "...".

## Changes (one release, several variables: do not attribute later movement to a single change)

1. **Initial HTML content** — every public page's `<main>` is server-rendered at build time (`scripts/family-page-fallback.mjs`); blog posts ship as real `<article>` HTML; `/blog` lists every post. Test: `scripts/test-static-page-content.mjs` (195 pages; raw HTML matches the app).
2. **Metadata parity** — crawler HTML takes `<title>`/description from the page's own SEOHead render.
3. **Western titles** — 61 western state/city titles: `<State> Interventionist for Drug & Alcohol Addiction`, `<City>, <ST> Drug & Alcohol Interventionist`. Unchanged: Oregon, Washington, Nevada, Alaska (already this style), and cooldown pages `/boise-idaho`, `/interventionist`, `/minneapolis-minnesota`.
4. **Home** — title `Freedom Interventions: Western US Addiction Interventionist` (keeps brand); H1 includes `Addiction interventionist · Oregon & the western US`; new western states directory (13 states, up to 4 cities each).
5. **Descriptions/titles** — sentence-aware fitting (150 → 65 descriptions ending in "..."); western state descriptions name the service.
6. **Accuracy** — "24/7" availability claims replaced by the 4-hour personal reply promise.
7. **Bylines** — blog posts by Matt Brown, Certified Intervention Professional; Article schema author is the `#matt-brown` Person.
8. **Structured data** — western areaServed, Oregon region, languages, prices (offer catalog), Spanish line (disclosed AI assistant), CIP credential, Interventionist Network; city/state schema is a Service of the one Organization; removed self-serving review markup on `/testimonials`.
9. **AI files** — `llms.txt` rebuilt (western-first facts, prices, all western state/city links, answer pages); `llms-full.txt` corrected; `robots.txt` names Claude, Perplexity, Google-Extended, Applebot, Amazonbot, DuckAssist crawlers; hreflang en/es in crawler HTML for `/` and `/es`.

## What to watch (after verified publication)

- Fetch a few pages with JavaScript disabled (or `curl`) and confirm the page text is in the HTML: `/`, `/arizona`, `/phoenix-arizona`, `/es`, a blog post.
- GSC: URL Inspection on `/california`, `/arizona`, `/utah` (previously "discovered, not indexed"); request indexing.
- GSC queries for `interventionist <state>` / `<city> interventionist` / `drug intervention <city>` on western pages: compare 28 complete days after publication against the 28 days before.
- AI answers: ask ChatGPT/Claude/Perplexity "interventionist in Oregon / Arizona / Washington" and "how much does an intervention cost Freedom Interventions" after their crawlers revisit (weeks, not days).

## Cooldowns

Metadata changed today on the 61 western pages, home and `/service-areas`: no further metadata changes there before 2027-01-04 (28 days). The home H1 and directory are body changes: next body change on home not before 2027-02-05 (60 days).
