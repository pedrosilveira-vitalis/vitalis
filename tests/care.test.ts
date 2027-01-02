import test from "node:test";
import assert from "node:assert/strict";
import {
  DECAY, ITEMS, MAX_NEED, NEEDS, answer, canAfford, careScore, createCare,
  lowest, pressure, tick, unlocked, useItem, type Need,
} from "../lib/arcade/care";

test("the only way to care for Nori is to answer questions", () => {
  const state = createCare();
  // Spend the starting token, then there is nothing left to do but study.
  assert.ok(useItem(state, "kelp"));
  assert.equal(state.tokens, 0);
  assert.equal(useItem(state, "kelp"), false, "an item was bought with no tokens");
  answer(state, true);
  assert.equal(state.tokens, 1);
  assert.ok(useItem(state, "kelp"));
});

test("a wrong answer costs nothing but earns nothing", () => {
  const state = createCare();
  const before = { ...state.needs };
  assert.equal(answer(state, false), 0);
  assert.equal(state.tokens, 1, "a wrong answer must not take a token away");
  assert.deepEqual(state.needs, before, "a wrong answer must not hurt Nori");
  assert.equal(state.answered, 1);
  assert.equal(state.correct, 0);
});

test("needs fall over time and a run ends when one runs out", () => {
  const state = createCare();
  tick(state, 1);
  for (const need of NEEDS) assert.ok(state.needs[need] < 72);
  assert.equal(state.over, false);
  tick(state, 600);
  assert.equal(state.over, true);
  assert.ok(state.failed !== null, "the end screen needs to name what gave out");
  assert.equal(state.needs[state.failed!], 0);
});

test("hunger leads, because feeding is the loop people expect", () => {
  assert.ok(DECAY.fed > DECAY.rested);
  assert.ok(DECAY.fed > DECAY.focused);
});

test("a finished run stops running", () => {
  const state = createCare();
  tick(state, 600);
  const snapshot = JSON.stringify(state);
  tick(state, 10);
  assert.equal(answer(state, true), 0, "a finished run kept paying out");
  assert.equal(useItem(state, "kelp"), false);
  assert.equal(JSON.stringify(state), snapshot, "a finished run changed");
});

test("items unlock as you get questions right", () => {
  const state = createCare();
  const early = unlocked(state).map(item => item.id);
  assert.ok(early.includes("kelp"), "there must be something to buy at the start");
  assert.ok(!early.includes("feast"), "the best item should not be available immediately");
  state.correct = 20;
  assert.ok(unlocked(state).map(item => item.id).includes("feast"));
  // Affording is not the same as having unlocked.
  const locked = createCare();
  locked.tokens = 99;
  assert.equal(canAfford(locked, ITEMS.find(i => i.id === "feast")!), false);
});

test("nothing restores everything", () => {
  for (const item of ITEMS) {
    const total = NEEDS.reduce((sum, need) => sum + (item.effects[need] ?? 0), 0);
    assert.ok(total < MAX_NEED * NEEDS.length,
      `${item.id} is a button that wins the game`);
  }
  // And the better items genuinely cost more than the cheap ones.
  const sorted = [...ITEMS].sort((a, b) => a.unlockAt - b.unlockAt);
  assert.ok(sorted[sorted.length - 1].cost > sorted[0].cost);
});

test("a need cannot be pushed past full or below nothing", () => {
  const state = createCare();
  state.tokens = 50; state.correct = 50;
  for (let i = 0; i < 8; i++) useItem(state, "soup");
  assert.ok(state.needs.fed <= MAX_NEED, "a need went over full");
  for (const need of NEEDS) assert.ok(state.needs[need] >= 0);
});

test("a trade-off item can end the run, so it is a real decision", () => {
  const state = createCare();
  state.tokens = 9; state.correct = 20;
  state.needs.rested = 5;
  // Coffee takes rest away; taking it on an empty tank is a mistake, not a freebie.
  useItem(state, "coffee");
  assert.equal(state.over, true);
  assert.equal(state.failed, "rested");
});

test("pressure rises and then settles", () => {
  assert.equal(pressure(0), 1);
  assert.ok(pressure(60) > pressure(10));
  assert.equal(pressure(180), 2.5);
  assert.equal(pressure(100000), 2.5, "decay must stop accelerating or nothing is survivable");
});

test("studying outscores idling", () => {
  const idler = createCare(); idler.elapsed = 300; idler.correct = 0;
  const student = createCare(); student.elapsed = 90; student.correct = 8;
  assert.ok(careScore(student) > careScore(idler));
  assert.equal(careScore(createCare()), 0);
});

test("the neediest need is the one reported", () => {
  const state = createCare();
  state.needs = { fed: 80, rested: 12, focused: 55 } as Record<Need, number>;
  assert.equal(lowest(state), "rested");
});
