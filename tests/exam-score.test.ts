import test from "node:test";
import assert from "node:assert/strict";
import { SECTIONS, TOTAL_QUESTIONS, TESTING_MINUTES, BREAK_MINUTES, percentileFor, scaledFor } from "../lib/exams/blueprint";
import { buildReport, guidanceFor, verdictFor } from "../lib/exams/score";
import { canTake, EXAMS } from "../lib/exams/registry";
import { PLANS } from "../lib/billing";
import type { Attempt, ExamQuestion, FullLengthExam } from "../lib/exams/types";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

test("the blueprint matches the published MCAT format", () => {
  assert.equal(TOTAL_QUESTIONS, 230);
  assert.equal(TESTING_MINUTES, 375);           // 6h15 of testing
  assert.equal(BREAK_MINUTES, 50);              // 10 + 30 + 10
  assert.deepEqual(SECTIONS.map(s => s.id), ["chem-phys", "cars", "bio-biochem", "psych-soc"]);
  assert.deepEqual(SECTIONS.map(s => s.questions), [59, 53, 59, 59]);
  assert.deepEqual(SECTIONS.map(s => s.minutes), [95, 90, 95, 95]);
  for (const section of SECTIONS) {
    assert.equal(section.passageQuestions + section.discreteQuestions, section.questions);
  }
});

test("the scaled estimate stays inside the real scale and rises with the raw score", () => {
  assert.equal(scaledFor("bio-biochem", 0, 59).scaled, 118);
  assert.equal(scaledFor("bio-biochem", 59, 59).scaled, 132);
  let previous = 0;
  for (let correct = 0; correct <= 59; correct += 1) {
    const { scaled, low, high } = scaledFor("bio-biochem", correct, 59);
    assert.ok(scaled >= 118 && scaled <= 132, `scaled ${scaled} out of range`);
    assert.ok(scaled >= previous, "the curve must never go down as raw score rises");
    assert.ok(low <= scaled && scaled <= high);
    assert.ok(low >= 118 && high <= 132);
    previous = scaled;
  }
  // CARS is set harsher: the same percentage earns no more than the sciences.
  assert.ok(scaledFor("cars", 30, 53).scaled <= scaledFor("bio-biochem", 34, 59).scaled);
  assert.equal(scaledFor("cars", 0, 0).scaled, 118);
});

test("total percentiles are bounded and monotone", () => {
  assert.equal(percentileFor(400), null);
  assert.equal(percentileFor(600), null);
  assert.equal(percentileFor(472), 1);
  let previous = 0;
  for (let total = 472; total <= 528; total += 1) {
    const value = percentileFor(total);
    assert.ok(value !== null && value >= previous && value <= 100);
    previous = value;
  }
});

function question(id: string, overrides: Partial<ExamQuestion> = {}): ExamQuestion {
  return {
    id,
    passageId: null,
    stem: `Stem ${id}`,
    choices: { A: "a", B: "b", C: "c", D: "d" },
    correct: "A",
    explanation: "Because.",
    wrong: { B: "no", C: "no", D: "no" },
    category: "1D",
    skill: "skill-1",
    difficulty: "medium",
    unit: "metabolism",
    ...overrides,
  };
}

function examOf(counts: Record<string, ExamQuestion[]>): FullLengthExam {
  return {
    id: "test-1",
    name: "Test Form",
    number: 1,
    blurb: "A test form.",
    sections: SECTIONS.map(section => ({ id: section.id, passages: [], questions: counts[section.id] ?? [] })),
  };
}

function attemptOf(exam: FullLengthExam, answers: Attempt["answers"]): Attempt {
  return {
    id: "attempt-1",
    examId: exam.id,
    email: "student@example.com",
    startedAt: "2026-11-18T14:00:00.000Z",
    finishedAt: "2026-11-18T21:30:00.000Z",
    sectionIndex: 4,
    secondsRemaining: 0,
    breakEndsAt: null,
    answers,
    flagged: [],
    timing: {},
    sectionStates: SECTIONS.map(section => ({ id: section.id, secondsRemaining: 0, submittedAt: "2026-11-18T21:30:00.000Z" })),
  };
}

