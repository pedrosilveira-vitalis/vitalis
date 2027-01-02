/**
 * Promotional codes, kept where a browser cannot read them.
 *
 * These deliberately do not live in lib/billing.ts. That module is imported by
 * the plans page, which runs in the browser, so every code exported from it
 * ships in the JavaScript bundle and can be read by anyone who opens devtools.
 * A discount code that is published on the page it discounts is not a code.
 *
 * Codes are checked through /api/promo, which answers only about the code it
 * was given and never lists them.
 *
 * The guard below is deliberate rather than decorative. The "server-only"
 * package would be the usual way to enforce this, but it is not a declared
 * dependency here and cannot be installed offline, so importing it would risk
 * the build. This throws instead: if this module is ever pulled into a client
 * component, it fails loudly in development rather than quietly publishing the
 * codes.
 */
if (typeof window !== "undefined") {
  throw new Error("lib/promo.ts is server-only: importing it in the browser would publish the codes.");
}
const PROMO_PERCENT: Record<string, number> = {
  FIRSTTIME: 10,
};

/** The discount a code is worth, or 0 for anything we do not issue. */
export function promoPercent(code: string | null | undefined): number {
  if (!code) return 0;
  return PROMO_PERCENT[code.trim().toUpperCase()] ?? 0;
}
