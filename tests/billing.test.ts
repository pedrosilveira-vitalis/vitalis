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
  // 10% off the price actually charged, not the list price above it.
  assert.equal(priceFor(basic, basic.windows[0], null, 10), 13410);
  assert.equal(priceFor(premium, premium.windows[0], null, 10), 44910);
  // And nothing at all without one.
  assert.equal(priceFor(basic, basic.windows[0], null), 14900);
  // A tutor referral still only bites where a higher list price is genuine.
  assert.equal(priceFor(basic, basic.windows[0], "TUTORCODE"), 14900);
  assert.ok(priceFor(premium, premium.windows[0], "TUTORCODE") < 49900);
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
    assert.ok(plan.windows.length >= 1);
    for (const window of plan.windows) {
      // A list price may sit above the asking price, but never below it.
      assert.ok(window.listCents >= window.priceCents, `${plan.id} lists under what it charges`);
      assert.ok(window.priceCents > 0);
    }
    // Nothing may advertise a live review while there is nobody to run one.
    assert.equal(plan.capabilities.liveReviews, false);
    for (const line of [...plan.features, ...plan.missing, plan.tagline]) {
      assert.ok(!/live (group )?review/i.test(line), `${plan.id} still mentions a live review: ${line}`);
    }
  }
  // Premium must cost more than Basic for the same window, or Basic has no buyer.
  const basic = findPlan("core")!;
  const premium = findPlan("complete")!;
  for (const window of basic.windows) {
    const match = premium.windows.find(other => other.days === window.days);
    assert.ok(match, `Premium does not sell a ${window.days}-day window`);
    assert.ok(match!.priceCents > window.priceCents,
      `Premium is not dearer than Basic over ${window.days} days`);
  }
});

test("Quickfire belongs to Premium only", () => {
  assert.equal(findPlan("core")!.capabilities.quickfire, false);
  assert.equal(findPlan("complete")!.capabilities.quickfire, true);
  // And it is stated on both cards, so nobody pays Basic expecting it.
  assert.ok(findPlan("complete")!.features.some(f => /quickfire/i.test(f)));
  assert.ok(findPlan("core")!.missing.some(f => /quickfire/i.test(f)));
});
