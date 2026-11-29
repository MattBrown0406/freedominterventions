import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server.js";
import { Route, Routes } from "react-router-dom";
import helmet from "react-helmet";
import { createServer } from "vite";
import { readFile } from "node:fs/promises";
import path from "node:path";

// Only dedicated documents: never install a service answer in the generic SPA shell.
const pages = new Map(Object.entries({
  "/interventionist": "Interventionist", "/oregon": "Oregon", "/washington": "Washington",
  "/portland-oregon": "PortlandOregon", "/seattle-washington": "SeattleWashington",
  "/spokane-washington": "SpokaneWashington", "/family-intervention": "FamilyIntervention",
  "/intervention-cost": "InterventionCost",
}));
const answerPattern = "/intervention-answers/:answerSlug";

export async function renderFamilyPages(root, routes) {
  const manifest = JSON.parse(await readFile(path.join(root, "dist/.vite/manifest.json"), "utf8"));
  const server = await createServer({ root, mode: "production", server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const output = new Map();
  try {
    for (const route of routes) {
      const answer = /^\/intervention-answers\/[a-z0-9-]+$/.test(route);
      if (!answer && !pages.has(route)) continue;
      const { default: Page } = await server.ssrLoadModule(`/src/pages/${answer ? "InterventionAnswerDetail" : pages.get(route)}.tsx`);
      // Previous SSR helpers also use Helmet's server singleton. Drain it before each route.
      helmet.Helmet.renderStatic();
      const el = React.createElement;
      const rendered = renderToStaticMarkup(el(StaticRouter, { location: route },
        el(Routes, null, el(Route, { path: answer ? answerPattern : route, element: el(Page) }))));
      const scripts = helmet.Helmet.renderStatic().script.toString();
      const mains = rendered.match(/<main\b[^>]*>[\s\S]*?<\/main>/g) ?? [];
      if (mains.length !== 1 || !mains[0].includes("<h1") || /Answer not found/i.test(mains[0])) throw new Error(`Missing page: ${route}`);
      const main = mains[0].replace(/\/src\/assets\/[^"'()\s<>]+/g, url => {
        const asset = manifest[url.slice(1)];
        if (!asset) throw new Error(`Missing client asset for ${route}: ${url}`);
        return `/${asset.file}`;
      }).replace("<main ", '<main data-initial-family-main="" ');
      output.set(route, { main, scripts });
    }
  } finally { await server.close(); }
  return output;
}

export function installFamilyPage(html, { main, scripts }) {
  if (!html.includes('<div id="root"></div>')) throw new Error("Expected pristine root");
  return html.replace('<div id="root"></div>', () => `<div id="root">${main}</div>`)
    .replace(/(<body\b[^>]*>[\s\S]*?)<noscript>[\s\S]*?<\/noscript>/, "$1")
    .replace("</head>", () => `${scripts}</head>`);
}
