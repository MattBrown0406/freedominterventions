// Run after npm run build, against the fallback artifacts (before optional browser prerender).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";

const routeList = ["/interventionist", "/oregon", "/washington", "/portland-oregon", "/seattle-washington", "/spokane-washington", "/family-intervention", "/intervention-cost"];
const answers = await readFile("src/data/interventionAnswers.ts", "utf8");
routeList.push(...Array.from(answers.matchAll(/slug:\s*"([^"]+)"/g), m => `/intervention-answers/${m[1]}`));
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  for (const width of [375, 1280]) {
    const contracts = new Map();
    for (const javaScriptEnabled of [false, true]) {
      const context = await browser.newContext({ javaScriptEnabled, viewport: { width, height: 900 } });
      await context.route("**/*", r => r.request().method() === "GET" && new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
      const page = await context.newPage();
      for (const route of routeList) {
        assert.equal(await readFile(`dist${route}.html`, "utf8"), await readFile(`dist${route}/index.html`, "utf8"));
        await page.goto(origin + route, { waitUntil: "domcontentloaded" });
        await page.locator(javaScriptEnabled ? "#root main:not([data-initial-family-main]) h1" : "#root main h1").waitFor();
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
        if (!javaScriptEnabled) contracts.set(route,c);
        else { const base = contracts.get(route); for (const key of ["h1", "text", "links", "schema"]) assert.deepEqual(c[key],base[key],`${route}: ${key}`); }
      }
      await context.close();
      console.log(`PASS ${routeList.length} routes, ${width}px, JS=${javaScriptEnabled}`);
    }
  }
} finally { await browser.close(); await new Promise(done=>server.httpServer.close(done)); }
