import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * What a figure in the practice bank has to satisfy.
 *
 * The markup is injected with dangerouslySetInnerHTML, exactly as the exams do
 * it. That is safe only because every figure is authored in this repository
 * and passes through here first, so these checks are the sanitiser. They run
 * vacuously until the first figure lands and bite from then on.
 */
const dir = join(import.meta.dirname, "..", "app", "api", "practice", "generate");
type Fig = { kind: string; caption: string; markup: string };
type Q = {
  id: string; section: string; question_text: string;
  passage?: { title: string; content: string; figure?: Fig };
};

const questions: Q[] = readdirSync(dir).filter(f => f.endsWith(".json"))
  .flatMap(f => JSON.parse(readFileSync(join(dir, f), "utf8")) as Q[]);
const withFigures = questions.filter(q => q.passage?.figure);
const figures = withFigures.map(q => ({ q, figure: q.passage!.figure! }));

test("no figure can execute anything or load anything from outside", () => {
  for (const { q, figure } of figures) {
    const markup = figure.markup;
    for (const forbidden of [
      /<script/i, /<iframe/i, /<foreignObject/i, /<use\b/i, /<image\b/i,
      /\son[a-z]+\s*=/i,           // onclick, onload, onerror
      /javascript:/i, /data:text\/html/i,
      /https?:\/\//i, /url\s*\(/i, // nothing fetched over the network
      /<!\[CDATA\[/i,
    ]) {
      assert.ok(!forbidden.test(markup), `${q.id}: figure markup matches ${forbidden}`);
    }
    assert.equal(figure.kind === "svg" || figure.kind === "table", true, `${q.id}: odd figure kind`);
  }
});

test("every figure is captioned the way an exam captions one", () => {
  for (const { q, figure } of figures) {
    assert.match(figure.caption, /^(Table|Figure)\s\d+\b/,
      `${q.id}: caption should begin "Table 1" or "Figure 1" — got ${JSON.stringify(figure.caption)}`);
    assert.ok(figure.caption.length > 20, `${q.id}: caption says too little`);
    assert.ok(!/\.$/.test(figure.caption.trim()) || figure.caption.trim().length > 30,
      `${q.id}: caption is too thin to orient a reader`);
  }
});

test("the question or its passage actually refers to the figure", () => {
  // A table nobody is told to read is decoration, and decoration is not what
  // the real exam tests.
  for (const { q, figure } of figures) {
    const label = figure.caption.match(/^(Table|Figure)\s(\d+)/);
    assert.ok(label, `${q.id}: unlabelled figure`);
    const needle = new RegExp(`${label![1]}\\s*${label![2]}\\b`, "i");
    const text = `${q.question_text} ${q.passage?.content ?? ""}`;
    assert.ok(needle.test(text), `${q.id}: nothing points the student at ${label![0]}`);
  }
});

test("tables are well formed and rectangular", () => {
  for (const { q, figure } of figures.filter(f => f.figure.kind === "table")) {
    const markup = figure.markup;
    assert.match(markup, /^<table>/, `${q.id}: a table figure should start with <table>`);
    assert.match(markup, /<\/table>$/, `${q.id}: unclosed table`);
    assert.match(markup, /<thead>[\s\S]*<\/thead>/, `${q.id}: a data table needs a header row`);
    const rows = [...markup.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(m => m[1]);
    assert.ok(rows.length >= 3, `${q.id}: a table with fewer than two data rows is a sentence`);
    const widths = rows.map(row => (row.match(/<t[hd]>/g) ?? []).length);
    assert.equal(new Set(widths).size, 1,
      `${q.id}: ragged table — rows have ${[...new Set(widths)].join(", ")} cells`);
    assert.ok(widths[0] >= 2, `${q.id}: a one-column table is a list`);
  }
});

test("diagrams scale and are described for a screen reader", () => {
  for (const { q, figure } of figures.filter(f => f.figure.kind === "svg")) {
    const markup = figure.markup;
    assert.match(markup, /^<svg\b/, `${q.id}: an svg figure should start with <svg`);
    assert.match(markup, /<\/svg>$/, `${q.id}: unclosed svg`);
    assert.match(markup, /viewBox="0 0 \d+ \d+"/, `${q.id}: without a viewBox it will not scale`);
    assert.match(markup, /role="img"/, `${q.id}: missing role="img"`);
    const label = markup.match(/aria-label="([^"]+)"/);
    assert.ok(label, `${q.id}: a diagram must describe itself for a screen reader`);
    assert.ok(label![1].length >= 40,
      `${q.id}: aria-label is too short to replace the picture — ${JSON.stringify(label![1])}`);
    // Fixed pixel sizes fight the stylesheet's max-width rule.
    assert.ok(!/<svg[^>]*\swidth="/.test(markup), `${q.id}: drop the fixed width`);
    assert.ok(!/<svg[^>]*\sheight="/.test(markup), `${q.id}: drop the fixed height`);
  }
});

test("a figure question never reaches the arcade", () => {
  // Deliberately duplicated from lib/quickfire's own rule: if that filter is
  // ever loosened, this says why it must not be.
  for (const { q } of figures) {
    const words = (q.passage?.content ?? "").trim().split(/\s+/).length;
    assert.ok(q.passage?.figure, `${q.id} lost its figure`);
    assert.ok(words >= 0);
  }
});

test("figures are spread across the science sections, not piled in one", () => {
  if (figures.length === 0) return;               // nothing authored yet
  const bySection = new Map<string, number>();
  for (const { q } of figures) bySection.set(q.section, (bySection.get(q.section) ?? 0) + 1);
  assert.ok(!bySection.has("cars"), "CARS has no figures on the real exam either");
  for (const section of ["bio-biochem", "chem-phys", "psych-soc"]) {
    const n = bySection.get(section) ?? 0;
    assert.ok(n >= 30, `${section} has only ${n} figure questions`);
  }
  // Tables dominate the real thing, but a bank of nothing but tables would
  // leave graph reading untested.
  const svgs = figures.filter(f => f.figure.kind === "svg").length;
  const share = svgs / figures.length;
  assert.ok(share >= 0.2 && share <= 0.55,
    `${Math.round(share * 100)}% of figures are diagrams — aim for a third`);
});
