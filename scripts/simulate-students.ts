/**
 * Sit every exam with a cohort of invented students and check the product
 * holds up.
 *
 * This is not a market test and cannot be one: a simulated student's opinion
 * of Vitalis is worth nothing, because I would be writing both the opinion and
 * the thing being judged. What a simulation CAN do is exercise the scoring
 * path with thousands of realistic answer sheets and see whether the numbers
 * and the advice behave — which is the part a real student would complain
 * about first, and the part no unit test reaches, because a unit test feeds it
 * three hand-made answers.
 *
 * Each student has a latent ability per section. For each question, the chance
 * of getting it right comes from that ability and the question's difficulty,
 * and a wrong answer picks a distractor rather than being "not the key" — so
 * the answer sheets look like answer sheets.
 *
 * Run: node --experimental-strip-types scripts/simulate-students.ts [cohort]
 */
import { EXAMS, loadExam } from "../lib/exams/registry.ts";
import { buildReport } from "../lib/exams/score.ts";
import { SECTIONS } from "../lib/exams/blueprint.ts";
import type { Attempt, ExamQuestion, FullLengthExam } from "../lib/exams/types.ts";

/** Deterministic, so a surprising run can be re-run and inspected. */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Chance of a correct answer. Ability 0 is a student who knows nothing and
 * guesses; ability 1 is one who gets everything they have time for. The
 * difficulty terms are the drop a harder question causes, and the floor of
 * 0.25 is the four-choice guess nobody can do worse than by chance.
 */
const PENALTY: Record<string, number> = { easy: 0.0, medium: 0.17, hard: 0.34 };

function chance(ability: number, difficulty: string): number {
  const base = 0.25 + 0.72 * ability;
  return Math.max(0.2, Math.min(0.97, base - (PENALTY[difficulty] ?? 0.17) * (1.2 - ability)));
}

type Student = { name: string; ability: Record<string, number>; blankRate: number };

/**
 * Five students spanning the range a prep product actually sees, plus two
 * edge cases that exist to break things rather than to be realistic.
 */
function cohort(count: number, random: () => number): Student[] {
  const archetypes: { name: string; mean: number; blankRate: number }[] = [
    { name: "first diagnostic", mean: 0.28, blankRate: 0.06 },
    { name: "mid-prep", mean: 0.48, blankRate: 0.03 },
    { name: "strong", mean: 0.68, blankRate: 0.01 },
    { name: "top", mean: 0.85, blankRate: 0.0 },
    { name: "uneven — strong science, weak CARS", mean: 0.6, blankRate: 0.02 },
  ];
  const students: Student[] = [];
  for (let index = 0; index < count; index += 1) {
    const archetype = archetypes[index % archetypes.length];
    const ability: Record<string, number> = {};
    for (const section of SECTIONS) {
      // A real student is uneven across sections; this is the spread.
      let value = archetype.mean + (random() - 0.5) * 0.18;
      if (archetype.name.startsWith("uneven") && section.id === "cars") value -= 0.3;
      ability[section.id] = Math.max(0.05, Math.min(0.97, value));
    }
    students.push({ name: archetype.name, ability, blankRate: archetype.blankRate });
  }
  return students;
}

function answerSheet(exam: FullLengthExam, student: Student, random: () => number): Attempt {
  const answers: Record<string, string> = {};
  for (const section of exam.sections) {
    const ability = student.ability[section.id] ?? 0.4;
    for (const question of section.questions) {
      if (random() < student.blankRate) continue; // ran out of time
      const letters = Object.keys(question.choices);
      if (random() < chance(ability, question.difficulty)) {
        answers[question.id] = question.correct;
      } else {
        // A wrong answer is a distractor, not an absence of the key.
        const wrong = letters.filter(letter => letter !== question.correct);
        answers[question.id] = wrong[Math.floor(random() * wrong.length)];
      }
    }
  }
  return {
    id: `sim-${Math.floor(random() * 1e9)}`,
    examId: exam.id,
    email: "sim@vitalis.test",
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    sectionIndex: exam.sections.length,
    secondsRemaining: 0,
    answers,
    sectionStates: exam.sections.map(section => ({ id: section.id, secondsRemaining: 0, submittedAt: new Date().toISOString() })),
  } as Attempt;
}

