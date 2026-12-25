// Turns a blog post's stored text into article HTML. Posts are written either as HTML or
// as light Markdown, sometimes both. Plain JavaScript with no DOM, because the browser
// (BlogPost.tsx) and the build (scripts/generate-blog-share-fallbacks.mjs) must produce
// the same article. The caller sanitizes the result.

const PHONE_DISPLAY = "458-298-8000";
const PHONE_DISPLAY_PARENS = "(458) 298-8000";
const PHONE_HREF = "tel:+14582988000";

// Two retired numbers still sit in older posts; calls belong on the main line.
const OLD_LINE = "541[-. )]*(?:668[-. ]?8084|838[-. ]?6009)";
const OLD_TEL = new RegExp(`tel:\\+?1?[-. (]*${OLD_LINE}`, "gi");
const OLD_PARENS = new RegExp(`\\(${OLD_LINE}`, "g");
const OLD_PLAIN = new RegExp(OLD_LINE, "g");
const OUR_PHONE = /<a\b[\s\S]*?<\/a>|<[^>]+>|\(458\) 298-8000|458-298-8000/gi;

const BLOCK_TAGS = "p|div|h[1-6]|ul|ol|li|table|thead|tbody|tr|th|td|blockquote|hr|section|figure|img";
const STARTS_WITH_BLOCK = new RegExp(`^</?(?:${BLOCK_TAGS})\\b`, "i");
const CONTAINER_OPEN = /<(?:p|div|h[1-6]|ul|ol|li|table|blockquote|section|figure)\b[^>]*>/gi;
const CONTAINER_CLOSE = /<\/(?:p|div|h[1-6]|ul|ol|li|table|blockquote|section|figure)>/gi;
const count = (text, pattern) => (text.match(pattern) || []).length;

const inline = (text) => text
  .replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|\/|tel:|mailto:)[^)\s]*)\)/gi, (_, label, url) => `<a href="${url.replace(/"/g, "%22")}">${label}</a>`)
  .replace(/\*\*(\S(?:[\s\S]*?\S)?)\*\*/g, "<strong>$1</strong>")
  .replace(/(^|[\s(>"“])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?=$|[\s).,;:!?<"”])/gm, "$1<em>$2</em>");

const linkPhoneNumbers = (html) => html.replace(OUR_PHONE, (match) =>
  match.startsWith("<") ? match : `<a href="${PHONE_HREF}">${match}</a>`);

/**
 * @param {string | null | undefined} content
 * @param {Record<string, string>} [slugRedirects] retired blog slug -> current slug
 */
export function articleHtml(content, slugRedirects = {}) {
  const text = String(content || "")
    .replace(/\r\n?/g, "\n")
    // Some posts were saved with SQL-escaped apostrophes ("don''t").
    .replace(/(\w)''/g, "$1'")
    // A typed "---" inside a sentence is a dash; on its own line it stays a divider.
    .replace(/(\S) ?---? ?(?=[^\s\-|>])/g, (match, before) => /[-|<!]/.test(before) || !/^\S -/.test(match) ? match : `${before} — `)
    .replace(OLD_TEL, PHONE_HREF)
    .replace(OLD_PARENS, PHONE_DISPLAY_PARENS)
    .replace(OLD_PLAIN, PHONE_DISPLAY)
    // The page already shows the title as its only h1.
    .replace(/^\s*# .+\n?/, "");

  const out = [];
  let paragraph = [];
  let list = null; // { tag, start, items: [{ text, children }] }
  let afterBlank = false;
  let rawDepth = 0;

  const flushParagraph = () => {
    if (paragraph.length) out.push(`<p>${inline(paragraph.join("<br />"))}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map(({ text: item, children }) =>
      `<li>${inline(item)}${children.length ? `<ul>${children.map((child) => `<li>${inline(child)}</li>`).join("")}</ul>` : ""}</li>`);
    out.push(`<${list.tag}${list.tag === "ol" && list.start !== 1 ? ` start="${list.start}"` : ""}>${items.join("")}</${list.tag}>`);
    list = null;
  };

  for (const line of text.split("\n")) {
    const trimmed = line.trim();

    // Inside an HTML block that spans several lines: keep it exactly as written.
    if (rawDepth > 0 || STARTS_WITH_BLOCK.test(trimmed)) {
      flushParagraph();
      flushList();
      out.push(inline(line));
      rawDepth = Math.max(0, rawDepth + count(line, CONTAINER_OPEN) - count(line, CONTAINER_CLOSE));
      afterBlank = false;
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      afterBlank = true;
      continue;
    }

    const heading = trimmed.match(/^(#{1,4}) +(.+?)(?: +#+)?$/);
    if (heading) {
      flushParagraph();
      flushList();
      const level = Math.max(2, heading[1].length);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      flushList();
      out.push("<hr />");
    } else {
      const bullet = trimmed.match(/^[-*•] +(.+)$/);
      const numbered = trimmed.match(/^(\d{1,2})[.)] +(.+)$/);
      if (bullet && list && /^\s{2,}/.test(line)) {
        list.items[list.items.length - 1].children.push(bullet[1]);
      } else if (bullet || numbered) {
        flushParagraph();
        const tag = bullet ? "ul" : "ol";
        if (list && list.tag !== tag) flushList();
        list ??= { tag, start: numbered ? Number(numbered[1]) : 1, items: [] };
        list.items.push({ text: bullet ? bullet[1] : numbered[2], children: [] });
      } else if (list && !afterBlank && /^\s{2,}/.test(line)) {
        list.items[list.items.length - 1].text += ` ${trimmed}`;
      } else {
        flushList();
        paragraph.push(trimmed);
      }
    }
    afterBlank = false;
  }
  flushParagraph();
  flushList();

  const html = out.join("\n").replace(
    /href=(["'])(?:https?:\/\/(?:www\.)?freedominterventions\.com)?\/blog\/([a-z0-9-]+)\/?\1/gi,
    (match, quote, slug) => Object.prototype.hasOwnProperty.call(slugRedirects, slug)
      ? `href=${quote}/blog/${slugRedirects[slug]}${quote}` : match,
  );
  return linkPhoneNumbers(html);
}