test("the report counts, ranks weak units, and never credits a blank", () => {
  const exam = examOf({
    "bio-biochem": [
      question("bb-1", { unit: "metabolism", category: "1D" }),
      question("bb-2", { unit: "metabolism", category: "1D" }),
      question("bb-3", { unit: "genetics", category: "1B", skill: "skill-4" }),
    ],
    "cars": [question("cars-1", { unit: null, category: "", skill: "cars-comprehension" })],
  });
  // Gets bb-1 right, bb-2 wrong, bb-3 wrong, leaves CARS blank.
  const report = buildReport(exam, attemptOf(exam, { "bb-1": "A", "bb-2": "B", "bb-3": "C" }));

  assert.equal(report.correct, 1);
  assert.equal(report.questions, 4);
  assert.equal(report.missed.length, 3);

  const bio = report.sections.find(s => s.id === "bio-biochem")!;
  assert.equal(bio.correct, 1);
  assert.equal(bio.total, 3);
  assert.equal(bio.answered, 3);
  assert.equal(bio.blank, 0);

  const cars = report.sections.find(s => s.id === "cars")!;
  assert.equal(cars.blank, 1);
  assert.equal(cars.correct, 0);

  // A blank is a miss, with no chosen letter.
  const blank = report.missed.find(m => m.id === "cars-1")!;
  assert.equal(blank.chosen, null);
  assert.equal(blank.correct, "A");

  // Metabolism cost one mark, genetics one; both surface, worst first by count.
  assert.deepEqual(report.recommendations.map(r => r.unit).sort(), ["genetics", "metabolism"]);
  const metabolism = report.recommendations.find(r => r.unit === "metabolism")!;
  assert.equal(metabolism.missed, 1);
  assert.equal(metabolism.total, 2);
  assert.deepEqual(metabolism.categories, ["1D"]);

  // CARS has no unit, so it must never appear as something to "go read".
  assert.ok(!report.recommendations.some(r => r.unit === null || r.unit === ""));

  // Two of the four sections carried no questions, so there is no total: a
  // figure built from two real sections and two empty ones would be wrong,
  // not merely low, and a student would act on it.
  assert.equal(report.complete, false);
  assert.equal(report.total, null);
  assert.equal(report.percentile, null);
  assert.equal(report.sections.filter(s => s.scored).length, 2);
});

test("a form with every section written produces a total; a partial one does not", () => {
  const full = examOf(Object.fromEntries(
    SECTIONS.map(section => [section.id, [question(`${section.id}-1`), question(`${section.id}-2`)]]),
  ));
  const complete = buildReport(full, attemptOf(full, Object.fromEntries(
    full.sections.flatMap(s => s.questions).map(q => [q.id, "A" as const]),
  )));
  assert.equal(complete.complete, true);
  assert.equal(complete.total, complete.sections.reduce((sum, s) => sum + s.scaled, 0));
  assert.ok(complete.total! >= 472 && complete.total! <= 528);
  assert.ok(complete.totalLow! <= complete.total! && complete.total! <= complete.totalHigh!);
  assert.ok(complete.percentile !== null);

  const partial = examOf({ cars: [question("cars-1", { unit: null, category: "", skill: "cars-comprehension" })] });
  const partialReport = buildReport(partial, attemptOf(partial, {}));
  assert.equal(partialReport.complete, false);
  assert.equal(partialReport.total, null);
  assert.match(verdictFor(partialReport), /still being written|no total/i);
  assert.equal(guidanceFor(partialReport).band, "Partial form");
});

test("the verdict calls out pacing before content when answers are missing", () => {
  // A complete form, so the pacing logic is reached rather than the
  // partial-form message.
  const exam = examOf(Object.fromEntries(
    SECTIONS.map(section => [section.id, Array.from({ length: 5 }, (_, i) => question(`${section.id}-${i}`))]),
  ));
  const report = buildReport(exam, attemptOf(exam, { "bio-biochem-0": "A", "bio-biochem-1": "A" }));
  assert.equal(report.complete, true);
  assert.match(verdictFor(report), /blank/);
});

test("a perfect paper scores the ceiling and recommends nothing", () => {
  const exam = examOf({
    "bio-biochem": [question("bb-1"), question("bb-2")],
    "chem-phys": [question("cp-1", { unit: "acids-bases", category: "5E" })],
  });
  const report = buildReport(exam, attemptOf(exam, { "bb-1": "A", "bb-2": "A", "cp-1": "A" }));
  assert.equal(report.missed.length, 0);
  assert.equal(report.recommendations.length, 0);
  const bio = report.sections.find(s => s.id === "bio-biochem")!;
  assert.equal(bio.scaled, 132);
  assert.equal(bio.scored, true);
  assert.equal(report.sections.find(s => s.id === "cars")!.scored, false);
});

test("guidance changes with the band, and names pacing before content", () => {
  const exam = examOf(Object.fromEntries(
    SECTIONS.map(section => [section.id, Array.from({ length: 5 }, (_, i) => question(`${section.id}-${i}`))]),
  ));

  // Nothing answered: the advice must lead on pacing, not on content.
  const abandoned = buildReport(exam, attemptOf(exam, {}));
  const abandonedGuidance = guidanceFor(abandoned);
  assert.match(abandonedGuidance.actions[0], /pacing|timing/i);

  // A strong paper gets protective advice rather than a content rebuild.
  const perfect = buildReport(exam, attemptOf(exam, Object.fromEntries(exam.sections
    .flatMap(section => section.questions)
    .map(q => [q.id, "A" as const]))));
  assert.equal(perfect.complete, true);
  const strong = guidanceFor(perfect);
  assert.ok(strong.actions.length >= 2);
  assert.ok(strong.headline.length > 20);

  // Every band returns something usable rather than an empty list.
  for (const report of [abandoned, perfect]) {
    const guidance = guidanceFor(report);
    assert.ok(guidance.band.length > 0);
    assert.ok(guidance.actions.every(action => action.length > 30), "advice must be specific enough to act on");
  }
});

