import type { Question } from "@/lib/practice";

/**
 * Quickfire: a round of questions short enough to answer standing in a queue.
 *
 * The constraint that shapes everything here is the thumb, not the syllabus. A
 * student with ninety seconds and one hand cannot read a stimulus, scroll, and
 * compare four long options, so a question only qualifies if the whole thing
 * fits on a phone screen at once. Measured against the bundled bank, these
 * limits admit 417 of 808 questions across the three content sections.
 *
 * CARS is deliberately absent, and that is a judgement rather than an
 * oversight. Every CARS question in the bank carries a passage of about 400
 * words, because that is what the real section is: the skill being tested is
 * sustained reading, and a version of it that fits in a queue would not be
 * CARS. Shortening the passage would make an easier question wearing the name,
 * which teaches students the wrong thing about the section they most need to
 * respect. CARS stays in practice and in the full-lengths, where it has room.
 */
export const QUICKFIRE_LIMITS = { passageWords: 40, stemChars: 220, choiceChars: 90 } as const;
export const ROUND_SIZE = 7;
export const SECONDS_PER_QUESTION = 25;

export const QUICKFIRE_SECTIONS = ["bio-biochem", "chem-phys", "psych-soc"] as const;
export type QuickfireSection = (typeof QUICKFIRE_SECTIONS)[number];

export function fitsInAQueue(q: Question): boolean {
  // A table or a plot cannot be read one-handed on a phone between two people
  // in a queue, whatever its word count, so figure questions stay in practice
  // and in the exams where there is room for them.
  if ((q as { passage?: { figure?: unknown } }).passage?.figure) return false;
  const passage = (q as { passage?: { content?: string } }).passage?.content ?? "";
  if (passage.trim() && passage.trim().split(/\s+/).length > QUICKFIRE_LIMITS.passageWords) return false;
  if (q.question_text.length > QUICKFIRE_LIMITS.stemChars) return false;
  const choices = [q.choice_a, q.choice_b, q.choice_c, q.choice_d];
  return choices.every(c => c.length <= QUICKFIRE_LIMITS.choiceChars);
}

export function eligible(all: Question[]): Question[] {
  return all.filter(q => QUICKFIRE_SECTIONS.includes(q.section as QuickfireSection) && fitsInAQueue(q));
}

/** Deterministic shuffle, so a seed reproduces a round exactly in a test. */
export function shuffle<T>(items: T[], seed: number): T[] {
  const out = items.slice();
  // splitmix32. An xorshift seeded with 1, 2, 3... barely differs between
  // consecutive seeds, which left the answer sitting in the same slot round
  // after round: randomisation a student can predict is not randomisation.
  let state = (seed >>> 0) || 1;
  const next = () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0;
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0;
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * A round spreads itself across the sections rather than taking the first N of
 * a shuffle, which on an unlucky seed deals seven physics questions and reads
 * as a broken feature.
 */
export function buildRound(all: Question[], seed: number, seen: string[] = [], size = ROUND_SIZE): Question[] {
  const skip = new Set(seen);
  const pool = eligible(all);
  const unseen = pool.filter(q => !skip.has(q.id));
  // Exhausting the bank restarts it rather than returning a short round.
  const source = unseen.length >= size ? unseen : pool;
  const bySection = new Map<string, Question[]>();
  for (const q of shuffle(source, seed)) {
    const list = bySection.get(q.section) ?? [];
    list.push(q); bySection.set(q.section, list);
  }
  const order = QUICKFIRE_SECTIONS.filter(s => bySection.has(s));
  const round: Question[] = [];
  for (let i = 0; round.length < size && i < size * 4; i++) {
    const list = bySection.get(order[i % order.length]);
    const next = list?.shift();
    if (next) round.push(next);
    else if (order.every(s => !(bySection.get(s) ?? []).length)) break;
  }
  return round.slice(0, size);
}

/**
 * Speed is worth points, but never more than being right: a correct answer at
 * the buzzer still outscores a fast wrong one, which is zero. The combo caps at
 * three so a good run cannot make the last question worth more than the first
 * four together.
 */
export function scoreAnswer(correct: boolean, secondsLeft: number, streak: number): number {
  if (!correct) return 0;
  const speed = Math.max(0, Math.min(SECONDS_PER_QUESTION, secondsLeft));
  const base = 100 + Math.round((speed / SECONDS_PER_QUESTION) * 50);
  return base * Math.min(3, 1 + Math.floor(streak / 2));
}

export function verdict(correct: number, size = ROUND_SIZE): string {
  const share = correct / size;
  if (share === 1) return "Clean sweep.";
  if (share >= 0.7) return "Strong round.";
  if (share >= 0.4) return "Worth the queue.";
  return "Rough round — that is what practice is for.";
}

export type Dealt = {
  id: string; section: string; unit: string | null; passage: string | null; stem: string;
  choices: { letter: "A" | "B" | "C" | "D"; text: string; note: string | null }[];
  correct: "A" | "B" | "C" | "D"; explanation: string;
};

const LETTERS = ["A", "B", "C", "D"] as const;

/**
 * Deals one question with its options in a fresh order.
 *
 * Shuffling the stem order alone is not randomisation a student can feel: the
 * same question always arriving with the same answer in slot C is memorable,
 * and on a second pass they recognise the shape rather than the chemistry.
 *
 * The subtlety is that every wrong answer carries its own note explaining why
 * it is wrong, and those notes are keyed by letter. Moving a choice without
 * moving its note attaches an explanation to a different option, which is
 * worse than no explanation at all, so the note travels with the text here and
 * a test holds that pairing.
 */
export function deal(q: Question, seed: number): Dealt {
  const source = LETTERS.map(letter => ({
    text: (q as unknown as Record<string, string>)["choice_" + letter.toLowerCase()],
    note: q.correct_answer === letter ? null : (q.wrongAnswerExplanations?.[letter] ?? null),
    wasCorrect: q.correct_answer === letter,
  }));
  const order = shuffle(source, seed);
  const choices = order.map((c, i) => ({ letter: LETTERS[i], text: c.text, note: c.note }));
  const correct = LETTERS[order.findIndex(c => c.wasCorrect)];
  return {
    id: q.id, section: q.section, unit: q.unit ?? null,
    passage: (q as { passage?: { content?: string } }).passage?.content ?? null,
    stem: q.question_text, choices, correct, explanation: q.explanation,
  };
}
