import { PLANS, formatPrice, priceFor } from "@/lib/billing";
import { promoPercent } from "@/lib/promo";

export const dynamic = "force-dynamic";

/**
 * Checks one code and prices the plans with it.
 *
 * Answers only about the code it was handed. There is no endpoint that lists
 * codes, and an unknown code gets the same shaped answer as a known one with
 * valid:false, so the response cannot be used to enumerate them.
 *
 * The prices come back computed here rather than in the browser, because the
 * percentages live server-side and the figure shown has to be the figure
 * charged — checkout runs this same function over the same code.
 */
export async function POST(request: Request) {
  let code = "";
  try {
    const body = await request.json();
    code = typeof body?.code === "string" ? body.code.trim() : "";
  } catch {
    return Response.json({ valid: false, error: "Send a code." }, { status: 400 });
  }
  if (!code || code.length > 40) {
    return Response.json({ valid: false, error: "Enter a code." }, { status: 400 });
  }

  const percent = promoPercent(code);
  if (!percent) {
    return Response.json(
      { valid: false, error: "That code is not recognised." },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  // Keyed by plan and window, because a plan sells more than one window and
  // the card has to quote the one the visitor has selected.
  const prices = Object.fromEntries(PLANS.flatMap(plan => plan.windows.map(window => {
    const cents = priceFor(plan, window, null, percent);
    return [`${plan.id}:${window.days}`, {
      cents,
      display: formatPrice(cents),
      wasDisplay: formatPrice(window.priceCents),
    }];
  })));

  return Response.json(
    { valid: true, code: code.toUpperCase(), percent, prices },
    { headers: { "Cache-Control": "no-store" } },
  );
}
