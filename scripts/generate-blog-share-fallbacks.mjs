import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { fitSeoDescription, markHelmetManagedTags } from "./helmet-markup.mjs";
import { canonicalRouteAliases } from "./seo-routes.mjs";
import { recordBuildWarning } from "./build-warnings.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");
const distDir = path.join(root, "dist");
const indexFile = path.join(distDir, "index.html");
// Pristine Vite shell snapshotted by generate-static-fallbacks.mjs before it
// rewrites dist/index.html with the home page fallback.
const spaShellFile = path.join(distDir, "spa-shell.html");
const envFile = path.join(root, ".env");
const BASE_URL = "https://freedominterventions.com";

const gscMetadataOverrides = {
  "why-professional-interventions-work": {
    title: "Professional Interventions: Why They Work | Freedom Interventions",
    description:
      "Learn how professional interventions align families, prepare treatment, reduce conflict, and create a clear next step when a loved one refuses help.",
  },
};

const escapeHtml = (value = "") =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const loadEnv = async () => {
  const env = {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  };

  if (existsSync(envFile)) {
    const raw = await readFile(envFile, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const index = trimmed.indexOf("=");
      if (index === -1) continue;
      const key = trimmed.slice(0, index).trim();
      let value = trimmed.slice(index + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      env[key] = env[key] || value;
    }
  }

  return env;
};

const absoluteUrl = (value, fallback = `${BASE_URL}/og-share.jpg`) => {
  if (!value) return fallback;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/")) return `${BASE_URL}${value}`;
  return `${BASE_URL}/${value}`;
};

const imageType = (url) => {
  const clean = url.split("?")[0].toLowerCase();
  if (clean.endsWith(".png")) return "image/png";
  if (clean.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
};

// Attribute-tolerant: also matches tags carrying data-react-helmet or other attributes.
const stripManagedHeadTags = (html) =>
  html
    .replace(/[ \t]*<meta\b[^>]*\bname="(?:description|robots|title)"[^>]*>\n?/gi, "")
    .replace(/[ \t]*<link\b[^>]*\brel="canonical"[^>]*>\n?/gi, "")
    .replace(/[ \t]*<meta\b[^>]*\bproperty="(?:og|article):[^"]+"[^>]*>\n?/gi, "")
    .replace(/[ \t]*<meta\b[^>]*\bname="twitter:[^"]+"[^>]*>\n?/gi, "");

const toPlainText = (value = "") => String(value)
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/gi, " ")
  .replace(/&amp;/gi, "&")
  .replace(/\s+/g, " ")
  .trim();

// --- Visible article HTML for crawlers that don't run JavaScript -------------
// Mirrors BlogPost.tsx: same content transform (## / ### headings, line breaks,
// legacy phone rewrite) and the same layout classes, inside <main>.
const LEGACY_AREA = ["5", "4", "1"].join("");
const LEGACY_PREFIX = ["6", "6", "8"].join("");
const LEGACY_LINE = ["8", "0", "8", "4"].join("");
const rewriteLegacyFreedomPhone = (html) => html
  .replace(new RegExp(`tel:(?:\\+?1)?[-.]?${LEGACY_AREA}[-.]?${LEGACY_PREFIX}[-.]?${LEGACY_LINE}`, "gi"), "tel:+14582988000")
  .replace(new RegExp(`\\(${LEGACY_AREA}\\)\\s*${LEGACY_PREFIX}-${LEGACY_LINE}`, "g"), "(458) 298-8000")
  .replace(new RegExp(`${LEGACY_AREA}-${LEGACY_PREFIX}-${LEGACY_LINE}`, "g"), "458-298-8000");

// Allowlist sanitizer (no DOM available at build time). Content is admin-authored,
// but only plain formatting tags and safe links/images are kept; everything else
// is reduced to its text. Attributes are re-escaped.
const ALLOWED_TAGS = new Set(["p", "br", "h2", "h3", "h4", "ul", "ol", "li", "strong", "b", "em", "i", "a", "blockquote", "hr", "table", "thead", "tbody", "tr", "th", "td", "img", "span", "div"]);
const VOID_TAGS = new Set(["br", "hr", "img"]);
const safeUrl = (value) => {
  const url = String(value || "").trim();
  return /^(https?:|mailto:|tel:|\/(?!\/)|#)/i.test(url) ? url : null;
};
export const sanitizeArticleHtml = (input) => {
  const html = String(input || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|noscript|template|svg|math|form)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(script|style|iframe|object|embed|noscript|template|svg|math|form|input|button|textarea|select|link|meta|base)\b[^>]*>/gi, "");
  return html.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (tag, rawName, rawAttrs) => {
    const name = rawName.toLowerCase();
    if (!ALLOWED_TAGS.has(name)) return "";
    if (tag.startsWith("</")) return VOID_TAGS.has(name) ? "" : `</${name}>`;
    const attrs = {};
    for (const [, key, , dq, sq, bare] of rawAttrs.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
      attrs[key.toLowerCase()] = dq ?? sq ?? bare ?? "";
    }
    const keep = [];
    if (attrs.class && /^[\w\s:/.[\]-]*$/.test(attrs.class)) keep.push(`class="${escapeHtml(attrs.class)}"`);
    if (name === "a") {
      const href = safeUrl(attrs.href);
      if (href) keep.push(`href="${escapeHtml(href)}"`);
      if (/^https?:/i.test(href || "") && !/^https?:\/\/(www\.)?freedominterventions\.com/i.test(href)) keep.push('rel="noopener noreferrer"');
    }
    if (name === "img") {
      const src = safeUrl(attrs.src);
      if (!src) return "";
      keep.push(`src="${escapeHtml(src)}"`, `alt="${escapeHtml(attrs.alt || "")}"`, 'loading="lazy"');
    }
    return `<${name}${keep.length ? " " + keep.join(" ") : ""}>`;
  });
};
const articleBodyHtml = (content) => sanitizeArticleHtml(
  rewriteLegacyFreedomPhone(String(content || ""))
    .replace(/^## (.+)$/gm, '<h2 class="font-serif text-2xl md:text-3xl font-bold text-foreground mt-10 mb-1">$1</h2>')
    .replace(/^### (.+)$/gm, '<h3 class="font-serif text-xl md:text-2xl font-semibold text-foreground mt-8 mb-1">$1</h3>')
    .replace(/\n/g, "<br />"),
);
const formatDate = (value) => value
  ? new Date(value).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/Los_Angeles" })
  : "";
const articleMainHtml = ({ post, title, imageUrl }) => {
  const published = post.published_at || post.created_at;
  const updated = post.updated_at && post.updated_at !== post.published_at ? post.updated_at : null;
  return `<main id="main-content" data-initial-blog-main="">
      <section class="relative pt-32 pb-16 bg-card"><div class="container px-6"><div class="max-w-3xl mx-auto">
        <a href="/blog" class="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors mb-6">Back to Blog</a>
        <h1 class="font-serif text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-6 leading-tight">${escapeHtml(title)}</h1>
        <div class="flex flex-wrap items-center gap-4 text-muted-foreground mb-6">
          <span>By <a href="/interventionist" class="font-medium text-foreground hover:text-primary">Matt Brown</a>, Certified Intervention Professional</span>
          ${published ? `<time datetime="${escapeHtml(published)}">${escapeHtml(formatDate(published))}</time>` : ""}
          ${updated ? `<span>Updated <time datetime="${escapeHtml(updated)}">${escapeHtml(formatDate(updated))}</time></span>` : ""}
          ${post.category ? `<span class="inline-block px-3 py-1 text-xs font-medium bg-primary/10 text-primary rounded-full">${escapeHtml(post.category)}</span>` : ""}
        </div>
      </div></div></section>
      ${post.image_url ? `<section class="py-8"><div class="container px-6"><div class="max-w-4xl mx-auto"><img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(post.title)}" class="w-full h-auto rounded-2xl shadow-lg aspect-video" width="1344" height="768" fetchpriority="high"></div></div></section>` : ""}
      <section class="py-12 md:py-16"><div class="container px-6">
        <article class="max-w-3xl mx-auto prose prose-lg prose-slate dark:prose-invert">
          <div class="text-foreground leading-relaxed">${articleBodyHtml(post.content)}</div>
        </article>
        <aside class="max-w-3xl mx-auto mt-12 rounded-2xl border border-primary/20 bg-primary/5 p-6">
          <h2 class="font-serif text-2xl font-bold text-foreground mb-3">Talk with Matt Brown about your family's next step</h2>
          <p class="text-muted-foreground mb-4">Matt Brown is a Certified Intervention Professional based in Oregon who helps families across the western United States plan interventions, treatment, and boundaries. Consultations are free and confidential.</p>
          <p><a href="tel:+14582988000" class="font-semibold text-primary">Call (458) 298-8000</a> · <a href="/book-intervention-consultation?type=consultation#booking" class="font-semibold text-primary">Book a free consultation</a></p>
        </aside>
      </div></section>
    </main>`;
};
// Install the article into the empty app root and drop the duplicate body
// noscript summary (the head's font <noscript> is untouched).
const installArticle = (html, main) => {
  if (!html.includes('<div id="root"></div>')) throw new Error("Expected the pristine app root in the blog template");
  return html.replace('<div id="root"></div>', () => `<div id="root">${main}</div>`)
    .replace(/(<body\b[^>]*>[\s\S]*?)<noscript>[\s\S]*?<\/noscript>/, "$1");
};

const fallbackHtml = ({ title, excerpt, content, imageUrl, canonical }) => `
      <div style="max-width: 800px; margin: 0 auto; padding: 20px; font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <h1 style="color: #1a365d; margin-bottom: 20px;">${escapeHtml(title)}</h1>
        <img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(title)}" style="max-width: 100%; height: auto; border-radius: 12px; margin-bottom: 20px;">
        <p>${escapeHtml(excerpt)}</p>
        <article><p>${escapeHtml(toPlainText(content))}</p></article>
        <p><a href="${escapeHtml(canonical)}" style="color: #2c5282;">Read this article on Freedom Interventions</a></p>
        <div style="background: #f7fafc; padding: 20px; margin: 20px 0; border-left: 4px solid #2c5282;">
          <p><strong>Phone:</strong> <a href="tel:+14582988000" style="color: #2c5282;">(458) 298-8000</a></p>
          <p><strong>Email:</strong> <a href="mailto:matt@freedominterventions.com" style="color: #2c5282;">matt@freedominterventions.com</a></p>
        </div>
      </div>
`;

// Target the body content fallback, not the font-stylesheet <noscript> in <head>
// (same selector as generate-static-fallbacks.mjs).
const replaceNoscript = (html, metadata) =>
  html.replace(
    /<noscript>\s*<div style="max-width:[\s\S]*?<\/div>\s*<\/noscript>/,
    `<noscript>${fallbackHtml(metadata)}    </noscript>`,
  );

const upsertHead = (html, post) => {
  const route = `/blog/${post.slug}`;
  const canonical = `${BASE_URL}${canonicalRouteAliases.get(route) ?? route}`;
  const imageUrl = absoluteUrl(post.image_url);
  const metadataOverride = gscMetadataOverrides[post.slug];
  const rawTitle = metadataOverride?.title || post.title;
  const rawDescription = metadataOverride?.description || post.excerpt || "";
  const title = rawTitle.includes("Freedom Interventions") ? rawTitle : `${rawTitle} | Freedom Interventions`;
  const description = fitSeoDescription(rawDescription);
  const published = post.published_at || post.created_at;
  const modified = post.updated_at || published;
  const articleSchema = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: rawTitle,
    description,
    image: imageUrl,
    datePublished: published,
    dateModified: modified,
    mainEntityOfPage: canonical,
    author: { "@type": "Person", "@id": `${BASE_URL}/#matt-brown`, name: "Matt Brown", jobTitle: "Certified Intervention Professional", url: `${BASE_URL}/interventionist` },
    publisher: { "@type": "Organization", name: "Freedom Interventions", url: BASE_URL },
  }).replaceAll("<", "\\u003c");

  const tags = [
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">`,
    `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(canonical)}">`,
    `<meta property="og:site_name" content="Freedom Interventions">`,
    `<meta property="og:locale" content="en_US">`,
    `<meta property="og:image" content="${escapeHtml(imageUrl)}">`,
    `<meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}">`,
    `<meta property="og:image:type" content="${imageType(imageUrl)}">`,
    `<meta property="og:image:alt" content="${escapeHtml(rawTitle)}">`,
    published ? `<meta property="article:published_time" content="${escapeHtml(published)}">` : "",
    modified ? `<meta property="article:modified_time" content="${escapeHtml(modified)}">` : "",
    post.category ? `<meta property="article:section" content="${escapeHtml(post.category)}">` : "",
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(description)}">`,
    `<meta name="twitter:image" content="${escapeHtml(imageUrl)}">`,
    `<meta name="twitter:image:alt" content="${escapeHtml(rawTitle)}">`,
    `<meta name="twitter:site" content="@freedominterventions">`,
    `<script type="application/ld+json">${articleSchema}</script>`,
  ].filter(Boolean).join("\n    ");

  const withCleanHead = stripManagedHeadTags(html).replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  const withHead = withCleanHead.replace("</title>", `</title>\n    ${tags}`);
  return installArticle(withHead, articleMainHtml({ post, title: rawTitle, imageUrl }));
};

