import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server.js";
import { Route, Routes } from "react-router-dom";
import helmet from "react-helmet";
import { createServer } from "vite";
import { readFile } from "node:fs/promises";
import path from "node:path";

// Only dedicated documents: never install a service answer in the generic SPA shell.
const answerHub = "/intervention-answers";
const pages = new Map(Object.entries({
  [answerHub]: "InterventionAnswers",
  "/interventionist": "Interventionist", "/oregon": "Oregon", "/washington": "Washington",
  "/portland-oregon": "PortlandOregon", "/seattle-washington": "SeattleWashington",
  "/spokane-washington": "SpokaneWashington", "/family-intervention": "FamilyIntervention",
  "/intervention-cost": "InterventionCost",
}));
const answerPattern = `${answerHub}/:answerSlug`;

// A static search accepts typing but cannot filter, and createRoot discards
// anything typed before mount. Only disable the hub's JS-only filter controls;
// all answer links remain usable and React mounts fresh, enabled controls.
function staticAnswerHub(main) {
  return main.replace(/<section\b[^>]*>[\s\S]*?<\/section>/g, section => {
    if (!section.includes('id="intervention-answer-search"')) return section;
    return section.replace(/<input\b(?=[^>]* id="intervention-answer-search")|<button\b(?=[^>]* type="button")/g,
      tag => `${tag} disabled`);
  });
}

/**
 * Server-render each public route's <main> so crawlers that don't run
 * JavaScript (ChatGPT, Claude, Perplexity, Gemini fetchers) receive the real
 * page, not an empty app shell.
 *
 * - The pinned family pages and answer pages above are strict: if one stops
 *   rendering, the build fails, as before.
 * - Every other public page (`routeFiles`: route -> src/pages file, minus
 *   `skip`) is best-effort: a page that can't render server-side keeps the
 *   generic noscript fallback and is reported in `failures`, so one broken
 *   page never blocks a deploy.
 */
export async function renderFamilyPages(root, routes, { routeFiles = new Map(), skip = new Set() } = {}) {
  const manifest = JSON.parse(await readFile(path.join(root, "dist/.vite/manifest.json"), "utf8"));
  const server = await createServer({ root, mode: "production", server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const output = new Map();
  const failures = [];
  try {
    // Same providers the app wraps every page in (react-query, tooltips).
    const { SsrProviders } = await server.ssrLoadModule("/src/lib/ssrProviders.tsx");
    for (const route of routes) {
      const answer = /^\/intervention-answers\/[a-z0-9-]+$/.test(route);
      const strict = answer || pages.has(route);
      const file = answer ? "/src/pages/InterventionAnswerDetail.tsx"
        : pages.has(route) ? `/src/pages/${pages.get(route)}.tsx`
        : !skip.has(route) && routeFiles.has(route) ? `/${routeFiles.get(route)}` : null;
      if (!file) continue;
      try {
        const { default: Page } = await server.ssrLoadModule(file);
        // Previous SSR helpers also use Helmet's server singleton. Drain it before each route.
        helmet.Helmet.renderStatic();
        const el = React.createElement;
        const rendered = renderToStaticMarkup(
          el(SsrProviders, null,
            el(StaticRouter, { location: route },
              el(Routes, null, el(Route, { path: answer ? answerPattern : route, element: el(Page) })))));
        const head = helmet.Helmet.renderStatic();
        const scripts = head.script.toString();
        // The page's own <title>/description exactly as SEOHead renders them, so the
        // HTML crawlers download always matches what the browser shows.
        const decode = (value) => value.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
        const title = head.title.toString().match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1];
        const description = head.meta.toString().match(/<meta[^>]*name="description"[^>]*content="([^"]*)"/)?.[1];
        const mains = rendered.match(/<main\b[^>]*>[\s\S]*?<\/main>/g) ?? [];
        if (mains.length !== 1 || !mains[0].includes("<h1") || /Answer not found/i.test(mains[0])) throw new Error(`Missing page: ${route}`);
        const main = mains[0].replace(/\/src\/assets\/[^"'()\s<>]+/g, url => {
          const asset = manifest[url.slice(1)];
          if (!asset) throw new Error(`Missing client asset for ${route}: ${url}`);
          return `/${asset.file}`;
        }).replace(/^<main\b/, '<main data-initial-family-main=""');
        output.set(route, { main: route === answerHub ? staticAnswerHub(main) : main, scripts, title: title && decode(title), description: description && decode(description) });
      } catch (error) {
        if (strict) throw error;
        failures.push({ route, error: String(error?.message ?? error).split("\n")[0] });
      }
    }
  } finally { await server.close(); }
  output.failures = failures;
  return output;
}

export function installFamilyPage(html, { main, scripts }) {
  if (!html.includes('<div id="root"></div>')) throw new Error("Expected pristine root");
  return html.replace('<div id="root"></div>', () => `<div id="root">${main}</div>`)
    .replace(/(<body\b[^>]*>[\s\S]*?)<noscript>[\s\S]*?<\/noscript>/, "$1")
    .replace("</head>", () => `${scripts}</head>`);
}
