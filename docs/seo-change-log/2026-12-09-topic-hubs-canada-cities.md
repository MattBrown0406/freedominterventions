# Topic hubs, Western Canada and large-city pages — 2026-12-09

Status: review branch `seo/aeo-audit-2`. Publication must be confirmed separately in Lovable (sync, then Share → Publish).

## Why

Goal: front-page rankings for addiction, alcoholism, intervention and family-support searches in the western US, Western Canada and large US cities.

## Evidence (before)

- The 2026-12-07 release is live: on 2026-12-09, a GPTBot fetch of `/`, `/arizona`, `/phoenix-arizona`, `/es` and `/blog` returned server-rendered page content and the new titles.
- No pages targeted the core topic searches by name: "alcohol intervention", "alcoholism intervention", "drug intervention", "fentanyl intervention", "family support for addiction". The only topic page was `/family-intervention`.
- Western Canada had four generic province pages titled "Addiction Intervention Services in <Province>" and no city pages: no Vancouver, Calgary, Edmonton, Victoria, Kelowna, Saskatoon, Regina or Winnipeg.
- Western US gaps: no San Diego, Inland Empire, Fresno or Palm Springs pages, and no city pages at all for Montana or Wyoming.
- Large US cities without pages: New York City, Atlanta, Boston, Charlotte, Tampa Bay, St. Louis.
- 42 non-western city and state pages still used "Addiction Intervention Services in X" or "X Addiction Intervention Services" titles. The GSC plan (`docs/gsc-impressions-to-clicks-plan.md`) recommends against these.
- Unknown URLs return HTTP 200 with the home page's HTML and canonical; the Cloudflare worker that would return 404s is not deployed. This was not changed in this release.

## Changes (one release, several variables)

1. **Topic hubs (new)**: `/alcohol-intervention`, `/drug-intervention`, `/family-addiction-support`.
   - Each page has a direct-answer box near the top, signs, the process, safety notes (alcohol and benzodiazepine withdrawal, naloxone), a visible FAQ with matching FAQPage schema, Service, Speakable and Breadcrumb schema, and links to related blog and answer pages.
   - All three are linked from the site-wide nav "Services" menu and the footer.
   - They are in the sitemap at priority 0.9.
2. **City pages (21 new)**, each with a unique local layer: context, situations, communities, care and logistics, 5 FAQs with visible FAQ schema. The pages share a template (`src/components/location/LocalInterventionPage.tsx`, content in `src/data/localPages/`).
   - Western US: San Diego, Riverside / Inland Empire, Fresno, Palm Springs, Billings, Missoula, Cheyenne.
   - Western Canada: Vancouver, Victoria, Kelowna, Calgary, Edmonton, Saskatoon, Regina, Winnipeg.
   - Large US cities: New York City, Atlanta, Boston, Charlotte, Tampa Bay, St. Louis.
3. **Province pages**:
   - All 10 province titles changed to `<Province> Drug & Alcohol Interventionist`.
   - The four western provinces got new descriptions naming their cities; the other six got a shared description pattern.
   - Province pages now list their city pages, and Canadian city pages link back to their province and to neighbouring provinces (`LocationLinks`).
4. **Non-western titles**: 42 city and state titles changed to `<City>, <ST> Drug & Alcohol Interventionist` or `<State> Interventionist for Drug & Alcohol Addiction`.
   - Not changed: pages from the GSC plan (`/fort-worth-texas`, `/north-carolina`, `/south-dakota`, `/iowa`, `/louisiana`, `/michigan`) and the cooldown pages.
5. **Directory and AI files**:
   - `/service-areas` lists the Western Canada city pages, and `src/data/locations.ts` now has `canadianCities`.
   - `llms.txt` and `llms-full.txt` list the hubs, Western Canada and the new city pages.
   - The Cloudflare worker allowlist includes every new route.

## Cooldowns respected

- The home page body (cooldown until 2027-02-05) is unchanged. The western directory on the home page skips cities with `addedIn` until then.
- The site-wide nav and footer gained three links, which also appear on the home page.
- The 61 western pages retitled on 2026-12-07 were not touched.

## What to watch (after verified publication)

- GSC: URL Inspection plus "Request indexing" for `/alcohol-intervention`, `/drug-intervention`, `/family-addiction-support`, `/san-diego-california`, `/vancouver-british-columbia`, `/calgary-alberta`.
- GSC queries containing "alcohol intervention", "drug intervention", "intervention for alcoholic", "family support addiction", "interventionist vancouver/calgary/edmonton", "interventionist san diego": these pages start from zero, so judge them after 8 to 12 weeks, not 28 days.
- For the 42 retitled non-western pages and 10 provinces: compare CTR for 28 complete days after publication against the 28 days before.

## Cooldowns created

- Metadata: no further metadata changes on the pages changed here before 2027-01-06.
- Body: no further body changes on the new pages before 2027-02-07, unless a fact needs correcting.
