#!/usr/bin/env node
/**
 * Give each form its own answer key, instead of all five sharing one.
 *
 * Every section was keyed with `plan-answer-key.mjs <n>`, which is
 * deterministic: the same count returns the same sequence. Five forms, four
 * sections, one planner — so the keys landed in the same positions every
 * time. Measured across the shipped forms, Psych/Soc is identical in all
 * five, Bio/Biochem in four, CARS in three.
 *
 * What that costs is the point of selling five forms. A student who sits
 * Full-Length 1 and keeps their answer sheet can transcribe it onto
 * Full-Length 5's Psych/Soc and score 100% without reading a question. The
 * letter distribution was checked, the run length was checked, and nobody
 * compared one form against another.
 *
 * This permutes the choices of the questions whose order is free, so the key
 * falls somewhere new, seeded per form and section. It will not touch a set
 * whose order is fixed by its content:
 *
 *   numeric  — choices must ascend or descend, so the key sits where the true
 *              value falls and moving it would break the ordering rule
 *   roman    — the ladder I only / II only / I and II only / I, II and III is
 *              a convention a student reads as structure
 *   labelled — Group A, Condition 2, Patient W carry their own order
 *
 * Those keep their keys and are reported, because decorrelating them means
 * changing the underlying numbers, which is authoring work rather than a
 * permutation.
 *
 * Usage: node scripts/rekey-exam-forms.mjs [--write]
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixedOrderReason } from "../lib/exams/choice-order.mjs";
import { serialise } from "./write-exam-json.mjs";

const ROOT = join(import.meta.dirname, "..", "lib", "exams", "content");
const FORMS = ["fl1", "fl2", "fl3", "fl4", "fl5"];
const SECTIONS = ["chem-phys", "cars", "bio-biochem", "psych-soc"];
const LETTERS = ["A", "B", "C", "D"];
const write = process.argv.includes("--write");

/** Deterministic per form and section, so a rerun reproduces the same forms. */
function rng(seed) {
  let state = [...seed].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 2166136261);
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Which questions an arithmetic verifier pins to a slot.
 *
 * Several verifiers assert that the choice in a named slot equals a particular
 * wrong computation — `choice("bb5-p1-q3", "B")` is the distractor that divides
 * the wrong way round. Permuting such a question moves that text to another
 * slot and the verifier fails, which is exactly how the first attempt at this
 * broke three of them.
 *
 * Read out of the verifiers themselves rather than listed by hand, so a new
 * pin added later is respected without anyone remembering to come back here.
 * Measured against the current suite this holds 39 questions of 1,150.
 */
function pinnedBySlot() {
  const dir = import.meta.dirname;
  const pinned = new Set();
  for (const file of readdirSync(dir).filter(name => /^verify-exam-arithmetic.*\.py$/.test(name))) {
    const source = readFileSync(join(dir, file), "utf8");
    // Any line that names a question and a letter together pins that slot.
    // Three separate forms of it have turned up — choice("id", "B"), a model()
    // assertion on ["correct"], and the clash guard's allowlist of
    // (id, letter, figure) triples — so match the shape rather than the idiom.
    for (const line of source.split("\n")) {
      if (!/["']([A-D])["']/.test(line)) continue;
      for (const match of line.matchAll(/["']([a-z]+\d*-p\d+-q\d+)["']/g)) pinned.add(match[1]);
    }
  }
  return pinned;
}
const PINNED = pinnedBySlot();

/**
 * A question that names a letter in its own prose cannot be permuted either:
 * "the reasoning in choice C" would point at a different choice afterwards.
 */
function namesALetter(question) {
  const prose = [question.stem, question.explanation, ...Object.values(question.wrong ?? {})].join(" ");
  return /\b(choice|option|answer)\s+[A-D]\b/i.test(prose);
}

let moved = 0;
let held = 0;
const reasons = {};

for (const form of FORMS) {
  for (const section of SECTIONS) {
    const path = join(ROOT, form, `${section}.json`);
    const data = JSON.parse(readFileSync(path, "utf8"));
    const random = rng(`${form}/${section}`);

    /**
     * Plan the target key as we go, rather than shuffling each question
     * independently. A free shuffle decorrelates the forms but throws away two
     * properties that were already right: it pushed the longest run of one
     * letter from 2 up to 7, and let one letter drift to 32% of a form.
     *
     * So each permutable question is given the least-used letter that would
     * not make a third in a row, with the seed breaking ties. Questions whose
     * order is fixed keep their key and still count toward the tallies, so the
     * planner works around them instead of fighting them.
     */
    const used = { A: 0, B: 0, C: 0, D: 0 };
    const recent = [];

    const why = question => fixedOrderReason(question.choices)
      ?? (namesALetter(question) ? "names a letter" : null)
      ?? (PINNED.has(question.id) ? "pinned by a verifier" : null);

    /**
     * The keys of the questions ahead that cannot move.
     *
     * Banning a third letter in a row is not enough on its own: a permutable
     * question can be given a letter that only becomes a run of three once the
     * held question after it contributes its own, unmovable key. The first
     * run of this script did exactly that and failed the run-length check, so
     * the planner now looks at what is coming before it commits.
     */
    const heldAhead = data.questions.map(q => (why(q) ? q.correct : null));

    data.questions.forEach((question, position) => {
      const reason = why(question);
      if (reason) {
        held += 1;
        reasons[reason] = (reasons[reason] ?? 0) + 1;
        used[question.correct] += 1;
        recent.push(question.correct);
        return;
      }

      const wouldRun = letter =>
        (recent.at(-1) === letter && recent.at(-2) === letter) ||
        (recent.at(-1) === letter && heldAhead[position + 1] === letter) ||
        (heldAhead[position + 1] === letter && heldAhead[position + 2] === letter);
      const allowed = LETTERS.filter(letter => !wouldRun(letter));
      const fewest = Math.min(...allowed.map(letter => used[letter]));
      const candidates = allowed.filter(letter => used[letter] === fewest);
      const target = candidates[Math.floor(random() * candidates.length)];

      // Swap the key into the target slot and leave the rest where they are:
      // a single transposition is the smallest change that moves the key, and
      // it keeps distractors away from positions a reader may remember.
      if (target !== question.correct) {
        const choices = { ...question.choices };
        const wrong = { ...(question.wrong ?? {}) };
        [choices[target], choices[question.correct]] = [choices[question.correct], choices[target]];
        const displaced = wrong[target];
        delete wrong[target];
        if (displaced !== undefined) wrong[question.correct] = displaced;
        question.choices = choices;
        question.wrong = wrong;
        question.correct = target;
        moved += 1;
      }
      used[target] += 1;
      recent.push(target);
    });

    if (write) writeFileSync(path, serialise(data));
  }
}

console.log(`${moved} keys moved, ${held} left alone`);
for (const [reason, count] of Object.entries(reasons)) console.log(`  ${reason}: ${count}`);
console.log(write ? "written" : "dry run - pass --write to apply");
