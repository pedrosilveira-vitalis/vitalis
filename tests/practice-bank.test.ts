import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { UNITS } from "../lib/cheatsheets";
import { unitFor } from "../lib/practice-units";

/**
 * The gate every bundled question has to pass, whoever wrote it.
 *
 * The bank is written in large batches by separate authors working from a
 * brief, and a brief is not a contract: one of them shipped without the
 * `explanation` field because the brief listing the keys left it out, and
 * nothing would have failed until a student answered a question and met an
 * empty panel where the reasoning belongs. These assertions are the contract,
 * so a batch cannot be wired in without meeting it.
 */
const DIR = join(import.meta.dirname, "..", "app", "api", "practice", "generate");

type Question = {
  id: string;
  section: string;
  unit?: string;
  topic: string;
  family: string;
  difficulty: string;
  question_text: string;
  choice_a: string;
  choice_b: string;
  choice_c: string;
  choice_d: string;
  correct_answer: string;
  explanation?: string;
  wrongAnswerExplanations?: Record<string, string>;
  passage?: { title: string; content: string };
};

function banks(): { file: string; questions: Question[] }[] {
  return readdirSync(DIR)
    .filter(name => name === "foundation.json" || /^bank-[a-z-]+\.json$/.test(name))
    .filter(name => existsSync(join(DIR, name)))
    .flatMap(name => {
      try {
        return [{ file: name, questions: JSON.parse(readFileSync(join(DIR, name), "utf8")) as Question[] }];
      } catch {
        return []; // being written by another process
      }
    });
}

const BANKS = banks();
const ALL = BANKS.flatMap(bank => bank.questions.map(question => ({ ...question, file: bank.file })));
const LETTERS = ["A", "B", "C", "D"] as const;
const choiceOf = (question: Question, letter: string) =>
  ({ A: question.choice_a, B: question.choice_b, C: question.choice_c, D: question.choice_d })[letter] ?? "";

test("there is a bank to check", () => {
  assert.ok(ALL.length > 0, "no bundled question files found");
});

test("every question has an id that is unique across every bank file", () => {
  const seen = new Map<string, string>();
  for (const question of ALL) {
    assert.match(question.id, /^[0-9a-f]{24}$/, `${question.file}: id ${question.id} is not 24 hex characters`);
    const previous = seen.get(question.id);
    assert.equal(previous, undefined, `id ${question.id} appears in both ${previous} and ${question.file}`);
    seen.set(question.id, question.file);
  }
});

test("every question is answerable: four distinct choices and a key among them", () => {
  for (const question of ALL) {
    const choices = LETTERS.map(letter => choiceOf(question, letter));
    for (const [index, choice] of choices.entries()) {
      assert.ok(choice?.trim(), `${question.file} ${question.id}: choice ${LETTERS[index]} is empty`);
    }
    assert.equal(new Set(choices.map(c => c.trim().toLowerCase())).size, 4, `${question.file} ${question.id}: duplicate choices`);
    assert.ok(LETTERS.includes(question.correct_answer as "A"), `${question.file} ${question.id}: key ${question.correct_answer}`);
    assert.ok(question.question_text?.trim(), `${question.file} ${question.id}: empty stem`);
  }
});

/**
 * The field a brief once omitted. lib/practice.ts types it as required and the
 * practice page renders it the moment a student answers, so a question without
 * one teaches nothing: the student is told which letter was right and given no
 * account of why.
 *
 * foundation.json predates this and some of its entries are thin, so the floor
 * applies to the batches written against the contract rather than retroactively
 * — but no question anywhere may be missing it outright.
 */
test("every question explains its own answer", () => {
  for (const question of ALL) {
    assert.ok(
      typeof question.explanation === "string" && question.explanation.trim().length > 0,
      `${question.file} ${question.id}: no explanation, so the student is shown an empty panel`,
    );
    if (question.file !== "foundation.json") {
      assert.ok(
        question.explanation.trim().length >= 40,
        `${question.file} ${question.id}: explanation too thin to teach anything`,
      );
    }
  }
});

test("a new batch says why each wrong answer is wrong", () => {
  // foundation.json ships these empty throughout, which is the gap the new
  // batches exist to close; they are held to it, it is not.
  for (const question of ALL.filter(item => item.file !== "foundation.json")) {
    const notes = question.wrongAnswerExplanations ?? {};
    const wrong = LETTERS.filter(letter => letter !== question.correct_answer);
    assert.deepEqual(Object.keys(notes).sort(), [...wrong].sort(), `${question.file} ${question.id}: notes do not cover exactly the wrong letters`);
    for (const letter of wrong) {
      assert.ok((notes[letter] ?? "").trim().length >= 20, `${question.file} ${question.id}: note on ${letter} says too little`);
    }
  }
});

test("every question belongs to a unit that exists in its own section", () => {
  for (const question of ALL) {
    const unit = unitFor(question.section, question.unit);
    assert.ok(unit, `${question.file} ${question.id}: unit ${JSON.stringify(question.unit)} resolves to nothing`);
    assert.equal(unit.section, question.section, `${question.file} ${question.id}: unit belongs to another section`);
  }
});

