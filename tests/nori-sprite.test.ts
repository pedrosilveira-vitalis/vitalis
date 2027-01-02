import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NORI_BODY, noriDataUrl, noriSvg } from "../lib/arcade/nori-sprite";

const component = readFileSync(
  join(import.meta.dirname, "..", "components", "Nori.tsx"), "utf8");

test("the game sprite is still the same character as the site's", () => {
  // The geometry is copied on purpose; this is what stops the copy drifting
  // into a different creature the first time someone edits one of the two.
  assert.ok(component.includes(NORI_BODY),
    "the body path no longer matches components/Nori.tsx");
  for (const feature of [
    "M67 113c4-10 13-13 20-17",          // the highlight
    "M91 145q9 13 19 0",                  // the smile
    'cx="80" cy="131"', 'cx="120" cy="131"', // the eyes
  ]) {
    assert.ok(component.includes(feature), `${feature} is missing from the component`);
    assert.ok(noriSvg().includes(feature), `${feature} is missing from the sprite`);
  }
});

test("the sprite is a standalone SVG a browser can load", () => {
  const svg = noriSvg();
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /viewBox="0 0 200 210"/);
  assert.ok(svg.trimEnd().endsWith("</svg>"));
  // JSX casing would be ignored by an SVG parser and the art would fall apart.
  assert.ok(!/strokeWidth|stopColor|strokeLinecap|gradientUnits="userSpaceOnUse" x1/.test(
    svg.replace(/gradientUnits="userSpaceOnUse"/, "")), "camelCase attributes will not parse as SVG");
  assert.ok(svg.includes("stroke-width") && svg.includes("stop-color"));
  // One gradient, one reference to it.
  assert.equal((svg.match(/id="n"/g) ?? []).length, 1);
  assert.ok(svg.includes("url(#n)"));
});

test("the data url is encoded, so a # in the markup cannot truncate it", () => {
  const url = noriDataUrl();
  assert.ok(url.startsWith("data:image/svg+xml;charset=utf-8,"));
  assert.ok(!url.slice(33).includes("#"), "an unencoded # would cut the image short");
  assert.ok(decodeURIComponent(url.slice(33)).includes(NORI_BODY));
});

test("the game does not draw the component's ground shadow", () => {
  // The game draws a shadow that moves with the hop; the baked-in one would
  // slide around underneath it.
  assert.ok(component.includes('cy="197"'), "the component should still have its own shadow");
  assert.ok(!noriSvg().includes('cy="197"'), "the sprite should not carry a second shadow");
});
