// node --test scripts/matt-notes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mattNotes, mattNoteDetails, splitForNote } from "../src/lib/mattNotes.js";

test("ten short notes, each above a named section", () => {
  assert.equal(Object.keys(mattNotes).length, 10);
  for (const [slug, note] of Object.entries(mattNotes)) {
    assert.ok(note.before && note.heading && note.text, slug);
    assert.ok(note.text.split(" ").length <= 45, `${slug} is too long`);
    assert.doesNotMatch(`${note.heading} ${note.text} ${mattNoteDetails}`, /24\/7|guarantee|emergency/i, slug);
  }
});

test("the note goes above its section and no article text is lost", () => {
  const html = "<p>Intro</p><h2>One</h2><p>a</p><h2><strong>Red</strong> Flags to Watch</h2><p>b</p><h2>Three</h2><p>c</p>";
  const [before, after] = splitForNote(html, { before: "Red Flags" });
  assert.equal(before + after, html);
  assert.ok(after.startsWith("<h2><strong>Red"));
});

test("a reworded heading falls back to a middle section, never the first", () => {
  const html = "<h2>One</h2><p>a</p><h2>Two</h2><p>bbbbbbbbbbbbbbbbbbbbbbbb</p><h2>Three</h2><p>c</p>";
  assert.ok(splitForNote(html, { before: "Gone" })[1].startsWith("<h2>Two"));
  assert.equal(splitForNote("<h2>Only</h2><p>x</p>", { before: "Gone" }), null);
});

test("a heading inside another block is never split", () => {
  assert.equal(splitForNote("<h2>One</h2><div><h2>Two</h2></div>", { before: "Two" }), null);
});
