// Run after `npm run build` (vite build + generate-static-fallbacks).
// Every public page must ship its real <main> in the HTML for crawlers that
// don't run JavaScript, and that content must match what the app renders.
// CHROME_BIN may point at a local Chromium if Playwright's own isn't installed.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const routes = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (entry.name === "index.html") {
      const html = await readFile(full, "utf8");
      if (html.includes("data-initial-family-main")) routes.push("/" + path.relative("dist", path.dirname(full)).replace(/\\/g, "/"));
    }
  }
}
await walk("dist");
if ((await readFile("dist/index.html", "utf8")).includes("data-initial-family-main")) routes.push("/");
const routesWithPrefix = routes.map(r => r.replace(/\/$/, "") || "/").sort();
assert.ok(routesWithPrefix.length >= 150, `expected most public pages pre-rendered, got ${routesWithPrefix.length}`);
for (const must of ["/", "/oregon", "/washington", "/california", "/idaho", "/nevada", "/arizona", "/utah", "/colorado", "/es", "/contact", "/book"]) {
  assert.ok(routesWithPrefix.includes(must), `${must} must ship its content in the HTML`);
}

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ["--no-sandbox"] });
const norm = s => s.replace(/\s+/g, " ").trim();
const problems = [];
try {
  const raw = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
  const live = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "America/Los_Angeles" });
  for (const ctx of [raw, live]) await ctx.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  const rawPage = await raw.newPage(), livePage = await live.newPage();
  // Live widgets (booking calendar, podcast feed, review form) are marked
  // data-live-region: their state legitimately differs once the app runs.
  const read = page => page.evaluate(() => {
    const original = document.querySelector("#root main");
    if (!original) return null;
    const words = original.textContent.replace(/\s+/g, " ").trim().split(" ").length;
    const main = original.cloneNode(true);
    main.querySelectorAll("[data-live-region]").forEach(n => n.remove());
    return { words, h1: main.querySelector("h1")?.textContent ?? null, text: main.textContent, links: [...main.querySelectorAll("a[href]")].map(a => a.getAttribute("href")) };
  });
  for (const route of routesWithPrefix) {
    await rawPage.goto(origin + route, { waitUntil: "domcontentloaded" });
    const a = await read(rawPage);
    await livePage.goto(origin + route, { waitUntil: "networkidle" });
    await livePage.locator("#root main:not([data-initial-family-main]) h1").first().waitFor({ timeout: 15000 }).catch(() => {});
    const b = await read(livePage);
    if (!a || !a.h1) { problems.push(`${route}: no <main>/<h1> in raw HTML`); continue; }
    if (a.words < 100) problems.push(`${route}: only ${a.words} words in raw HTML`);
    if (!b) { problems.push(`${route}: app rendered no <main>`); continue; }
    if (norm(a.h1) !== norm(b.h1 ?? "")) problems.push(`${route}: H1 differs (raw "${norm(a.h1)}" vs app "${norm(b.h1 ?? "")}")`);
    if (norm(a.text) !== norm(b.text)) {
      const x = norm(a.text).split(" "), y = norm(b.text).split(" ");
      let i = 0; while (i < x.length && x[i] === y[i]) i++;
      problems.push(`${route}: text differs at word ${i}: raw "…${x.slice(i, i + 8).join(" ")}" vs app "…${y.slice(i, i + 8).join(" ")}"`);
    }
    if (JSON.stringify(a.links) !== JSON.stringify(b.links)) problems.push(`${route}: links differ`);
  }
} finally { await browser.close(); await new Promise(done => server.httpServer.close(done)); }
if (problems.length) { console.log(problems.join("\n")); }
assert.equal(problems.length, 0, `${problems.length} pre-rendered page(s) differ from the app`);
console.log(`PASS ${routesWithPrefix.length} pre-rendered pages match the app (raw HTML vs JavaScript)`);
