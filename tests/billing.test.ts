import test from "node:test";
import assert from "node:assert/strict";
import { PLANS, findPlan, priceFor } from "../lib/billing";

/**
 * What the product charges, and what it promises in exchange.
 *
 * These are the only numbers on the site that must never be wrong: a price
 * that disagrees with the charge is a chargeback, and a feature list that
 * promises something nobody can deliver is a refund.
 */
test("a promotional code cuts the price that is actually charged", () => {
  const basic = findPlan("core")!;
  const premium = findPlan("complete")!;
  // 10% off, on the real price rather than a list price that does not exist.
  assert.equal(priceFor(basic, basic.windows[0], "FIRSTTIME"), 4500);
  assert.equal(priceFor(premium, premium.windows[0], "FIRSTTIME"), 13500);
  // And nothing at all without a code, or with one we do not issue.
  assert.equal(priceFor(basic, basic.windows[0], null), 5000);
  assert.equal(priceFor(basic, basic.windows[0], "NOTACODE"), 5000);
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