const outputPaths = (slug) => [
  path.join(distDir, "blog", slug, "index.html"),
  path.join(distDir, "blog", `${slug}.html`),
];

const main = async () => {
  if (!existsSync(indexFile)) throw new Error("dist/index.html not found. Run vite build first.");

  const env = await loadEnv();
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY) {
    recordBuildWarning("blog-share-fallbacks", "SKIPPED: missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY; /blog/<slug> raw HTML falls back to the SPA document.");
    return;
  }

  const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: posts, error } = await supabase
    .from("blog_posts")
    .select("slug, title, excerpt, content, image_url, category, published_at, updated_at, created_at")
    .eq("published", true)
    .order("published_at", { ascending: false });

  if (error) {
    if (process.env.BLOG_SHARE_FALLBACK_STRICT === "true") throw error;
    recordBuildWarning("blog-share-fallbacks", `SKIPPED: Supabase query failed (${error.message || "unknown error"}); /blog/<slug> raw HTML falls back to the SPA document. Set BLOG_SHARE_FALLBACK_STRICT=true to fail instead.`);
    return;
  }

  // Never use dist/index.html once generate-static-fallbacks has rewritten it
  // into the home page; its home canonical/title would leak into every post.
  const template = await readFile(existsSync(spaShellFile) ? spaShellFile : indexFile, "utf8");
  if (/data-react-helmet=|rel="canonical"/i.test(template)) {
    if (process.env.BLOG_SHARE_FALLBACK_STRICT === "true") throw new Error("Blog share fallback template is not the pristine Vite shell.");
    recordBuildWarning("blog-share-fallbacks", "SKIPPED: template is not the pristine Vite shell (dist/spa-shell.html missing?). Run vite build, then generate-static-fallbacks first.");
    return;
  }
  for (const post of posts ?? []) {
    if (!post.slug || !post.title) continue;
    const html = markHelmetManagedTags(upsertHead(template, post));
    for (const destination of outputPaths(post.slug)) {
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, html, "utf8");
    }
  }

  // /blog: replace the loading placeholder with the full article list so
  // crawlers can discover and summarize every post without JavaScript.
  const cards = (posts ?? []).filter(post => post.slug && post.title);
  const publishedRoutes = new Set(cards.map(post => `/blog/${post.slug}`));
  // Keep every legacy document above, but avoid duplicate cards for redirects.
  const listed = cards.filter(post => !publishedRoutes.has(canonicalRouteAliases.get(`/blog/${post.slug}`)));
  const listHtml = `<h2 class="font-serif text-2xl md:text-3xl font-bold text-foreground mb-6">All articles (${listed.length})</h2>
            <ul class="grid gap-4 sm:grid-cols-2">${listed.map(post => `
              <li class="rounded-2xl border border-border bg-card p-5"><a href="/blog/${escapeHtml(post.slug)}" class="font-serif text-lg font-bold text-foreground hover:text-primary">${escapeHtml(post.title)}</a>${post.excerpt ? `<p class="mt-2 text-sm text-muted-foreground">${escapeHtml(post.excerpt)}</p>` : ""}${post.published_at ? `<p class="mt-2 text-xs text-muted-foreground"><time datetime="${escapeHtml(post.published_at)}">${escapeHtml(formatDate(post.published_at))}</time></p>` : ""}</li>`).join("")}
            </ul>`;
  for (const file of [path.join(distDir, "blog", "index.html"), path.join(distDir, "blog.html")]) {
    if (!existsSync(file)) continue;
    const html = await readFile(file, "utf8");
    const updated = html.replace(
      /(<div class="max-w-5xl mx-auto" data-live-region="posts">)[\s\S]*?(<\/div>\s*<\/div>\s*<\/section>)/,
      (_, open, close) => `${open}${listHtml}${close}`,
    );
    if (updated === html) recordBuildWarning("blog-share-fallbacks", "Blog index list not installed: posts placeholder not found in dist/blog/index.html.");
    else await writeFile(file, updated, "utf8");
  }
  console.log(`✅ Blog social share fallbacks generated for ${(posts ?? []).length} articles (+ /blog article list)`);
};

await main();
