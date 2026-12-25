// node --test scripts/article-html.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { articleHtml } from "../src/lib/articleHtml.js";
import { canonicalRouteAliases } from "./seo-routes.mjs";

const oldLine = ["541", "838", "6009"];

test("Markdown becomes article HTML", () => {
  const html = articleHtml("# Title\n\nIntro line\nsecond line\n\n## Why\n\n- **One.** Text\n- Two\n  - Nested\n\n1. First\n\n2. Second\n\n---\n\n*Soft* and [a link](https://example.org/a).");
  assert.equal(html, [
    "<p>Intro line<br />second line</p>",
    "<h2>Why</h2>",
    "<ul><li><strong>One.</strong> Text</li><li>Two<ul><li>Nested</li></ul></li></ul>",
    "<ol><li>First</li><li>Second</li></ol>",
    "<hr />",
    '<p><em>Soft</em> and <a href="https://example.org/a">a link</a>.</p>',
  ].join("\n"));
});

test("HTML posts pass through without extra line breaks", () => {
  const html = "<p>One</p>\n<ul>\n<li>Two</li>\n</ul>\n\n<h2>Three</h2>";
  assert.equal(articleHtml(html), "<p>One</p>\n<ul>\n<li>Two</li>\n</ul>\n<h2>Three</h2>");
});

test("retired phone numbers and SQL apostrophes are corrected", () => {
  const call = '<a href="tel:+14582988000">';
  assert.equal(articleHtml(`Don''t wait. Call ${oldLine.join("-")}.`), `<p>Don't wait. Call ${call}458-298-8000</a>.</p>`);
  assert.equal(articleHtml(`Call (541) ${oldLine.slice(1).join("-")}`), `<p>Call ${call}(458) 298-8000</a></p>`);
  assert.equal(articleHtml(`<p><a href="tel:${oldLine.join("")}">Call ${oldLine.join("-")}</a></p>`), `<p>${call}Call 458-298-8000</a></p>`);
});

test("typed dashes inside a sentence become a dash; dividers and tables stay", () => {
  assert.equal(articleHtml("yes --- and no -- really"), "<p>yes — and no — really</p>");
  assert.equal(articleHtml("a\n\n---\n\nb"), "<p>a</p>\n<hr />\n<p>b</p>");
  assert.equal(articleHtml("well-known 7-OH"), "<p>well-known 7-OH</p>");
});

test("unsafe link schemes stay plain text", () => {
  assert.doesNotMatch(articleHtml("[x](javascript:alert(1))"), /<a/);
});

test("links to retired slugs go straight to the current article", () => {
  assert.match(articleHtml("[x](/blog/old)", { old: "new" }), /href="\/blog\/new"/);
  assert.match(articleHtml("[x](/blog/constructor)", {}), /href="\/blog\/constructor"/);
});

test("the three redirect lists agree", () => {
  const source = readFileSync(new URL("../src/lib/legacyRedirects.ts", import.meta.url), "utf8");
  const [pages, posts] = source.split("legacyBlogSlugRedirects");
  const pairs = (text) => [...text.matchAll(/^\s+"?([\w/-]+)"?:\s*"([^"]+)"/gm)].map(([, from, to]) => [from, to]);
  const app = new Map([...pairs(pages), ...pairs(posts).map(([from, to]) => [`/blog/${from}`, `/blog/${to}`])]);
  assert.ok(app.size > 40);
  for (const [from, to] of app) assert.equal(canonicalRouteAliases.get(from), to, from);
  for (const [from, to] of canonicalRouteAliases) if (from.startsWith("/blog/")) assert.equal(app.get(from), to, from);
  const worker = readFileSync(new URL("../cloudflare-worker/og-worker.js", import.meta.url), "utf8");
  for (const [from, to] of canonicalRouteAliases) assert.ok(worker.includes(`['${from}', '${to}']`), `worker is missing ${from}`);
  for (const [, to] of app) assert.ok(!app.has(to), `${to} redirects again`);
});
