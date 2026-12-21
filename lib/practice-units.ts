import { UNITS } from "./cheatsheets";

/**
 * Resolves a question's unit to the numbered unit a student actually studies.
 *
 * The two halves of the product have been speaking different languages. A
 * score report ends by telling someone to revise Unit 14, and the question
 * bank has no idea what Unit 14 is — its questions carry a topic and a
 * section and nothing that joins them to the syllabus. So the most useful
 * sentence in the report, "here is what to work on", led nowhere.
 *
 * Both sides already hold the answer and neither used it. The bundled
 * questions each carry a unit title, and the stored bank's own query joins
 * study_units to read the section off it, then discards the unit. This maps
 * either to a unit id, so a report can hand a student straight into practice
 * on the thing they got wrong.
 *
 * Matching is by title within a section rather than by any id, because the
 * numeric ids in the study tables are the database's own and have never been
 * guaranteed to line up with the syllabus these units come from.
 */

/** Titles that predate the current syllabus naming, and what they are now. */
const ALIASES: Record<string, string> = {
  // 24 bundled CARS questions carry this; they are whole passages with
  // question sets, which is what unit 3 of CARS is.
  "reading and reasoning": "Passage Genres & Practice",
};

/**
 * "&" becomes "and" before punctuation is stripped, so "Fluids, Waves &
 * Optics" and "fluids waves and optics" are the same unit. Dropping the
 * ampersand instead left those two forms unequal, which is exactly how a
 * question typed by hand misses its unit and vanishes from unit-filtered
 * practice.
 */
const normalise = (value: string) =>
  value.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

const BY_SECTION_AND_TITLE = new Map(UNITS.map(unit => [`${unit.section}::${normalise(unit.title)}`, unit]));

/** Falls back to a title-only match, for a question whose section is missing or wrong. */
const BY_TITLE = new Map(UNITS.map(unit => [normalise(unit.title), unit]));

export type ResolvedUnit = { id: number; number: number; title: string; section: string };

export function unitFor(section: string | null | undefined, title: string | null | undefined): ResolvedUnit | null {
  if (!title) return null;
  const wanted = normalise(ALIASES[normalise(title)] ?? title);
  const unit = (section ? BY_SECTION_AND_TITLE.get(`${section}::${wanted}`) : undefined) ?? BY_TITLE.get(wanted);
  return unit ? { id: unit.id, number: unit.number, title: unit.title, section: unit.section } : null;
}

export function unitById(id: number | null | undefined): ResolvedUnit | null {
  if (id == null) return null;
  const unit = UNITS.find(item => item.id === id);
  return unit ? { id: unit.id, number: unit.number, title: unit.title, section: unit.section } : null;
}

/** Where to send a student who has just been told to revise this unit. */
export function practiceUrlFor(unit: ResolvedUnit, count = 10): string {
  return `/practice/${unit.section}?n=${count}&d=mixed&unit=${unit.id}`;
}
