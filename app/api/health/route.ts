import { auth } from "@/auth";
import { isAdmin } from "@/lib/engagement";
import { emailConfigured } from "@/lib/email";
import { stripeConfigured } from "@/lib/stripe";
import { portalDb } from "@/lib/portal-db";

/**
 * Says which outside services actually answer right now.
 *
 * The site already refuses gracefully when a key is *absent*: checkout returns
 * a 503 naming the variable, and email quietly no-ops. An *expired* key is
 * present, so every one of those guards passes and the failure surfaces much
 * later as a generic 500 from whichever feature needed it. Nine routes call
 * Anthropic and seventeen files touch the database, so the first symptom of a
 * rotated or lapsed credential is a student emailing to say something is
 * broken.
 *
 * So this makes the cheapest real call each service offers and reports what
 * came back. "configured" means a key is set; "ok" means the service accepted
 * it. The gap between those two is exactly the case nothing else detects.
 *
 * Admin-only, because the shape of someone's infrastructure is not public, and
 * never cached.
 */
const NO_STORE = { headers: { "Cache-Control": "no-store" } } as const;

/** Per-service budget. A hung dependency must not hang the health check. */
const TIMEOUT_MS = 6000;

type Check = {
  service: string;
  configured: boolean;
  ok: boolean;
  /** Set when a key is present but the service rejected it. */
  credentialRejected?: boolean;
  detail: string;
  ms: number;
};

async function timed(service: string, configured: boolean, probe: () => Promise<Omit<Check, "service" | "configured" | "ms">>): Promise<Check> {
  const started = Date.now();
  if (!configured) {
    return { service, configured: false, ok: false, detail: "no key set, so this feature is switched off", ms: 0 };
  }
  try {
    const result = await Promise.race([
      probe(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`no answer within ${TIMEOUT_MS} ms`)), TIMEOUT_MS)),
    ]);
    return { service, configured: true, ms: Date.now() - started, ...result };
  } catch (error) {
    return {
      service,
      configured: true,
      ok: false,
      detail: error instanceof Error ? error.message : "probe failed",
      ms: Date.now() - started,
    };
  }
}

/** A 401 or 403 means the credential itself was refused, not that we asked wrongly. */
function fromStatus(status: number, body: string): Omit<Check, "service" | "configured" | "ms"> {
  if (status === 200) return { ok: true, detail: "accepted the key" };
  if (status === 401 || status === 403) {
    return { ok: false, credentialRejected: true, detail: `key refused (HTTP ${status}) — it has expired, been rolled, or lost its permissions` };
  }
  return { ok: false, detail: `HTTP ${status}: ${body.slice(0, 160)}` };
}

export async function GET() {
  const session = await auth();
  if (!isAdmin(session?.user?.email)) {
    return Response.json({ error: "Sign in as an administrator." }, { status: 403, ...NO_STORE });
  }

  const checks = await Promise.all([
    timed("database", Boolean(process.env.POSTGRES_URL), async () => {
      const db = await portalDb();
      // Database.query is not generic and the table is vitalis-prefixed; both
      // of those were wrong in the first draft of this file.
      const result = await db.query("SELECT count(*)::text AS count FROM vitalis_exam_attempts");
      const count = result.rows[0]?.count;
      return { ok: true, detail: `answered; ${typeof count === "string" ? count : "0"} exam attempts recorded` };
    }),

    // Anthropic's cheapest authenticated call: list the models, do not generate.
    timed("anthropic", Boolean(process.env.ANTHROPIC_API_KEY), async () => {
      const response = await fetch("https://api.anthropic.com/v1/models?limit=1", {
        headers: {
          "x-api-key": process.env.ANTHROPIC_API_KEY as string,
          "anthropic-version": "2023-06-01",
        },
      });
      return fromStatus(response.status, await response.text());
    }),

    // Stripe: read the account rather than touching anything chargeable.
    timed("stripe", stripeConfigured(), async () => {
      const response = await fetch("https://api.stripe.com/v1/balance", {
        headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY as string}` },
      });
      return fromStatus(response.status, await response.text());
    }),

    timed("resend", emailConfigured(), async () => {
      const response = await fetch("https://api.resend.com/domains", {
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY as string}` },
      });
      return fromStatus(response.status, await response.text());
    }),
  ]);

  /**
   * Which model string the AI routes ask for. It is reported because a model
   * can be retired on a published date while the key stays perfectly valid,
   * and that failure looks nothing like an expired credential.
   */
  const model = process.env.ANTHROPIC_FLASHCARD_MODEL?.trim() || "claude-sonnet-4-6";

  const rejected = checks.filter(check => check.credentialRejected).map(check => check.service);
  const unconfigured = checks.filter(check => !check.configured).map(check => check.service);
  const broken = checks.filter(check => check.configured && !check.ok).map(check => check.service);

  return Response.json(
    {
      checkedAt: new Date().toISOString(),
      // "degraded" rather than "down": the exams and the question bank are
      // served from files in the repo and keep working without any of these.
      status: rejected.length || broken.length ? "degraded" : "ok",
      expiredCredentials: rejected,
      notConfigured: unconfigured,
      failing: broken,
      model,
      checks,
    },
    NO_STORE,
  );
}
