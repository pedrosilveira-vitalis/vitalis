import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { UNITS } from "../lib/cheatsheets";
import { practiceUrlFor, unitById, unitFor } from "../lib/practice-units";

type Bundled = { section: string; unit?: string; topic: string; id: string };

const bundled = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "app", "api", "practice", "generate", "foundation.json"), "utf8"),
) as Bundled[];

/**
 * The join between the question bank and the syllabus.
 *
 * A score report tells a student to revise a numbered unit. Until this
 * mapping existed, the bank had no idea which questions belonged to that
 * unit, so the most useful sentence in the report led nowhere. These tests
 * are about that join holding, not about the units themselves.
 */
test("every bundled question resolves to a real unit", () => {
  const unresolved = bundled.filter(question => !unitFor(question.section, question.unit));
  assert.deepEqual(
    unresolved.map(question => `${question.section} / ${question.unit ?? "(none)"} / ${question.topic}`),
    [],
    "a question that resolves to no unit is invisible to unit-filtered practice",
  );
});

test("a unit resolves within its own section", () => {
  for (const unit of UNITS) {
    const resolved = unitFor(unit.section, unit.title);
    assert.equal(resolved?.id, unit.id, `${unit.section} / ${unit.title} did not resolve to itself`);
  }
});

/**
 * Titles are not unique across sections on their own — several sections could
 * plausibly gain a "Foundations" — so the section has to take part in the
 * match rather than the title being looked up alone.
 */
test("the section decides when two sections share a title", () => {
  const titles = new Map<string, string[]>();
  for (const unit of UNITS) {
    const list = titles.get(unit.title) ?? [];
    list.push(unit.section);
    titles.set(unit.title, list);
  }
  for (const [title, inSections] of titles) {
    if (inSections.length < 2) continue;
    for (const section of inSections) {
      assert.equal(unitFor(section, title)?.section, section, `${title} in ${section} resolved elsewhere`);
    }
  }
});

test("matching ignores case, spacing and punctuation", () => {
  assert.equal(unitFor("chem-phys", "fluids waves and optics")?.id, unitFor("chem-phys", "Fluids, Waves & Optics")?.id);
  assert.equal(unitFor("bio-biochem", "  ENZYMES  ")?.id, unitFor("bio-biochem", "Enzymes")?.id);
});

/**
 * 24 bundled CARS questions carry a title from an older naming of the
 * syllabus. Dropping them would leave a seventh of the CARS bank out of
 * unit-filtered practice, so the alias has to keep working.
 */
test("the retired CARS title still resolves", () => {
  const resolved = unitFor("cars", "Reading and reasoning");
  assert.equal(resolved?.title, "Passage Genres & Practice");
  assert.equal(resolved?.section, "cars");
});

test("an unknown or missing title resolves to nothing rather than guessing", () => {
  assert.equal(unitFor("bio-biochem", "Astrophysics"), null);
  assert.equal(unitFor("bio-biochem", null), null);
  assert.equal(unitFor("bio-biochem", ""), null);
  assert.equal(unitById(999), null);
  assert.equal(unitById(null), null);
});

test("the practice link points at the unit's own section and carries its id", () => {
  for (const unit of UNITS) {
    const resolved = unitById(unit.id)!;
    const url = practiceUrlFor(resolved, 10);
    assert.ok(url.startsWith(`/practice/${unit.section}?`), `${unit.title} links outside its section: ${url}`);
    assert.match(url, new RegExp(`[?&]unit=${unit.id}(&|$)`), `${unit.title} link omits its unit id`);
  }
});

/**
 * The bank is drilled unit by unit, so a unit with almost nothing in it is a
 * dead end for the student who was just told to revise it. This reports the
 * thin ones rather than failing, because the fix is to write questions and
 * that is a separate piece of work — but it fails outright on a unit with
 * nothing at all, which is a broken promise rather than a thin one.
 */
test("no unit is completely empty in the bundled bank", () => {
  const counts = new Map(UNITS.map(unit => [unit.id, 0]));
  for (const question of bundled) {
    const unit = unitFor(question.section, question.unit);
    if (unit) counts.set(unit.id, (counts.get(unit.id) ?? 0) + 1);
  }
  const empty = UNITS.filter(unit => (counts.get(unit.id) ?? 0) === 0);
  assert.deepEqual(empty.map(unit => `${unit.section} unit ${unit.number} ${unit.title}`), []);
});