const problems: string[] = [];
function expect(condition: boolean, message: string) {
  if (!condition) problems.push(message);
}

async function main() {
  const perExam = Number(process.argv[2] ?? 40);
  const random = rng(20261209);
  const students = cohort(perExam, random);
  const ready = EXAMS.filter(exam => exam.ready);

  console.log(`simulating ${students.length} students × ${ready.length} forms\n`);

  const totals: number[] = [];

  for (const summary of ready) {
    const exam = await loadExam(summary.id);
    const scores: number[] = [];
    let guidanceGiven = 0;
    let missedListed = 0;

    for (const student of students) {
      const attempt = answerSheet(exam, student, random);
      const report = buildReport(exam, attempt);

      expect(report.total !== null, `${summary.id}: a completed attempt scored null`);
      if (report.total !== null) {
        scores.push(report.total);
        totals.push(report.total);
        expect(report.total >= 472 && report.total <= 528, `${summary.id}: total ${report.total} outside 472-528`);
      }
      expect(report.sections.length === 4, `${summary.id}: report has ${report.sections.length} sections`);
      for (const section of report.sections) {
        expect(section.scaled >= 118 && section.scaled <= 132, `${summary.id}/${section.short}: scaled ${section.scaled} outside 118-132`);
        expect(section.correct <= section.total, `${summary.id}/${section.short}: more correct than questions`);
      }
      if (report.guidance?.length) guidanceGiven += 1;
      missedListed += report.missed.length;
    }

    scores.sort((a, b) => a - b);
    const mean = scores.reduce((sum, value) => sum + value, 0) / scores.length;
    console.log(
      `${summary.id.padEnd(4)} mean ${mean.toFixed(1)}  range ${scores[0]}-${scores[scores.length - 1]}  ` +
        `median ${scores[Math.floor(scores.length / 2)]}  guidance ${guidanceGiven}/${students.length}  ` +
        `avg missed listed ${(missedListed / students.length).toFixed(0)}`,
    );
  }

  // The same ability should not score wildly differently across forms, or the
  // five forms are not interchangeable and a student's progress graph is noise.
  const perExamMeans: number[] = [];
  for (const summary of ready) {
    const exam = await loadExam(summary.id);
    const fixed = cohort(perExam, rng(99));
    const sub = fixed.map(student => buildReport(exam, answerSheet(exam, student, rng(7))).total).filter((value): value is number => value !== null);
    perExamMeans.push(sub.reduce((sum, value) => sum + value, 0) / sub.length);
  }
  const spread = Math.max(...perExamMeans) - Math.min(...perExamMeans);
  console.log(`\nsame cohort across forms: means ${perExamMeans.map(value => value.toFixed(1)).join(", ")} — spread ${spread.toFixed(1)} points`);
  expect(spread <= 4, `forms are not equivalent: the same cohort scores ${spread.toFixed(1)} points apart`);

  // Edge cases, which is where a score report usually breaks.
  const first = await loadExam(ready[0].id);
  const every: ExamQuestion[] = first.sections.flatMap(section => section.questions);
  const blank = { ...answerSheet(first, cohort(1, rng(1))[0], rng(1)), answers: {} } as Attempt;
  const perfect = {
    ...blank,
    answers: Object.fromEntries(every.map(question => [question.id, question.correct])),
  } as Attempt;

  const blankReport = buildReport(first, blank);
  const perfectReport = buildReport(first, perfect);
  console.log(`all blank → ${blankReport.total}, all correct → ${perfectReport.total}`);
  expect(perfectReport.total === 528, `a perfect paper scored ${perfectReport.total}, not 528`);
  expect(blankReport.missed.length === every.length, "a blank paper did not list every question as missed");

  console.log(`\n${totals.length} attempts scored`);
  if (problems.length === 0) {
    console.log("no problems found");
  } else {
    console.log(`${problems.length} problem(s):`);
    for (const problem of [...new Set(problems)]) console.log(`  - ${problem}`);
    process.exitCode = 1;
  }
}

await main();