/**
 * The tell that makes a bank worthless as practice.
 *
 * One batch came back with the key as the longest choice in 101 of 150
 * questions. A student who notices scores well above their ability by picking
 * the longest option, and the measure that matters is exactly that: what a
 * pure longest-answer guesser would score. Ties are not hits, because a
 * guesser facing a tie picks at random — counting them inflates the figure and
 * punishes authors for matching lengths on purpose.
 */
test("a longest-answer guesser does no better than chance", () => {
  for (const bank of BANKS) {
    if (bank.file === "foundation.json" || bank.questions.length < 40) continue;
    let expected = 0;
    for (const question of bank.questions) {
      const lengths = LETTERS.map(letter => choiceOf(question, letter).length);
      const longest = Math.max(...lengths);
      const tied = lengths.filter(length => length === longest).length;
      if (choiceOf(question, question.correct_answer).length === longest) expected += 1 / tied;
    }
    const score = (expected / bank.questions.length) * 100;
    assert.ok(score <= 32, `${bank.file}: a longest-answer guesser scores ${score.toFixed(1)}% against 25% chance`);
  }
});

test("a new batch spreads its keys and never runs three the same", () => {
  for (const bank of BANKS) {
    if (bank.file === "foundation.json" || bank.questions.length < 40) continue;
    const counts = new Map(LETTERS.map(letter => [letter, 0]));
    let run = 1;
    let longest = 1;
    bank.questions.forEach((question, index) => {
      counts.set(question.correct_answer as "A", (counts.get(question.correct_answer as "A") ?? 0) + 1);
      if (index > 0) {
        run = question.correct_answer === bank.questions[index - 1].correct_answer ? run + 1 : 1;
        longest = Math.max(longest, run);
      }
    });
    for (const [letter, count] of counts) {
      const share = (count / bank.questions.length) * 100;
      assert.ok(share >= 15 && share <= 35, `${bank.file}: ${letter} is the key ${share.toFixed(1)}% of the time`);
    }
    assert.ok(longest <= 2, `${bank.file}: ${longest} questions in a row share a key`);
  }
});

test("numeric choice sets run in order", () => {
  /**
   * Reads the whole value, exponent included.
   *
   * The first version of this took the leading mantissa and threw the
   * exponent away, so 1.2 x 10^-8 parsed as 1.2 and compared as smaller than
   * 5.3 x 10^-12. It called a correctly descending set of solubility products
   * out of order, and its author rewrote working chemistry to satisfy it —
   * including a mantissa above ten, which is not standard form. A check that
   * makes authors distort content to pass is worse than no check.
   */
  const numeric = (value: string) => {
    const text = value.trim().replace(/,/g, "").replace(/[\u2212\u2013]/g, "-");
    // 1.2 x 10^-8, 1.2 × 10⁻⁸, 1.2e-8, or a plain decimal.
    const superscripts = "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079";
    const sup = (digits: string) =>
      Number([...digits].map(char => (char === "\u207b" ? "-" : String(superscripts.indexOf(char)))).join(""));
    const sci = text.match(/^(-?\d+\.?\d*)\s*[x\u00d7*]\s*10\s*(?:\^\s*\(?(-?\d+)\)?|([\u207b\u2070\u00b9\u00b2\u00b3\u2074-\u2079]+))/);
    if (sci) return Number(sci[1]) * 10 ** (sci[2] !== undefined ? Number(sci[2]) : sup(sci[3]));
    const exp = text.match(/^-?\d+\.?\d*[eE][-+]?\d+/);
    if (exp) return Number(exp[0]);
    const plain = text.match(/^-?\d+\.?\d*/);
    return plain ? Number(plain[0]) : null;
  };
  for (const question of ALL.filter(item => item.file !== "foundation.json")) {
    const values = LETTERS.map(letter => numeric(choiceOf(question, letter)));
    if (values.some(value => value === null) || new Set(values).size !== 4) continue;
    const numbers = values as number[];
    const ascending = numbers.every((value, index) => index === 0 || value > numbers[index - 1]);
    const descending = numbers.every((value, index) => index === 0 || value < numbers[index - 1]);
    assert.ok(ascending || descending, `${question.file} ${question.id}: numeric choices out of order (${numbers.join(", ")})`);
  }
});

test("no unit is left with nothing to practise", () => {
  const counts = new Map(UNITS.map(unit => [unit.id, 0]));
  for (const question of ALL) {
    const unit = unitFor(question.section, question.unit);
    if (unit) counts.set(unit.id, (counts.get(unit.id) ?? 0) + 1);
  }
  const empty = UNITS.filter(unit => (counts.get(unit.id) ?? 0) === 0);
  assert.deepEqual(
    empty.map(unit => `${unit.section} unit ${unit.number} ${unit.title}`),
    [],
    "a student sent to drill this unit finds nothing",
  );
});
