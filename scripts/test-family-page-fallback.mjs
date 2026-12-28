// Run after npm run build:client && node scripts/generate-static-fallbacks.mjs, before browser prerender.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";
import { answerMetadata } from "./answer-fallback.mjs";

const hub = "/intervention-answers";

const routeList = [hub, "/interventionist", "/oregon", "/washington", "/portland-oregon", "/seattle-washington", "/spokane-washington", "/family-intervention", "/intervention-cost"];
const answers = await readFile("src/data/interventionAnswers.ts", "utf8");
const details = new Map(Array.from(answers.matchAll(/slug:\s*"([^"]+)"/g), m =>
  [`${hub}/${m[1]}`, answerMetadata(answers, m[1])]));
assert.ok(details.size > 0);
routeList.push(...details.keys());
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] });
try {
  for (const width of [375, 1280]) {
    const contracts = new Map();
    for (const javaScriptEnabled of [false, true]) {
      const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: "block", viewport: { width, height: 900 } });
      await context.route("**/*", r => r.request().method() === "GET" && new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
      const page = await context.newPage();
      for (const route of routeList) {
        assert.equal(await readFile(`dist${route}.html`, "utf8"), await readFile(`dist${route}/index.html`, "utf8"));
        await page.goto(origin + route, { waitUntil: "domcontentloaded" });
        await page.locator(javaScriptEnabled ? "#root main:not([data-initial-family-main]) h1" : "#root main[data-initial-family-main] h1").waitFor();
        const c = await page.evaluate(() => {
          const main = document.querySelector("#root main");
          return {h1: main.querySelector("h1").textContent, text: main.textContent.replace(/\s+/g, " ").trim(),
            links: Array.from(main.querySelectorAll("a"), a => a.getAttribute("href")),
            schema: Array.from(document.querySelectorAll('script[type="application/ld+json"]'), s => JSON.parse(s.textContent)).map(item=>JSON.stringify(item)).sort(),
            canonical: Array.from(document.querySelectorAll('link[rel="canonical"]'), n => n.href), title: document.title};
        });
        assert.deepEqual(c.canonical, ["https://freedominterventions.com"+route]);
        assert.ok(c.text.split(" ").length > 175 && !c.text.includes("direct revenue-path"), route);
        assert.ok(c.links.some(h=>h.startsWith("tel:")), route);
        if (route === "/interventionist") assert.equal(c.title, "Oregon Interventionist Matt Brown | Freedom Interventions");
        if (route.includes("/intervention-answers/")) assert.ok(c.text.includes("Talk with Matt about whether an intervention fits"));
        if (route === hub || details.has(route)) {
          const schema = c.schema.map(s => JSON.parse(s));
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, route);
          if (route === hub) {
            for (const [path, { heading, body }] of details) {
              const card = page.locator(`main a[href="${path}"]:has(h3)`);
              const text = await card.innerText();
              assert.ok(text.includes(heading) && text.includes(body), path);
            }
            const faq = schema.find(item => item["@type"] === "FAQPage");
            assert.deepEqual(faq.mainEntity.map(q => [q.name, q.acceptedAnswer.text]),
              [...details.values()].slice(0, 8).map(d => [d.heading, d.body]));
            const search = page.locator("#intervention-answer-search");
            const categories = page.locator('main section:has(#intervention-answer-search) button[type="button"]');
            assert.equal(await search.isEnabled(), javaScriptEnabled, "Search needs client handlers");
            assert.ok(await categories.count() > 1);
            assert.ok(await categories.evaluateAll((nodes, enabled) => nodes.every(n => n.matches(":enabled") === enabled), javaScriptEnabled));
            if (javaScriptEnabled) {
              const cards = page.locator('main a[href^="/intervention-answers/"]:has(h3)');
              await search.fill("zzzzzzzz");
              assert.equal(await cards.count(), 0);
              await search.fill("");
              assert.equal(await cards.count(), details.size);
              await categories.nth(1).click();
              const count = await cards.count();
              assert.ok(count > 0 && count < details.size);
            }
          } else {
            const { heading, body } = details.get(route);
            const article = schema.find(item => item["@type"] === "Article");
            assert.equal(c.h1, heading);
            assert.ok((await page.locator("main").innerText()).includes(body) && c.links.includes(hub), route);
            assert.deepEqual([article.headline, article.articleBody, article.url], [heading, body, c.canonical[0]]);
          }
        }
        if (!javaScriptEnabled) contracts.set(route,c);
        else { const base = contracts.get(route); for (const key of ["h1", "text", "links", "schema", "title"]) assert.deepEqual(c[key],base[key],`${route}: ${key}`); }
      }
      await context.close();
      console.log(`PASS ${routeList.length} routes, ${width}px, JS=${javaScriptEnabled}`);
    }
  }
} finally { await browser.close(); await new Promise(done=>server.httpServer.close(done)); }
