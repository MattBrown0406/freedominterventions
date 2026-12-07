const BRAND_SUFFIX = " | Freedom Interventions";
// Question titles (answer pages) read badly when cut; Google shortens long
// titles in results itself, so keep a whole question up to this length.
const QUESTION_TITLE_MAX = 80;
// A description cut at a sentence end must still carry this much text.
const MIN_SENTENCE_DESCRIPTION = 110;
const DESCRIPTION_HARD_MAX = 220;

function truncateAtWord(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const budget = Math.max(1, maxLength - 3);
  const slice = value.slice(0, budget);
  const lastSpace = slice.lastIndexOf(" ");
  const base = lastSpace > Math.floor(budget * 0.5) ? slice.slice(0, lastSpace) : slice;
  return `${base.replace(/[\s,;:\-–—|]+$/, "").trimEnd()}...`;
}

/** Drop trailing " | segment"s until the title fits, instead of cutting a phrase. */
function dropTrailingSegments(value: string, maxLength: number): string | null {
  let current = value;
  while (current.length > maxLength && current.includes(" | ")) {
    current = current.slice(0, current.lastIndexOf(" | ")).trim();
  }
  return current.length <= maxLength && current.length >= 20 ? current : null;
}

export function fitSeoTitle(value: string, maxLength = 60): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLength) return cleaned;

  const base = cleaned.endsWith(BRAND_SUFFIX) ? cleaned.slice(0, -BRAND_SUFFIX.length).trim() : cleaned;
  // Prefer dropping the brand suffix over chopping the meaningful title.
  if (base.length <= maxLength) return base;
  if (/\?$/.test(base) && base.length <= QUESTION_TITLE_MAX) return base;
  return dropTrailingSegments(base, maxLength) ?? truncateAtWord(base, maxLength);
}

export function fitSeoDescription(value: string, maxLength = 160): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLength) return cleaned;
  // End on a whole sentence when one fits; avoids "...Serving Orange County...."
  const window = cleaned.slice(0, maxLength + 1);
  const lastSentenceEnd = Math.max(window.lastIndexOf(". "), window.lastIndexOf("! "), window.lastIndexOf("? "));
  if (lastSentenceEnd + 1 >= MIN_SENTENCE_DESCRIPTION) return cleaned.slice(0, lastSentenceEnd + 1);
  // No good sentence break: Google shortens long snippets itself, so keep a
  // moderately long description whole rather than baking in "...".
  if (cleaned.length <= DESCRIPTION_HARD_MAX) return cleaned;
  return truncateAtWord(cleaned, maxLength);
}
