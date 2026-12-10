import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SECTIONS } from "../lib/exams/blueprint";
import { buildReport } from "../lib/exams/score";
import type { Attempt, ExamQuestion, FullLengthExam } from "../lib/exams/types";

/**
 * Sits every finished form with a cohort of invented students.
 *
 * The sibling simulation proves one section produces a usable report from two
 * hand-made answer sheets. This asks a different question: across thousands of
 * realistic sheets and every form we ship, do the numbers behave?
 *
 * It is not a market test and cannot be one — a simulated student's opinion of
 * Vitalis would be worth nothing, since the same author writes the opinion and
 * the thing being judged. What it can do is exercise the scoring path the way a
 * cohort would, which is where a scaled score drifts out of range, a report
 * comes back empty, or one form turns out to be quietly harder than the rest.
 *
 * That last one carries real weight. A student buying Complete sits five forms
 * and reads the trend as progress. If the forms are not equivalent, the trend
 * is an artefact of which form they happened to take, and the product is
 * lying to them about whether they are improving.
 */
type SectionFile = { passages: FullLengthExam["sections"][number]["passages"]; questions: ExamQuestion[] };

function load(exam: string, section: string): SectionFile | null {
  const path = join(import.meta.dirname, "..", "lib", "exams", "content", exam, `${section}.json`);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as SectionFile;
  } catch {
    return null; // being written by another process
  }
}

/** Only forms whose four sections are all present and parse. */
function finishedForms(): FullLengthExam[] {
  const forms: FullLengthExam[] = [];
  for (const id of ["fl1", "fl2", "fl3", "fl4", "fl5"]) {
    const files = SECTIONS.map(section => ({ section, file: load(id, section.id) }));
    if (files.some(entry => !entry.file || entry.file.questions.length !== entry.section.questions)) continue;
    forms.push({
      id,
      name: `Vitalis Full-Length ${id.slice(2)}`,
      number: Number(id.slice(2)),
      blurb: "",
      sections: files.map(entry => ({
        id: entry.section.id,
        passages: entry.file!.passages,
        questions: entry.file!.questions,
      })),
    });
  }
  return forms;
}

/** Deterministic, so a surprising run can be reproduced and inspected. */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Chance of a correct answer. Ability 0 knows nothing and guesses; ability 1
 * gets everything it has time for. The floor is the four-choice guess nobody
 * can do worse than by chance.
 */
const PENALTY: Record<string, number> = { easy: 0, medium: 0.17, hard: 0.34 };

function chance(ability: number, difficulty: string): number {
  const base = 0.25 + 0.72 * ability;
  return Math.max(0.2, Math.min(0.97, base - (PENALTY[difficulty] ?? 0.17) * (1.2 - ability)));
}

type Student = { label: string; ability: Record<string, number>; blankRate: number };

/** The range a prep product actually sees, including one lopsided student. */
function cohort(perArchetype: number, random: () => number): Student[] {
  const archetypes = [
    { label: "first diagnostic", mean: 0.28, blankRate: 0.06 },
    { label: "mid-prep", mean: 0.48, blankRate: 0.03 },
    { label: "strong", mean: 0.68, blankRate: 0.01 },
    { label: "top", mean: 0.85, blankRate: 0 },
    { label: "strong science, weak CARS", mean: 0.6, blankRate: 0.02 },
  ];
  const students: Student[] = [];
  for (const archetype of archetypes) {
    for (let index = 0; index < perArchetype; index += 1) {
      const ability: Record<string, number> = {};
      for (const section of SECTIONS) {
        let value = archetype.mean + (random() - 0.5) * 0.18;
        if (archetype.label.includes("weak CARS") && section.id === "cars") value -= 0.3;
        ability[section.id] = Math.max(0.05, Math.min(0.97, value));
      }
      students.push({ label: archetype.label, ability, blankRate: archetype.blankRate });
    }
  }
  return students;
}

function sit(exam: FullLengthExam, student: Student, random: () => number): Attempt {
  const answers: Attempt["answers"] = {};
  const timing: Attempt["timing"] = {};
  for (const section of exam.sections) {
    const ability = student.ability[section.id] ?? 0.4;
    section.questions.forEach((question, index) => {
      if (random() < student.blankRate) return; // ran out of time
      const letters = Object.keys(question.choices);
      if (random() < chance(ability, question.difficulty)) {
        answers[question.id] = question.correct;
      } else {
        // A wrong answer is a chosen distractor, not an absence of the key.
        const wrong = letters.filter(letter => letter !== question.correct);
        answers[question.id] = wrong[Math.floor(random() * wrong.length)];
      }
      timing[question.id] = 60 + (index % 40);
    });
  }
  return {
    id: "22222222-2222-4222-8222-222222222222",
    examId: exam.id,
    email: "cohort@example.com",
    startedAt: "2026-12-09T13:00:00.000Z",
    finishedAt: "2026-12-09T20:30:00.000Z",
    sectionIndex: 4,
    secondsRemaining: 0,
    breakEndsAt: null,
    answers,
    flagged: [],
    timing,
    sectionStates: SECTIONS.map(section => ({
      id: section.id,
      secondsRemaining: 0,
      submittedAt: "2026-12-09T20:30:00.000Z",
    })),
  };
}

const FORMS = finishedForms();

test("there is at least one finished form to sit", () => {
  assert.ok(FORMS.length > 0, "no form has all four sections written");
});

