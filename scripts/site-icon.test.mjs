// node --test scripts/site-icon.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const file = (name) => new URL(`../public${name}`, import.meta.url);

test("every site icon exists and is square, so Google can show it", () => {
  const icons = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(icons, ["/favicon.ico", "/favicon-192.png", "/apple-touch-icon.png"]);
  for (const icon of icons) {
    assert.ok(existsSync(file(icon)), icon);
    const data = readFileSync(file(icon));
    if (icon.endsWith(".png")) assert.equal(data.readUInt32BE(16), data.readUInt32BE(20), icon);
    else for (let i = 0; i < data.readUInt16LE(4); i++) assert.equal(data[6 + i * 16], data[7 + i * 16], icon);
  }
});
