/**
 * Crossing: an endless lane-hopper with question gates.
 *
 * Original work, not a clone. The genre is a hopper — step forward through
 * lanes of moving hazards, do not get hit — and the things that make this one
 * Vitalis's are its own: a question gate every several rows that has to be
 * answered to go on, a run that ends on the third mistake whether that mistake
 * was a lorry or a distractor, and a score built from rows crossed plus
 * questions answered. None of another game's art, characters or names appear.
 *
 * All of the rules live here as pure functions over a plain state object. The
 * page draws that state and nothing more, so the parts worth trusting can be
 * tested without a browser.
 */

export const COLUMNS = 9;
export const LIVES = 3;
export const VISIBLE_ROWS = 11;

export type RowKind = "safe" | "road" | "rail";

export interface Vehicle {
  /** Left edge, in columns. Wraps through the world, so it may sit outside it. */
  x: number;
  width: number;
  /** Columns a second. Negative runs right to left. */
  speed: number;
}

export interface Row {
  index: number;
  kind: RowKind;
  vehicles: Vehicle[];
  /** Rail only: seconds until the train arrives, then how long it occupies the row. */
  warnAt?: number;
  /** A gate the player must answer to step onto this row. */
  gate: boolean;
}

export interface Crossing {
  rows: Row[];
  col: number;
  row: number;
  /** The furthest row reached, which is what scores: stepping back earns nothing. */
  furthest: number;
  lives: number;
  questionsRight: number;
  elapsed: number;
  /** Set while a gate is waiting on an answer; the world holds still. */
  pendingGate: number | null;
  over: boolean;
  seed: number;
}

/* ------------------------------------------------------------------ random */

/** splitmix32, so a seed reproduces a run exactly in a test. */
export function rng(seed: number) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0;
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0;
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------- world */

/**
 * Difficulty rises with distance, but only to a point.
 *
 * An endless game that keeps getting harder forever stops being a high-score
 * game and becomes a wall, so traffic speed and density settle at row 60 and
 * everything after that is the same challenge. What distinguishes a long run
 * then is concentration, which is the habit the mode is for.
 */
export function difficulty(rowIndex: number): number {
  return Math.min(1, Math.max(0, rowIndex / 60));
}

export function buildRow(index: number, random: () => number): Row {
  // The first rows are a runway: nobody should die before they have moved.
  if (index <= 2) return { index, kind: "safe", vehicles: [], gate: false };

  const hard = difficulty(index);
  const roll = random();
  const kind: RowKind = roll < 0.18 ? "safe" : roll < 0.86 ? "road" : "rail";

  // A gate roughly every six to fourteen rows, never two in a row.
  const gate = index > 4 && random() < 0.12;

  if (kind === "safe") return { index, kind, vehicles: [], gate };
  if (kind === "rail") {
    return { index, kind, vehicles: [], gate, warnAt: 1.4 + random() * 2.6 };
  }

  const direction = random() < 0.5 ? 1 : -1;
  const speed = direction * (1.6 + hard * 2.6 + random() * 1.2);
  const count = 1 + Math.floor(random() * (1 + hard * 2.4));
  const vehicles: Vehicle[] = [];
  const spacing = COLUMNS / count;
  for (let i = 0; i < count; i++) {
    vehicles.push({
      x: i * spacing + random() * (spacing * 0.5),
      width: 1 + Math.floor(random() * 2),
      speed,
    });
  }
  return { index, kind, vehicles, gate };
}

export function createCrossing(seed: number): Crossing {
  const random = rng(seed);
  const rows: Row[] = [];
  for (let i = 0; i < VISIBLE_ROWS + 6; i++) rows.push(buildRow(i, random));
  return {
    rows, col: Math.floor(COLUMNS / 2), row: 0, furthest: 0,
    lives: LIVES, questionsRight: 0, elapsed: 0,
    pendingGate: null, over: false, seed,
  };
}

/** Keeps rows available ahead of the player and drops ones long behind. */
export function ensureRows(state: Crossing): void {
  const needUpTo = state.row + VISIBLE_ROWS + 4;
  const random = rng(state.seed + state.rows.length * 7919);
  let last = state.rows[state.rows.length - 1];
  while (last.index < needUpTo) {
    const next = buildRow(last.index + 1, random);
    // Never two gates running: answering two questions to cross two rows reads
    // as a bug rather than a challenge.
    if (next.gate && last.gate) next.gate = false;
    state.rows.push(next);
    last = next;
  }
  if (state.rows.length > VISIBLE_ROWS + 40) {
    state.rows = state.rows.filter(row => row.index > state.row - 12);
  }
}

