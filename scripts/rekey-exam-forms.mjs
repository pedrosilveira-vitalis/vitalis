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
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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

const NUMERIC = /^-?\d[\d,]*\.?\d*/;

/** Why a question's choices cannot be reordered, or null if they can. */
function fixedOrder(choices) {
  const values = LETTERS.map(letter => (choices[letter] ?? "").trim());
  const numbers = values.map(value => NUMERIC.exec(value));
  if (numbers.every(Boolean) && new Set(numbers.map(match => match[0])).size === 4) return "numeric";
  if (values.some(value => /^(I{1,3}|IV)\b/.test(value))) return "roman";
  const labelled = values.filter(value => /^(Group|Condition|Subject|Sample|Patient|Strain|Culture|Line)\s/.test(value));
  if (labelled.length >= 3) return "labelled";
  return null;
}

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

    for (const question of data.questions) {
      const reason = fixedOrder(question.choices) ?? (namesALetter(question) ? "names a letter" : null);
      if (reason) {
        held += 1;
        reasons[reason] = (reasons[reason] ?? 0) + 1;
        used[question.correct] += 1;
        recent.push(question.correct);
        continue;
      }

      const banned = recent.length >= 2 && recent.at(-1) === recent.at(-2) ? recent.at(-1) : null;
      const allowed = LETTERS.filter(letter => letter !== banned);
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
    }

    if (write) writeFileSync(path, `${JSON.stringify(data, null, 1)}\n`);
  }
}

console.log(`${moved} keys moved, ${held} left alone`);
for (const [reason, count] of Object.entries(reasons)) console.log(`  ${reason}: ${count}`);
console.log(write ? "written" : "dry run - pass --write to apply");
