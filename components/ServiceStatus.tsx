"use client";

import { useEffect, useState } from "react";

/**
 * Service status, on the page the administrator already opens.
 *
 * /api/health answers this question properly, but it answers in JSON at a URL
 * nobody is going to type, which turned a five-second check into a chore and
 * meant the one question it exists to answer — which credential stopped
 * working — went unanswered for days. So it lives here instead, above the
 * numbers that are checked anyway.
 *
 * It distinguishes the three states that matter and are otherwise easy to
 * confuse: a key that was never set (the feature is simply off), a key that is
 * present and refused (expired, rolled, or its permissions changed), and a
 * service that is reachable and working.
 */
type Check = {
  service: string;
  configured: boolean;
  ok: boolean;
  credentialRejected?: boolean;
  detail: string;
  ms: number;
};

type Health = {
  checkedAt: string;
  status: "ok" | "degraded";
  expiredCredentials: string[];
  notConfigured: string[];
  failing: string[];
  model: string;
  checks: Check[];
};

const LABELS: Record<string, { name: string; whatBreaks: string; where: string }> = {
  database: { name: "Database", whatBreaks: "Study plans, saved progress, exam scores", where: "Neon or Vercel Postgres" },
  anthropic: { name: "Anthropic", whatBreaks: "Ask Nori, flashcards, explanations, clinical cases", where: "Anthropic Console → API keys" },
  stripe: { name: "Stripe", whatBreaks: "Taking payment", where: "Stripe → Developers → API keys" },
  resend: { name: "Resend", whatBreaks: "Receipts and welcome emails", where: "Resend → API keys" },
};

function Row({ check }: { check: Check }) {
  const label = LABELS[check.service] ?? { name: check.service, whatBreaks: "", where: "" };
  const state = check.credentialRejected
    ? { text: "Key refused", tone: "bg-[#8c2f2f] text-white" }
    : !check.configured
      ? { text: "Not set up", tone: "bg-[#8a6d3b] text-white" }
      : check.ok
        ? { text: "Working", tone: "bg-[#2f6b4f] text-white" }
        : { text: "Not answering", tone: "bg-[#8c2f2f] text-white" };

  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3 border-b border-[#e9e3d9] last:border-0">
      <span className={`font-sans text-[10px] tracking-[0.12em] uppercase px-2 py-1 rounded ${state.tone}`}>{state.text}</span>
      <strong className="text-[14px]">{label.name}</strong>
      <span className="text-[12px] opacity-60">{check.detail}</span>
      {(check.credentialRejected || !check.configured) && label.where ? (
        <span className="text-[12px] opacity-70 basis-full">
          Breaks: {label.whatBreaks}. Fix in {label.where}, then paste the new value into Vercel&rsquo;s
          environment variables <em>and redeploy</em> — Vercel does not apply a changed variable to the
          deployment already running.
        </span>
      ) : null}
    </li>
  );
}

export default function ServiceStatus() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/health", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error(`the health check answered ${response.status}`);
        return (await response.json()) as Health;
      })
      .then(data => live && setHealth(data))
      .catch(problem => live && setError(problem instanceof Error ? problem.message : "could not reach the health check"));
    return () => {
      live = false;
    };
  }, []);

  if (error) {
    return (
      <section className="px-10 pt-8">
        <p className="text-[13px] opacity-70">Service status unavailable: {error}.</p>
      </section>
    );
  }

  if (!health) {
    return (
      <section className="px-10 pt-8">
        <p className="text-[13px] opacity-60">Checking services…</p>
      </section>
    );
  }

  const trouble = health.expiredCredentials.length + health.failing.length;

  return (
    <section className="px-10 pt-8">
      <div className="bg-[#fcfaf6] border border-[#e0d9ce] rounded-xl p-6 max-w-3xl">
        <div className="flex items-baseline justify-between gap-4 mb-2">
          <h2 className="font-sans text-[11px] tracking-[0.14em] uppercase opacity-60">Service status</h2>
          <span className="font-sans text-[10px] tracking-[0.1em] uppercase opacity-40">
            {new Date(health.checkedAt).toLocaleTimeString()}
          </span>
        </div>
        <p className="text-[13px] opacity-70 mb-3">
          {trouble === 0
            ? health.notConfigured.length === 0
              ? "Everything is answering."
              : `Everything configured is answering. Not set up yet: ${health.notConfigured.join(", ")}.`
            : `${trouble} service${trouble === 1 ? "" : "s"} need attention.`}
        </p>
        <ul className="list-none">
          {health.checks.map(check => (
            <Row key={check.service} check={check} />
          ))}
        </ul>
        <p className="text-[11px] opacity-50 mt-4">
          The AI features ask for model {health.model}. A retired model fails with a perfectly valid key, and
          looks nothing like an expired one.
        </p>
      </div>
    </section>
  );
}