export const rowAt = (state: Crossing, index: number): Row | undefined =>
  state.rows.find(row => row.index === index);

/* ------------------------------------------------------------------ motion */

/** Where a vehicle sits after wrapping, as a span in columns. */
export function span(vehicle: Vehicle): [number, number] {
  const left = ((vehicle.x % COLUMNS) + COLUMNS) % COLUMNS;
  return [left, left + vehicle.width];
}

export function occupies(vehicle: Vehicle, column: number): boolean {
  const [left, right] = span(vehicle);
  // A vehicle crossing the world edge covers both ends of the row.
  if (right <= COLUMNS) return column + 1 > left && column < right;
  return column + 1 > left || column < right - COLUMNS;
}

export function trainActive(row: Row, elapsed: number): boolean {
  if (row.kind !== "rail" || row.warnAt === undefined) return false;
  const cycle = row.warnAt + 2.2;
  const phase = elapsed % cycle;
  return phase > row.warnAt;
}

/** True when the row is fatal to stand on right now. */
export function isHit(state: Crossing, row: Row, column: number): boolean {
  if (row.kind === "rail") return trainActive(row, state.elapsed);
  return row.vehicles.some(vehicle => occupies(vehicle, column));
}

/**
 * Advances the world. Returns the state for convenience; it is mutated.
 *
 * A gate freezes everything: a question is not a reason to be run over while
 * reading it.
 */
export function step(state: Crossing, dt: number): Crossing {
  if (state.over || state.pendingGate !== null) return state;
  state.elapsed += dt;
  for (const row of state.rows) {
    for (const vehicle of row.vehicles) vehicle.x += vehicle.speed * dt;
  }
  const here = rowAt(state, state.row);
  if (here && isHit(state, here, state.col)) loseLife(state);
  return state;
}

export function loseLife(state: Crossing): void {
  state.lives -= 1;
  if (state.lives <= 0) { state.over = true; return; }
  // Back to the last safe row, so a life is a setback rather than a restart.
  let retreat = state.row;
  while (retreat > 0) {
    const row = rowAt(state, retreat);
    if (row && row.kind === "safe") break;
    retreat -= 1;
  }
  state.row = Math.max(0, retreat);
}

export type Move = "forward" | "back" | "left" | "right";

/**
 * Moves the player, or raises a gate.
 *
 * Returns "gate" when the step is blocked pending a question, so the page
 * knows to ask one.
 */
export function move(state: Crossing, direction: Move): "moved" | "blocked" | "gate" {
  if (state.over || state.pendingGate !== null) return "blocked";
  if (direction === "left" || direction === "right") {
    const next = state.col + (direction === "left" ? -1 : 1);
    if (next < 0 || next >= COLUMNS) return "blocked";
    state.col = next;
  } else if (direction === "back") {
    if (state.row === 0) return "blocked";
    state.row -= 1;
  } else {
    const target = rowAt(state, state.row + 1);
    if (target?.gate) { state.pendingGate = target.index; return "gate"; }
    state.row += 1;
    state.furthest = Math.max(state.furthest, state.row);
  }
  ensureRows(state);
  const here = rowAt(state, state.row);
  if (here && isHit(state, here, state.col)) loseLife(state);
  return "moved";
}

/** Resolves a gate. A wrong answer costs a life, the same as a lorry. */
export function answerGate(state: Crossing, correct: boolean): void {
  const index = state.pendingGate;
  if (index === null) return;
  const row = rowAt(state, index);
  if (row) row.gate = false;
  state.pendingGate = null;
  if (correct) {
    state.questionsRight += 1;
    state.row = index;
    state.furthest = Math.max(state.furthest, state.row);
    ensureRows(state);
  } else {
    loseLife(state);
  }
}

/**
 * Rows crossed, plus a great deal for each question.
 *
 * A question is worth 25 rows because the questions are the point. Someone who
 * hops well and answers badly should not beat someone who answers well and
 * hops adequately.
 */
export function score(state: Crossing): number {
  return state.furthest * 10 + state.questionsRight * 250;
}
