/**
 * Whether a set of four choices carries an order of its own.
 *
 * This exists because two copies of this rule disagreed. The re-keying script
 * had one idea of which choices may be permuted and the test suite had
 * another, slightly stricter one, so the script moved choices the suite then
 * rejected and a re-key that looked clean failed four checks on the way in.
 * Both now call this, which is the only way the two can stay in step.
 *
 * A real exam never lists percentages as 80, 64, 20, 41, or patients as
 * W, X, Z, Y. Where the choices are quantities or labels, their order is part
 * of the question and the key sits wherever the true value falls.
 */
export const LABEL = /^(?:patient|sample|subject|group|curve|compound|experiment|trial|condition|strain|culture|line)\s+([A-Z0-9])\b/i;
/**
 * A bare quantity: a number, optionally a power of ten, optionally a unit.
 *
 * The unit used to be capped at six letters with no spaces, which quietly
 * excluded "4 patients", "2.8 scale points" and "0 licks per minute". Those
 * are quantities a student reads as a ladder, and because this rule decides
 * what the re-keying script may permute, the narrow version let it shuffle
 * ordered sets into 4, 2, 12, 8. Erring wide costs only a little
 * decorrelation; erring narrow corrupts the question.
 */
export const QUANTITY = /^[-+]?\d+(?:\.\d+)?\s*(?:×\s*10\s*[¹²³⁰⁴-⁹⁻]+)?\s*%?(?:\s+[A-Za-z°μ%/·.]+){0,4}\s*$/;
const SUP = { "⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9","⁻":"-" };

/** The numeric value of a choice, exponent included, or null if it has none. */
export function magnitude(text) {
  const cleaned = text.replace(/×/g, "x").replace(/,/g, "");
  const match = cleaned.match(/^([-+]?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const mantissa = parseFloat(match[1]);
  const exp = cleaned.match(/x\s*10\s*([¹²³⁰⁴-⁹⁻]+)/);
  if (exp) {
    const value = parseInt([...exp[1]].map(c => SUP[c] ?? c).join(""), 10);
    if (Number.isFinite(value)) return mantissa * 10 ** value;
  }
  return mantissa;
}

export const monotonic = values =>
  values.every((v, i) => i === 0 || v >= values[i - 1]) ||
  values.every((v, i) => i === 0 || v <= values[i - 1]);

export const looksNumeric = text => QUANTITY.test(text) || /^[-+]?[\d.]+\s*(?:×\s*10)/.test(text);

/**
 * Why these four choices cannot be reordered, or null if they can be.
 *
 * Deliberately wider than the test's own check in one direction: the test only
 * enforces an order once every choice matches, so anything this calls fixed is
 * safe to leave alone even where the test would have allowed a move.
 */
export function fixedOrderReason(choices) {
  const texts = ["A", "B", "C", "D"].map(letter => (choices[letter] ?? "").trim());
  if (texts.every(text => LABEL.test(text))) return "labelled";
  if (texts.some(text => /^(I{1,3}|IV)\b/.test(text))) return "roman";
  if (texts.every(looksNumeric) && texts.map(magnitude).every(value => value !== null)) return "numeric";
  // A mixed set where most carry a label still reads as ordered to a student.
  if (texts.filter(text => LABEL.test(text)).length >= 3) return "labelled";
  return null;
}