test("access is tiered by form number, not by a single paid flag", () => {
  // Signed out opens nothing; an account opens the first form only.
  assert.equal(canTake("fl1", 0), false);
  assert.equal(canTake("fl1", 1), true);
  assert.equal(canTake("fl2", 1), false);
  // Core opens two.
  assert.equal(canTake("fl2", 2), true);
  assert.equal(canTake("fl3", 2), false);
  // Complete opens all five.
  for (const id of ["fl1", "fl2", "fl3", "fl4", "fl5"]) {
    assert.equal(canTake(id, 5), true, `${id} should open on Complete`);
  }
  // An unknown form is never open, whatever the allowance.
  assert.equal(canTake("fl9", 5), false);
  assert.equal(canTake("", 5), false);
});

test("the plans advertise the access they actually grant", () => {
  const core = PLANS.find(plan => plan.id === "core")!;
  const complete = PLANS.find(plan => plan.id === "complete")!;
  assert.equal(core.capabilities.fullLengths, 2);
  assert.equal(complete.capabilities.fullLengths, 5);
  // Whatever the wording, each tier must name a count matching its capability.
  assert.ok(core.features.some(line => /Full-Lengths 1 and 2/.test(line)), "Core must say it opens two");
  assert.ok(complete.features.some(line => /five full-length/i.test(line)), "Complete must say it opens five");
  assert.ok(core.missing.some(line => /3, 4 and 5/.test(line)), "Core must say which forms it does not open");
});

/**
 * The advertised count must not exceed the forms a customer can actually sit.
 *
 * The test above compares the plan's wording to its own capability number —
 * one promise against another — so it passed while Complete advertised "all
 * five full-length practice exams" and only four existed. A customer paying
 * for the top tier got four of the five they were sold, and nothing failed.
 *
 * Clear this either by finishing the fifth form and opening it, or by changing
 * what the plan claims until it is ready. Both are honest; shipping a claim we
 * do not meet is not.
 */
test("no plan advertises more full-lengths than are open to sit", () => {
  const open = EXAMS.filter(exam => exam.ready).length;
  for (const plan of PLANS) {
    assert.ok(
      plan.capabilities.fullLengths <= open,
      `${plan.id} grants ${plan.capabilities.fullLengths} full-lengths but only ${open} are ready: ` +
        `either open the missing form or change what the plan promises`,
    );
  }
});

/**
 * Two forms must not hide the same answer key.
 *
 * Every section was keyed with `plan-answer-key.mjs <n>`, which returns the
 * same sequence for the same count. Five forms, four sections, one planner —
 * so the keys landed in identical positions. Measured on the shipped forms:
 * Psych/Soc is identical across all five, Bio/Biochem across four, CARS
 * across three.
 *
 * That defeats the point of selling five forms. A student who sits
 * Full-Length 1 and keeps their answer sheet can copy it onto Full-Length 5's
 * Psych/Soc and score full marks without reading a word. The letter spread
 * was checked, the run length was checked, and nobody ever compared one form
 * against another.
 *
 * The floor is not 25%: roughly a quarter of questions have choices whose
 * order is fixed by their content — numeric sets must ascend, Roman ladders
 * and labelled groups carry their own order — so their keys cannot move
 * without rewriting the question. 60% leaves room for that while catching
 * anything that is substantially the same sequence.
 *
 * scripts/rekey-exam-forms.mjs does the permutation. Applying it also means
 * updating the arithmetic verifiers, which pin key letters by name.
 */
test("no two forms share an answer key", () => {
  const sequences = new Map<string, string[]>();
  for (const exam of EXAMS.filter(item => item.ready)) {
    for (const section of SECTIONS) {
      const path = join(import.meta.dirname, "..", "lib", "exams", "content", exam.id, `${section.id}.json`);
      if (!existsSync(path)) continue;
      const data = JSON.parse(readFileSync(path, "utf8")) as { questions: { correct: string }[] };
      sequences.set(`${exam.id}/${section.id}`, data.questions.map(question => question.correct));
    }
  }

  const offenders: string[] = [];
  for (const [left, leftKeys] of sequences) {
    for (const [right, rightKeys] of sequences) {
      const [leftSection, rightSection] = [left.split("/")[1], right.split("/")[1]];
      if (left >= right || leftSection !== rightSection) continue;
      const length = Math.min(leftKeys.length, rightKeys.length);
      let same = 0;
      for (let index = 0; index < length; index += 1) if (leftKeys[index] === rightKeys[index]) same += 1;
      const share = (same / length) * 100;
      if (share > 60) offenders.push(`${left} and ${right} share ${share.toFixed(0)}% of their keys`);
    }
  }
  assert.deepEqual(offenders, [], "a student can carry one form's answer sheet to another");
});
