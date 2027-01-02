import test from "node:test";
import assert from "node:assert/strict";
import {
  COLUMNS, LIVES, answerGate, buildRow, createCrossing, difficulty, ensureRows,
  isHit, move, occupies, rowAt, rng, score, span, step, trainActive,
} from "../lib/arcade/crossing";

test("the first rows are a runway nobody can die on", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const state = createCrossing(seed);
    for (let row = 0; row <= 2; row++) {
      const here = rowAt(state, row)!;
      assert.equal(here.kind, "safe", `seed ${seed} put a hazard on row ${row}`);
      assert.equal(here.gate, false);
    }
  }
});

test("a run always has somewhere to go", () => {
  // Every row must be crossable from some column, or the run is unwinnable
  // through no fault of the player.
  for (let seed = 1; seed <= 60; seed++) {
    const state = createCrossing(seed);
    for (const row of state.rows) {
      if (row.kind !== "road") continue;
      const open = Array.from({ length: COLUMNS }, (_, c) => c)
        .filter(c => !row.vehicles.some(v => occupies(v, c)));
      assert.ok(open.length > 0, `seed ${seed} row ${row.index} is walled off`);
    }
  }
});

test("a vehicle crossing the world edge covers both ends", () => {
  const wrapping = { x: COLUMNS - 1, width: 3, speed: 1 };
  assert.ok(occupies(wrapping, COLUMNS - 1), "should cover the last column");
  assert.ok(occupies(wrapping, 0), "should cover the first column");
  assert.ok(!occupies(wrapping, 4), "should not cover the middle");
  const [left] = span({ x: COLUMNS * 3 + 2, width: 1, speed: 1 });
  assert.equal(left, 2, "x should wrap into the world");
  const [negative] = span({ x: -1, width: 1, speed: 1 });
  assert.equal(negative, COLUMNS - 1, "a negative x should wrap too");
});

test("difficulty rises and then settles", () => {
  assert.equal(difficulty(0), 0);
  assert.ok(difficulty(30) > difficulty(10));
  assert.equal(difficulty(60), 1);
  assert.equal(difficulty(600), 1, "difficulty must stop climbing or it becomes a wall");
});

test("the world holds still while a question is up", () => {
  const state = createCrossing(5);
  state.rows.forEach(row => { if (row.index === state.row + 1) row.gate = true; });
  assert.equal(move(state, "forward"), "gate");
  const before = JSON.stringify(state.rows.map(r => r.vehicles.map(v => v.x)));
  step(state, 1.5);
  assert.equal(JSON.stringify(state.rows.map(r => r.vehicles.map(v => v.x))), before,
    "traffic moved while the player was reading a question");
  assert.equal(state.elapsed, 0, "the clock ran during a question");
});

test("answering right advances, answering wrong costs a life", () => {
  const state = createCrossing(9);
  const target = state.row + 1;
  rowAt(state, target)!.gate = true;
  move(state, "forward");
  answerGate(state, true);
  assert.equal(state.row, target);
  assert.equal(state.questionsRight, 1);
  assert.equal(state.lives, LIVES);
  assert.equal(state.pendingGate, null);
  assert.equal(rowAt(state, target)!.gate, false, "an answered gate must not ask again");

  const other = createCrossing(11);
  rowAt(other, other.row + 1)!.gate = true;
  move(other, "forward");
  answerGate(other, false);
  assert.equal(other.lives, LIVES - 1);
  assert.equal(other.pendingGate, null);
});

test("losing a life retreats to safety rather than restarting", () => {
  const state = createCrossing(3);
  state.row = 8; state.furthest = 8;
  // Make the row under the player lethal and everything below it safe.
  const here = rowAt(state, 8)!;
  here.kind = "road";
  here.vehicles = [{ x: state.col, width: 1, speed: 0 }];
  rowAt(state, 7)!.kind = "safe";
  rowAt(state, 7)!.vehicles = [];
  step(state, 0.1);
  assert.equal(state.lives, LIVES - 1);
  assert.ok(state.row < 8, "the player should be pushed back");
  assert.equal(rowAt(state, state.row)!.kind, "safe", "pushed back onto a hazard");
  assert.equal(state.furthest, 8, "progress already earned should not be taken away");
});

test("three mistakes end the run", () => {
  const state = createCrossing(13);
  for (let i = 0; i < LIVES; i++) {
    assert.equal(state.over, false);
    rowAt(state, state.row + 1)!.gate = true;
    move(state, "forward");
    answerGate(state, false);
  }
  assert.equal(state.over, true);
  assert.equal(move(state, "forward"), "blocked", "a finished run must not keep playing");
});

test("stepping backwards earns nothing", () => {
  const state = createCrossing(17);
  for (let i = 0; i < 4; i++) { if (state.pendingGate === null) move(state, "forward"); }
  const high = state.furthest;
  move(state, "back");
  move(state, "forward");
  assert.equal(state.furthest, high, "walking a row twice should not score twice");
});

test("the player cannot leave the road", () => {
  const state = createCrossing(21);
  for (let i = 0; i < COLUMNS * 2; i++) move(state, "left");
  assert.equal(state.col, 0);
  for (let i = 0; i < COLUMNS * 2; i++) move(state, "right");
  assert.equal(state.col, COLUMNS - 1);
});

test("a train warns before it arrives", () => {
  const row = buildRow(30, rng(4));
  row.kind = "rail"; row.warnAt = 2;
  assert.equal(trainActive(row, 0), false, "a train must not arrive unannounced");
  assert.equal(trainActive(row, 1.9), false);
  assert.equal(trainActive(row, 2.5), true);
  assert.equal(trainActive(row, 10), false, "the row should clear again");
});

test("rows keep coming, and old ones are dropped", () => {
  const state = createCrossing(29);
  for (let i = 0; i < 80; i++) {
    state.pendingGate = null;
    if (rowAt(state, state.row + 1)) { state.row += 1; state.furthest = state.row; }
    ensureRows(state);
    assert.ok(rowAt(state, state.row + 1), `ran out of world at row ${state.row}`);
  }
  assert.ok(state.rows.length < 120, "rows are accumulating without bound");
});

test("questions outweigh hopping", () => {
  const hopper = createCrossing(1); hopper.furthest = 40; hopper.questionsRight = 0;
  const thinker = createCrossing(1); thinker.furthest = 12; thinker.questionsRight = 4;
  assert.ok(score(thinker) > score(hopper),
    "a player who answers well should beat one who only hops well");
  assert.equal(score(createCrossing(1)), 0, "a run that went nowhere scores nothing");
});

test("a seed replays exactly", () => {
  const shape = (seed: number) => createCrossing(seed).rows
    .map(r => `${r.kind}${r.gate ? "!" : ""}${r.vehicles.length}`).join(",");
  assert.equal(shape(77), shape(77));
  assert.notEqual(shape(77), shape(78));
});

test("a gate never blocks the row the player is standing on", () => {
  // Two gates in a row would ask two questions for two steps, which reads as a bug.
  for (let seed = 1; seed <= 60; seed++) {
    const state = createCrossing(seed);
    for (let i = 0; i < 60; i++) ensureRows(state), state.row = Math.min(state.row + 1, state.rows.at(-1)!.index - 5);
    const gates = state.rows.filter(r => r.gate).map(r => r.index).sort((a, b) => a - b);
    for (let i = 1; i < gates.length; i++) {
      assert.notEqual(gates[i] - gates[i - 1], 1, `seed ${seed} has gates on rows ${gates[i - 1]} and ${gates[i]}`);
    }
  }
});
