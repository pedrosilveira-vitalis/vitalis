import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  QUICKFIRE_SECTIONS, ROUND_SIZE, SECONDS_PER_QUESTION,
  buildRound, deal, eligible, fitsInAQueue, scoreAnswer, shuffle, verdict,
} from "../lib/quickfire";

const dir = join(import.meta.dirname, "..", "app", "api", "practice", "generate");
const all = readdirSync(dir).filter(f => f.endsWith(".json"))
  .flatMap(f => JSON.parse(readFileSync(join(dir, f), "utf8")) as any[]);

test("the bank can actually fill the game", () => {
  const pool = eligible(all);
  // Seven a round: below this the thing repeats within a week and stops being a game.
  assert.ok(pool.length >= 200, `only ${pool.length} questions fit in a queue`);
  for (const section of QUICKFIRE_SECTIONS) {
    const n = pool.filter(q => q.section === section).length;
    assert.ok(n >= 40, `${section} has only ${n} queue-sized questions`);
  }
});

test("CARS is left out on purpose, not by accident", () => {
  assert.ok(!QUICKFIRE_SECTIONS.includes("cars" as never));
  // If someone later shortens a CARS passage to sneak it in, this fails and
  // asks them to read the reasoning in lib/quickfire.ts first.
  const shortCars = all.filter(q => q.section === "cars" && fitsInAQueue(q));
  assert.equal(shortCars.length, 0, "a CARS question is now queue-sized — was its passage cut?");
});

test("every served question fits on a phone without scrolling", () => {
  for (const q of eligible(all)) {
    assert.ok(q.question_text.length <= 220);
    for (const c of [q.choice_a, q.choice_b, q.choice_c, q.choice_d]) assert.ok(c.length <= 90);
  }
});

test("a round is spread across sections, not seven of one", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const round = buildRound(all, seed);
    assert.equal(round.length, ROUND_SIZE);
    const counts = new Map<string, number>();
    for (const q of round) counts.set(q.section, (counts.get(q.section) ?? 0) + 1);
    assert.ok(counts.size >= 3, `seed ${seed} drew only ${counts.size} section(s)`);
    assert.ok(Math.max(...counts.values()) <= 3, `seed ${seed} leaned on one section`);
  }
});

test("a round never repeats a question inside itself", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const ids = buildRound(all, seed).map(q => q.id);
    assert.equal(new Set(ids).size, ids.length, `seed ${seed} dealt a duplicate`);
  }
});

test("questions already seen are skipped until the bank runs dry", () => {
  const first = buildRound(all, 7).map(q => q.id);
  const second = buildRound(all, 7, first).map(q => q.id);
  assert.equal(first.filter(id => second.includes(id)).length, 0);
  // And an exhausted bank restarts rather than serving a short round.
  const everything = eligible(all).map(q => q.id);
  assert.equal(buildRound(all, 7, everything).length, ROUND_SIZE);
});

test("the same seed deals the same round", () => {
  assert.deepEqual(buildRound(all, 42).map(q => q.id), buildRound(all, 42).map(q => q.id));
  assert.notDeepEqual(buildRound(all, 42).map(q => q.id), buildRound(all, 43).map(q => q.id));
});

test("shuffle keeps every item exactly once", () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  const out = shuffle(items, 9);
  assert.deepEqual(out.slice().sort((a, b) => a - b), items);
});

test("being right always beats being fast", () => {
  // A correct answer at the buzzer outscores a wrong one answered instantly.
  assert.ok(scoreAnswer(true, 0, 0) > scoreAnswer(false, SECONDS_PER_QUESTION, 9));
  assert.equal(scoreAnswer(false, SECONDS_PER_QUESTION, 5), 0);
  // Speed is worth something, but less than half as much as correctness.
  assert.ok(scoreAnswer(true, SECONDS_PER_QUESTION, 0) <= scoreAnswer(true, 0, 0) * 1.5);
});

test("the combo cannot run away with the round", () => {
  const best = scoreAnswer(true, SECONDS_PER_QUESTION, 99);
  const opening = scoreAnswer(true, SECONDS_PER_QUESTION, 0) * 4;
  assert.ok(best < opening, "one late question outscores the first four");
  assert.equal(scoreAnswer(true, 10, 50), scoreAnswer(true, 10, 6), "combo is capped");
});

test("the end screen says something true about the round", () => {
  assert.match(verdict(ROUND_SIZE), /sweep/i);
  assert.match(verdict(0), /practice/i);
  assert.notEqual(verdict(7), verdict(2));
});

test("options move but their explanations move with them", () => {
  const pool = eligible(all);
  for (let seed = 1; seed <= 150; seed++) {
    const q = pool[seed % pool.length];
    const d = deal(q, seed);
    // The correct letter really does point at the correct text.
    const originalKey = (q as any)["choice_" + q.correct_answer.toLowerCase()];
    assert.equal(d.choices.find(c => c.letter === d.correct)!.text, originalKey);
    // Every choice still carries its own note, and the key carries none.
    for (const c of d.choices) {
      if (c.letter === d.correct) { assert.equal(c.note, null); continue; }
      const origin = ["A", "B", "C", "D"].find(L => (q as any)["choice_" + L.toLowerCase()] === c.text)!;
      assert.equal(c.note, q.wrongAnswerExplanations?.[origin] ?? null,
        `note did not follow its choice on ${q.id}`);
    }
    assert.equal(new Set(d.choices.map(c => c.text)).size, 4);
  }
});

test("the key does not sit in the same slot every time", () => {
  const q = eligible(all)[0];
  const slots = new Set(Array.from({ length: 40 }, (_, i) => deal(q, i + 1).correct));
  assert.ok(slots.size >= 3, "shuffling barely moves the answer");
});
