/**
 * Nori's Day: keep the mascot well while you study.
 *
 * Three needs fall steadily. Answering questions earns tokens, tokens buy the
 * things that lift them, and better answers unlock better things. The run ends
 * when any need reaches zero.
 *
 * The design rule behind every number here: the only way to get tokens is to
 * answer a question, so the only way to keep Nori well is to keep studying.
 * A care game that can be won by tapping the feed button is a tapping game
 * with a mascot on it.
 *
 * All rules are pure functions over a plain state object so they can be tested
 * without a browser.
 */

export type Need = "fed" | "rested" | "focused";
export const NEEDS: Need[] = ["fed", "rested", "focused"];
export const MAX_NEED = 100;

/** Units a second. Hunger leads, because eating is the loop people expect. */
export const DECAY: Record<Need, number> = { fed: 1.6, rested: 1.1, focused: 1.35 };

export interface CareItem {
  id: string;
  name: string;
  blurb: string;
  cost: number;
  /** Total correct answers needed before it can be bought at all. */
  unlockAt: number;
  effects: Partial<Record<Need, number>>;
}

/**
 * What tokens buy.
 *
 * Early items are cheap and narrow, later ones cost more and do more, so a
 * player who keeps answering gets better tools rather than merely more of the
 * same one. Nothing restores everything: there is no button that ends the
 * game in the player's favour.
 */
export const ITEMS: CareItem[] = [
  { id: "kelp", name: "Kelp crisps", blurb: "A quick snack.", cost: 1, unlockAt: 0, effects: { fed: 26 } },
  { id: "water", name: "Cold water", blurb: "Wakes him up a little.", cost: 1, unlockAt: 0, effects: { rested: 14, focused: 8 } },
  { id: "nap", name: "Twenty-minute nap", blurb: "Rest, at the cost of a little focus.", cost: 2, unlockAt: 3, effects: { rested: 38, focused: -6 } },
  { id: "soup", name: "Miso soup", blurb: "A proper meal.", cost: 3, unlockAt: 6, effects: { fed: 52, rested: 8 } },
  { id: "walk", name: "Walk outside", blurb: "Clears his head.", cost: 3, unlockAt: 10, effects: { focused: 40, fed: -8 } },
  { id: "coffee", name: "Coffee", blurb: "Focus now, rest later.", cost: 2, unlockAt: 14, effects: { focused: 34, rested: -14 } },
  { id: "feast", name: "Seaweed feast", blurb: "Everything he likes at once.", cost: 6, unlockAt: 20, effects: { fed: 70, rested: 16, focused: 12 } },
];

export interface Care {
  needs: Record<Need, number>;
  tokens: number;
  correct: number;
  answered: number;
  elapsed: number;
  over: boolean;
  /** Which need gave out, for the end screen to name it. */
  failed: Need | null;
}

export function createCare(): Care {
  return {
    needs: { fed: 72, rested: 72, focused: 72 },
    tokens: 1, correct: 0, answered: 0, elapsed: 0, over: false, failed: null,
  };
}

/**
 * Time passing.
 *
 * Decay speeds up slowly with how long the run has lasted, because a run that
 * never gets harder never ends, and a high-score table where everyone is still
 * playing is not a table.
 */
export function pressure(elapsed: number): number {
  return 1 + Math.min(1.5, elapsed / 120);
}

export function tick(state: Care, dt: number): Care {
  if (state.over) return state;
  state.elapsed += dt;
  const rate = pressure(state.elapsed);
  for (const need of NEEDS) {
    state.needs[need] = Math.max(0, state.needs[need] - DECAY[need] * rate * dt);
    if (state.needs[need] <= 0 && !state.over) { state.over = true; state.failed = need; }
  }
  return state;
}

/**
 * A question answered.
 *
 * A correct answer pays; a wrong one pays nothing but costs no need either.
 * Punishing a wrong answer twice — no token and a penalty — makes people stop
 * answering, which is the opposite of what the mode is for.
 */
export function answer(state: Care, correct: boolean, hard = false): number {
  if (state.over) return 0;
  state.answered += 1;
  if (!correct) return 0;
  state.correct += 1;
  const earned = hard ? 2 : 1;
  state.tokens += earned;
  return earned;
}

export const unlocked = (state: Care): CareItem[] =>
  ITEMS.filter(item => state.correct >= item.unlockAt);

export const canAfford = (state: Care, item: CareItem): boolean =>
  !state.over && state.tokens >= item.cost && state.correct >= item.unlockAt;

/** Spends tokens on an item. Returns false when it could not be bought. */
export function useItem(state: Care, id: string): boolean {
  const item = ITEMS.find(candidate => candidate.id === id);
  if (!item || !canAfford(state, item)) return false;
  state.tokens -= item.cost;
  for (const [need, change] of Object.entries(item.effects) as [Need, number][]) {
    state.needs[need] = Math.min(MAX_NEED, Math.max(0, state.needs[need] + change));
    // An item that pushes a need to nothing ends the run, the same as neglect:
    // coffee at the wrong moment is a real decision, not a free action.
    if (state.needs[need] <= 0 && !state.over) { state.over = true; state.failed = need; }
  }
  return true;
}

/**
 * Seconds survived, plus a great deal for each question answered correctly.
 *
 * Weighted the same way as Crossing and for the same reason: idling next to a
 * full larder should not beat studying.
 */
export function careScore(state: Care): number {
  return Math.floor(state.elapsed) * 2 + state.correct * 120;
}

export const lowest = (state: Care): Need =>
  NEEDS.reduce((worst, need) => (state.needs[need] < state.needs[worst] ? need : worst), NEEDS[0]);
