import { auth } from "@/auth";
import { capabilitiesFor } from "@/lib/billing";
import { portalDb } from "@/lib/portal-db";
import { withQuestionTokens } from "@/lib/question-token";
import { buildRound, deal, QUICKFIRE_SECTIONS, ROUND_SIZE } from "@/lib/quickfire";
import { bundled } from "@/app/api/practice/generate/rotation";

export const dynamic = "force-dynamic";

/**
 * A round of Quickfire, served from the bundled bank.
 *
 * Deliberately no model call and no database read on the hot path. The point
 * of the mode is that it opens while a student is still deciding whether they
 * have time for it, so a round has to be ready in one request with nothing to
 * wait for. It also costs nothing to serve, which is what makes it safe to
 * leave open to people who have not signed in.
 *
 * Premium only. The mode was originally open to anyone, on the reasoning that
 * somebody arriving from a link should meet the questions before being asked
 * for anything; it is now behind the paid plan by the owner's decision, so the
 * route refuses a round rather than dealing one a visitor cannot finish.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const asked = url.searchParams.get("section");
  const section = QUICKFIRE_SECTIONS.find(s => s === asked);
  const sizeParam = Number(url.searchParams.get("n"));
  const size = [7, 15, 30].includes(sizeParam) ? sizeParam : ROUND_SIZE;
  const seed = Math.floor(Math.random() * 2 ** 31) + 1;
  const seen = (url.searchParams.get("seen") ?? "").split(",").filter(Boolean).slice(0, 800);

  const session = await auth();
  const email = session?.user?.email ?? null;
  if (!email) {
    return Response.json({ error: "sign_in_required" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const capabilities = await capabilitiesFor(await portalDb(), email);
  if (!capabilities.quickfire) {
    return Response.json({ error: "premium_required" }, { status: 402, headers: { "Cache-Control": "no-store" } });
  }

  const pool = section ? bundled.filter(q => q.section === section) : bundled;
  // Each question is dealt with its own seed, so the options are reordered
  // independently of the order the questions arrive in.
  const questions = buildRound(pool, seed, seen, size).map((q, i) => deal(q, seed + i * 7919));

  return Response.json(
    { seed, signedIn: true, questions: withQuestionTokens(questions) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
