// Short personal notes from Matt, shown partway through articles that families in crisis
// already find. Plain JavaScript because the live page (MattArticleNote.tsx) and the build
// (scripts/generate-blog-share-fallbacks.mjs) must show the same words in the same place.
// `before` is the start of the section heading the note sits above.

/** @type {Record<string, { before: string, heading: string, text: string }>} */
export const mattNotes = {
  "addicted-family-member-stealing-what-to-do": {
    before: "How Do You Protect Your Money",
    heading: "If this is happening in your house, call me.",
    text: "You shouldn't have to choose between protecting yourself and loving them. Tell me what's gone missing and what you've already tried, and we'll work out your next step together.",
  },
  "secret-drinking-signs-loved-one-hiding-alcohol-family-guide": {
    before: "Why Do People Hide",
    heading: "If you just recognized someone in that list, talk to me.",
    text: "I'm in long-term recovery myself, so I know how hard people work to hide it. You don't need proof, and you don't need to confront anyone before we talk.",
  },
  "addiction-and-isolation-why-loved-one-pulls-away-from-family": {
    before: "Is My Loved One Isolating",
    heading: "Feeling shut out? Let's talk about how to reach them.",
    text: "Tell me what the last few months have looked like. I'll tell you honestly what I'd do next, and whether an intervention makes sense or it's too soon.",
  },
  "why-do-addicts-blame-others-blame-shifting-family-guide": {
    before: "When Addicts Blame Others",
    heading: "If you're the one being blamed, talk to me.",
    text: "After hearing it long enough, most people start to believe it. Tell me what's being said in your house, and I'll help you sort out what's yours to carry and what isn't.",
  },
  "why-do-addicts-lie-deception-addiction-family-guide": {
    before: "How Should I Respond",
    heading: "Tired of trying to work out what's true?",
    text: "You don't have to catch every lie before you ask for help. Tell me what you're seeing, and we'll talk through what to do about it.",
  },
  "financial-impact-addiction-on-families": {
    before: "How to Protect Your Household",
    heading: "Not sure whether you're helping or paying for the addiction?",
    text: "It's one of the hardest questions a family faces, and you don't have to answer it alone. Walk me through where the money is going, and we'll talk about where to draw the line.",
  },
  "alcohol-blackouts-what-they-mean-when-to-worry-family-guide": {
    before: "What Are the Dangers",
    heading: "If you're the only one who remembers those nights, call me.",
    text: "Tell me what you've seen. I'll give you an honest opinion about how worried to be and what I'd do next.",
  },
  "how-to-prepare-for-an-intervention": {
    before: "Step 2",
    heading: "Thinking about doing this for your family?",
    text: "Talk to me before you set a date. I'll tell you whether an intervention fits your situation, what I'd be careful about, and whether you need me there at all.",
  },
  "who-should-be-part-of-an-intervention": {
    before: "What Role Does",
    heading: "Not sure about someone on your list?",
    text: "Almost every family has one person they're unsure about. Tell me who you're considering and what worries you, and we'll talk through who belongs in the room.",
  },
  "how-to-choose-a-professional-interventionist": {
    before: "Red Flags",
    heading: "Ask me those questions.",
    text: "You'd be talking to me, not a call center. Ask about my training, my fees and how I work. If I'm not the right person for your family, I'll tell you.",
  },
};

export const mattNoteDetails = "The first 15 minutes are free and confidential. If I miss your call, leave a message. I usually reply within 4 hours, unless I'm with a family.";

const plain = (html) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Splits finished article HTML at the section the note belongs above. If that heading was
 * reworded, uses the section nearest the middle. Returns null when there is no safe place.
 * @param {string} html
 * @param {{ before: string }} note
 * @returns {[string, string] | null}
 */
export function splitForNote(html, note) {
  const places = [];
  let depth = 0;
  for (const tag of html.matchAll(/<(\/?)(h2|p|div|ul|ol|li|table|blockquote|section|figure)\b[^>]*>/gi)) {
    if (!tag[1] && tag[2].toLowerCase() === "h2" && depth === 0) {
      places.push({ at: tag.index, text: plain(html.slice(tag.index, html.indexOf("</h2>", tag.index))) });
    }
    depth = Math.max(0, depth + (tag[1] ? -1 : 1));
  }
  const later = places.slice(1); // never above the first section
  const wanted = later.find(({ text }) => text.startsWith(note.before.toLowerCase()));
  const middle = html.length * 0.4;
  const place = wanted ?? later.sort((a, b) => Math.abs(a.at - middle) - Math.abs(b.at - middle))[0];
  return place ? [html.slice(0, place.at), html.slice(place.at)] : null;
}
