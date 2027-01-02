"use client";

import { useCallback, useMemo, useRef, useState } from "react";

export type Choice = { letter: "A" | "B" | "C" | "D"; text: string; note: string | null };
export type Dealt = {
  id: string; section: string; unit: string | null; passage: string | null; stem: string;
  choices: Choice[]; correct: "A" | "B" | "C" | "D"; explanation: string; activityToken?: string;
};

export const SECTION_LABEL: Record<string, string> = {
  "bio-biochem": "Bio/Biochem", "chem-phys": "Chem/Phys", "psych-soc": "Psych/Soc",
};

export type PoolState = "idle" | "loading" | "locked" | "signin" | "error";

/**
 * An endless supply of questions, fetched a batch at a time.
 *
 * Both games are endless, so neither can hold a fixed list. The pool refills
 * in the background while the player is busy, which is why a question never
 * appears to load: by the time a gate comes up the next thirty are already in
 * memory. `seen` is carried so a sitting does not repeat itself until the
 * bank runs dry, and the server restarts it rather than serving a short batch.
 */
export function useQuestionPool() {
  const [state, setState] = useState<PoolState>("idle");
  const pool = useRef<Dealt[]>([]);
  const seen = useRef<string[]>([]);
  const loading = useRef(false);

  const refill = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    if (pool.current.length === 0) setState("loading");
    try {
      const query = seen.current.length ? `&seen=${encodeURIComponent(seen.current.slice(-400).join(","))}` : "";
      const response = await fetch(`/api/quickfire?n=30${query}`, { cache: "no-store" });
      if (response.status === 401) { setState("signin"); return; }
      if (response.status === 402) { setState("locked"); return; }
      if (!response.ok) throw new Error("pool");
      const data = await response.json();
      const batch: Dealt[] = data.questions ?? [];
      if (!batch.length) throw new Error("empty");
      pool.current = [...pool.current, ...batch];
      seen.current = [...seen.current, ...batch.map(q => q.id)];
      setState("idle");
    } catch {
      if (pool.current.length === 0) setState("error");
    } finally {
      loading.current = false;
    }
  }, []);

  /** Takes the next question, and tops the pool up before it runs out. */
  const take = useCallback((): Dealt | null => {
    const next = pool.current.shift() ?? null;
    if (pool.current.length < 8) void refill();
    return next;
  }, [refill]);

  const ready = useCallback(() => pool.current.length > 0, []);

  /**
   * Memoised, and this is load-bearing.
   *
   * The first version returned a fresh object every render, and both games
   * hold it in a `useEffect` dependency list. During play the HUD updates
   * around sixty times a second, so the effect re-fired sixty times a second
   * and refetched questions forever; the Play button stayed disabled on
   * "Loading questions…" and neither game would start. A hook that returns a
   * new object each render is a hook nobody can put in a dependency list.
   */
  return useMemo(() => ({ state, setState, refill, take, ready }), [state, refill, take, ready]);
}

/**
 * One question, with the reason the chosen answer was wrong.
 *
 * The note belongs to the choice, not the slot, because the server shuffles
 * the options before sending them.
 */
export function QuestionCard({
  question, picked, onPick, onNext, nextLabel,
}: {
  question: Dealt;
  picked: Choice["letter"] | null;
  onPick: (letter: Choice["letter"]) => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const right = picked === question.correct;
  return (
    <div className="ar-quiz">
      {question.passage && <p className="ar-passage">{question.passage}</p>}
      <p className="ar-stem">{question.stem}</p>
      <div className="ar-choices">
        {question.choices.map(choice => {
          const className = !picked ? ""
            : choice.letter === question.correct ? "right"
            : choice.letter === picked ? "wrong" : "";
          return (
            <button key={choice.letter} type="button" className={className}
              disabled={Boolean(picked)} onClick={() => onPick(choice.letter)}>
              <b>{choice.letter}</b><span>{choice.text}</span>
            </button>
          );
        })}
      </div>
      {picked && (
        <>
          <div className="ar-why">
            <strong>{right ? "Correct." : "Not this time."}</strong>{" "}
            {right
              ? question.explanation
              : (question.choices.find(choice => choice.letter === picked)?.note ?? question.explanation)}
          </div>
          <button className="ar-play" type="button" onClick={onNext} style={{ marginTop: 14 }}>
            {nextLabel}
          </button>
        </>
      )}
    </div>
  );
}

/** The screen shown when the arcade is not available to this account. */
export function ArcadeLocked({ reason }: { reason: "locked" | "signin" | "error" }) {
  if (reason === "signin") {
    return (
      <div className="ar-center">
        <p className="ar-sub">Sign in to play. The arcade comes with Premium.</p>
        <div className="ar-actions">
          <a className="ar-play" href="/sign-in?next=%2Farcade">Sign in</a>
          <a className="ar-ghost" href="/plans">See the plans</a>
        </div>
      </div>
    );
  }
  if (reason === "error") {
    return (
      <div className="ar-center">
        <p className="ar-sub">Could not load questions. Check your connection and try again.</p>
        <div className="ar-actions"><a className="ar-ghost" href="/arcade">Back to the arcade</a></div>
      </div>
    );
  }
  return (
    <div className="ar-center">
      <p className="ar-sub">The arcade is part of Premium — real MCAT questions, played rather than revised.</p>
      <div className="ar-actions">
        <a className="ar-play" href="/plans">Get Premium</a>
        <a className="ar-ghost" href="/practice">Practice questions instead</a>
      </div>
    </div>
  );
}