test("every report from a completed paper is scored and in range", () => {
  const random = rng(20261209);
  const students = cohort(6, random);
  for (const exam of FORMS) {
    for (const student of students) {
      const report = buildReport(exam, sit(exam, student, random));
      assert.notEqual(report.total, null, `${exam.id}: a completed paper scored null`);
      assert.ok(
        report.total! >= 472 && report.total! <= 528,
        `${exam.id}: total ${report.total} is outside the 472-528 the AAMC reports`,
      );
      assert.equal(report.sections.length, 4, `${exam.id}: report carries ${report.sections.length} sections`);
      for (const section of report.sections) {
        assert.ok(
          section.scaled >= 118 && section.scaled <= 132,
          `${exam.id}/${section.short}: scaled ${section.scaled} is outside 118-132`,
        );
        assert.ok(section.correct <= section.total, `${exam.id}/${section.short}: more correct than questions asked`);
        assert.ok(section.scored, `${exam.id}/${section.short}: a written section came back unscored`);
      }
    }
  }
});

test("a student who answers better scores higher", () => {
  // Monotonicity is the one property a score report cannot be wrong about: if
  // more knowledge can lower the number, every trend line in the product is
  // meaningless.
  const exam = FORMS[0];
  const random = rng(4242);
  const abilities = [0.2, 0.4, 0.6, 0.8, 0.95];
  const totals = abilities.map(level => {
    const ability = Object.fromEntries(SECTIONS.map(section => [section.id, level]));
    return buildReport(exam, sit(exam, { label: `ability ${level}`, ability, blankRate: 0 }, rng(99))).total!;
  });
  for (let index = 1; index < totals.length; index += 1) {
    assert.ok(
      totals[index] >= totals[index - 1],
      `a stronger student scored lower: ${abilities.join("/")} gave ${totals.join("/")}`,
    );
  }
  assert.ok(random() >= 0, "rng used");
});

test("the forms are equivalent enough to read as a trend", () => {
  if (FORMS.length < 2) return;
  const means = FORMS.map(exam => {
    const students = cohort(6, rng(777));
    const totals = students.map(student => buildReport(exam, sit(exam, student, rng(1234))).total!);
    return totals.reduce((sum, value) => sum + value, 0) / totals.length;
  });
  const spread = Math.max(...means) - Math.min(...means);
  assert.ok(
    spread <= 4,
    `the same cohort scores ${spread.toFixed(1)} points apart across forms (${FORMS.map((exam, index) => `${exam.id} ${means[index].toFixed(1)}`).join(", ")}); ` +
      "a student would read that gap as progress or decline that did not happen",
  );
});

test("a weak section is named in the report rather than buried in the total", () => {
  // The lopsided student is the one who most needs the report to work: their
  // total can look respectable while one section is a disaster.
  const exam = FORMS[0];
  const ability = Object.fromEntries(SECTIONS.map(section => [section.id, section.id === "cars" ? 0.15 : 0.75]));
  const report = buildReport(exam, sit(exam, { label: "weak CARS", ability, blankRate: 0 }, rng(31337)));
  const cars = report.sections.find(section => section.id === "cars")!;
  const others = report.sections.filter(section => section.id !== "cars");
  assert.ok(
    others.every(section => section.scaled > cars.scaled),
    "the weakest section did not come out lowest in the report",
  );
  assert.ok(report.missed.length > 0, "nothing was listed for the student to review");
  assert.ok(
    report.missed.some(item => item.section === "cars"),
    "the section the student failed is not represented in what they are told to review",
  );
});

test("every question a student got wrong can be revised from what the report gives them", () => {
  // A missed question that points at no unit is a dead end: the student is
  // told they were wrong and given nowhere to go. buildReport deliberately
  // does not carry explanations — the score page enriches them from the
  // content — so this checks the unit tag here and the prose below.
  const exam = FORMS[FORMS.length - 1];
  const ability = Object.fromEntries(SECTIONS.map(section => [section.id, 0.35]));
  const report = buildReport(exam, sit(exam, { label: "needs the report", ability, blankRate: 0.02 }, rng(8675309)));
  assert.ok(report.missed.length > 20, "too few missed questions to be a real check");
  for (const item of report.missed) {
    assert.ok(item.stem.trim().length > 0, `${item.id}: missed question has no stem to recognise it by`);
    assert.ok(item.categoryName, `${item.id}: no content category named`);
    assert.ok(item.skillName, `${item.id}: no reasoning skill named`);
    // CARS questions carry no unit by design; everything else must.
    if (item.section !== "cars") {
      assert.ok(item.unit, `${item.id}: missed question points at no unit to revise`);
    }
  }
});

/**
 * The score page shows "Why the key is right" and "Why your answer is wrong"
 * for each miss, enriching the report from the shipped content. If either is
 * missing or perfunctory, the student reaches that panel and learns nothing —
 * and because the enrichment happens in the page rather than in buildReport,
 * no report-level test can see it.
 */
test("every shipped question carries the prose the score page promises", () => {
  for (const exam of FORMS) {
    for (const section of exam.sections) {
      for (const question of section.questions) {
        assert.ok(
          question.explanation?.trim().length > 40,
          `${exam.id}/${section.id} ${question.id}: explanation too thin for the score page`,
        );
        const wrong = Object.entries(question.wrong ?? {});
        assert.equal(wrong.length, 3, `${exam.id} ${question.id}: expected a note on each of the three distractors`);
        for (const [letter, note] of wrong) {
          assert.ok(
            note?.trim().length > 20,
            `${exam.id} ${question.id}: the note on ${letter} says too little to explain the mistake`,
          );
          assert.notEqual(letter, question.correct, `${exam.id} ${question.id}: the key has a wrong-answer note`);
        }
      }
    }
  }
});
