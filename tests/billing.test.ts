import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PLANS, findPlan, priceFor } from "../lib/billing";

/**
 * What the product charges, and what it promises in exchange.
 *
 * These are the only numbers on the site that must never be wrong: a price
 * that disagrees with the charge is a chargeback, and a feature list that
 * promises something nobody can deliver is a refund.
 */
test("a promotional percentage cuts the price that is actually charged", () => {
  const basic = findPlan("core")!;
  const premium = findPlan("complete")!;
  // 10% off, on the real price rather than a list price that does not exist.
  assert.equal(priceFor(basic, basic.windows[0], null, 10), 4500);
  assert.equal(priceFor(premium, premium.windows[0], null, 10), 13500);
  // And nothing at all without one.
  assert.equal(priceFor(basic, basic.windows[0], null), 5000);
  assert.equal(priceFor(basic, basic.windows[0], "NOTACODE"), 5000);
});

test("no promotional code is readable from the browser bundle", () => {
  // lib/billing is imported by the plans page, which is a client component, so
  // a code exported from it would ship to every visitor. They live in
  // lib/promo.ts, which the client never imports.
  const billing = readFileSync(join(import.meta.dirname, "..", "lib", "billing.ts"), "utf8");
  assert.ok(!/FIRSTTIME/i.test(billing), "a promotional code is sitting in a client-imported module");
  const plans = readFileSync(join(import.meta.dirname, "..", "app", "plans", "page.tsx"), "utf8");
  assert.ok(!/FIRSTTIME/i.test(plans), "the plans page names a code on the page it discounts");
});

test("the plans on sale are the ones we can deliver", () => {
  for (const plan of PLANS) {
    // One window each, priced as published, with no fictitious list price.
    assert.equal(plan.windows.length, 1);
    for (const window of plan.windows) {
      assert.ok(window.listCents >= window.priceCents);
      assert.equal(window.listCents, window.priceCents, `${plan.id} advertises a list price it does not sell at`);
    }
    // Nothing may advertise a live review while there is nobody to run one.
    assert.equal(plan.capabilities.liveReviews, false);
    for (const line of [...plan.features, ...plan.missing, plan.tagline]) {
      assert.ok(!/live (group )?review/i.test(line), `${plan.id} still mentions a live review: ${line}`);
    }
  }
  // Premium must cost more per month than Basic, or nobody has a reason to buy it.
  const rate = (p: typeof PLANS[number]) => p.windows[0].priceCents / (p.windows[0].days / 30);
  assert.ok(rate(findPlan("complete")!) > rate(findPlan("core")!),
    "Premium is not dearer per month than Basic, so Basic has no buyer");
});

test("Quickfire belongs to Premium only", () => {
  assert.equal(findPlan("core")!.capabilities.quickfire, false);
  assert.equal(findPlan("complete")!.capabilities.quickfire, true);
  // And it is stated on both cards, so nobody pays Basic expecting it.
  assert.ok(findPlan("complete")!.features.some(f => /quickfire/i.test(f)));
  assert.ok(findPlan("core")!.missing.some(f => /quickfire/i.test(f)));
});
