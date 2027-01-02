"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Nori from "@/components/Nori";
import { useActivity } from "@/components/ActivityProvider";
import { ROUND_SIZE, SECONDS_PER_QUESTION, scoreAnswer, verdict } from "@/lib/quickfire";
import "./quickfire.css";

type Choice = { letter: "A" | "B" | "C" | "D"; text: string; note: string | null };
type Dealt = {
  id: string; section: string; unit: string | null; passage: string | null; stem: string;
  choices: Choice[]; correct: "A" | "B" | "C" | "D"; explanation: string; activityToken?: string;
};

const LABEL: Record<string, string> = {
  "bio-biochem": "Bio/Biochem", "chem-phys": "Chem/Phys", "psych-soc": "Psych/Soc",
};
const MODES = [
  { id: "", name: "Mixed", blurb: "All three content sections, dealt at random" },
  { id: "bio-biochem", name: "Bio/Biochem", blurb: "Biology and biochemistry" },
  { id: "chem-phys", name: "Chem/Phys", blurb: "Chemistry and physics" },
  { id: "psych-soc", name: "Psych/Soc", blurb: "Psychology and sociology" },
];
const LENGTHS = [7, 15, 30];

/** Remembered between rounds so the bank does not repeat itself in one sitting. */
function readStore(key: string, fallback: string) {
  try { return window.localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function writeStore(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* private mode; the round still plays */ }
}

/**
 * Game mode: a full-screen takeover, not a page with a sidebar.
 *
 * Everything the rest of the site does — navigation, breadcrumbs, the cream
 * paper styling — is gone here on purpose. The mode exists for a student with
 * ninety seconds in a queue, and anything that invites them to browse instead
 * of answer is working against that. It is the one screen in the product that
 * should feel like an app rather than a textbook.
 */
export default function QuickfirePage() {
  const activity = useActivity();
  // The context value is rebuilt every render, so holding it in a ref keeps the
  // answer handler stable and stops the key listener resubscribing constantly.
  const record = useRef(activity.record);
  record.current = activity.record;
  const [screen, setScreen] = useState<"home" | "play" | "done" | "locked">("home");
  const [lock, setLock] = useState<"sign_in" | "premium">("premium");
  const [mode, setMode] = useState("");
  const [length, setLength] = useState(ROUND_SIZE);
  const [questions, setQuestions] = useState<Dealt[]>([]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Choice["letter"] | "timeout" | null>(null);
  const [left, setLeft] = useState(SECONDS_PER_QUESTION);
  const [score, setScore] = useState(0);
  const [run, setRun] = useState(0);
  const [log, setLog] = useState<{ section: string; correct: boolean }[]>([]);
  const [best, setBest] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { setBest(Number(readStore("qf-best", "0")) || 0); }, []);

  const stop = useCallback(() => { if (timer.current) { clearInterval(timer.current); timer.current = null; } }, []);
  useEffect(() => stop, [stop]);

  const start = useCallback(async (section: string, n: number) => {
    setLoading(true); setError(null);
    try {
      const seen = readStore("qf-seen", "");
      const url = `/api/quickfire?n=${n}${section ? `&section=${section}` : ""}${seen ? `&seen=${encodeURIComponent(seen)}` : ""}`;
      const response = await fetch(url, { cache: "no-store" });
      if (response.status === 401 || response.status === 402) {
        setLock(response.status === 401 ? "sign_in" : "premium");
        setScreen("locked");
        return;
      }
      if (!response.ok) throw new Error("round");
      const data = await response.json();
      if (!data.questions?.length) throw new Error("empty");
      setQuestions(data.questions);
      writeStore("qf-seen", [...seen.split(",").filter(Boolean), ...data.questions.map((q: Dealt) => q.id)].slice(-400).join(","));
      setIndex(0); setPicked(null); setScore(0); setRun(0); setLog([]);
      setLeft(SECONDS_PER_QUESTION); setScreen("play");
    } catch {
      setError("That round did not load. Check your connection and try again.");
    } finally { setLoading(false); }
  }, []);

  const current = questions[index];

  // One interval per question, cleared the moment an answer lands.
  useEffect(() => {
    if (screen !== "play" || picked) return;
    timer.current = setInterval(() => setLeft(v => (v <= 0.1 ? 0 : Number((v - 0.1).toFixed(1)))), 100);
    return stop;
  }, [screen, index, picked, stop]);

  const answer = useCallback((letter: Choice["letter"] | null) => {
    if (!current || picked) return;
    stop();
    const right = letter === current.correct;
    setPicked(letter ?? "timeout");
    setScore(s => s + scoreAnswer(right, left, run));
    setRun(r => (right ? r + 1 : 0));
    setLog(l => [...l, { section: current.section, correct: right }]);
    if (letter && current.activityToken) record.current(current.activityToken, letter);
  }, [current, picked, left, run, stop]);

  useEffect(() => { if (screen === "play" && left <= 0 && !picked) answer(null); }, [left, picked, screen, answer]);

  const next = useCallback(() => {
    if (index + 1 >= questions.length) {
      // Recorded here rather than inside a state updater, which must stay pure.
      const top = Math.max(Number(readStore("qf-best", "0")) || 0, score);
      writeStore("qf-best", String(top)); setBest(top);
      setScreen("done"); return;
    }
    setIndex(i => i + 1); setPicked(null); setLeft(SECONDS_PER_QUESTION);
  }, [index, questions.length]);

  // Keyboard for anyone playing at a desk: A–D to answer, Enter to advance.
  useEffect(() => {
    if (screen !== "play") return;
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toUpperCase();
      if (!picked && ["A", "B", "C", "D"].includes(key)) answer(key as Choice["letter"]);
      else if (picked && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); next(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, picked, answer, next]);

  const correctCount = log.filter(l => l.correct).length;
  const bySection = useMemo(() => {
    const map = new Map<string, { n: number; right: number }>();
    for (const entry of log) {
      const row = map.get(entry.section) ?? { n: 0, right: 0 };
      row.n += 1; row.right += entry.correct ? 1 : 0; map.set(entry.section, row);
    }
    return [...map.entries()].sort((a, b) => a[1].right / a[1].n - b[1].right / b[1].n);
  }, [log]);

  return <main className="qf-stage">
    <div className="qf-shell">
      {screen === "home" && <section className="qf-home">
        <Link href="/" className="qf-exit" aria-label="Leave game mode">✕</Link>
        <Nori className="qf-nori" />
        <p className="qf-eyebrow">VITALIS ARCADE</p>
        <h1>Quickfire</h1>
        <p className="qf-sub">Real MCAT questions, {SECONDS_PER_QUESTION} seconds each. Short enough for a queue.</p>
        {best > 0 && <p className="qf-best">Best score <b>{best.toLocaleString()}</b></p>}
        <div className="qf-modes" role="radiogroup" aria-label="Choose a section">
          {MODES.map(option => <button key={option.id} type="button" role="radio" aria-checked={mode === option.id}
            className={mode === option.id ? "on" : ""} onClick={() => setMode(option.id)}>
            <strong>{option.name}</strong><span>{option.blurb}</span>
          </button>)}
        </div>
        <div className="qf-lengths" role="radiogroup" aria-label="Round length">
          {LENGTHS.map(n => <button key={n} type="button" role="radio" aria-checked={length === n}
            className={length === n ? "on" : ""} onClick={() => setLength(n)}>{n}</button>)}
          <span>questions</span>
        </div>
        <button className="qf-play" type="button" disabled={loading} onClick={() => start(mode, length)}>
          {loading ? "Dealing…" : "Play"}
        </button>
        {error && <p className="qf-error" role="alert">{error}</p>}
        <p className="qf-note">Questions and answer options are shuffled every round,
          and every round counts towards your streak.</p>
      </section>}

      {screen === "play" && current && <section className="qf-play-area">
        <div className="qf-bar">
          <button className="qf-exit inline" type="button" onClick={() => { stop(); setScreen("home"); }} aria-label="Leave this round">✕</button>
          <span className="qf-chip">{LABEL[current.section] ?? current.section}</span>
          <span className="qf-pos">{index + 1}/{questions.length}</span>
          <span className="qf-score">{score.toLocaleString()}{run >= 2 && <i className="qf-combo"> ×{Math.min(3, 1 + Math.floor(run / 2))}</i>}</span>
        </div>
        <div className={`qf-timer ${left <= 6 ? "low" : ""}`} role="timer" aria-label={`${Math.ceil(left)} seconds left`}>
          <i style={{ width: `${(left / SECONDS_PER_QUESTION) * 100}%` }} />
        </div>
        {current.passage && <p className="qf-passage">{current.passage}</p>}
        <p className="qf-stem">{current.stem}</p>
        <div className="qf-choices">
          {current.choices.map(choice => {
            const state = !picked ? "" : choice.letter === current.correct ? "right" : choice.letter === picked ? "wrong" : "";
            return <button key={choice.letter} type="button" className={state} disabled={Boolean(picked)}
              onClick={() => answer(choice.letter)}><b>{choice.letter}</b><span>{choice.text}</span></button>;
          })}
        </div>
        {picked !== null && <>
          <div className="qf-why">
            <strong>{picked === current.correct ? "Correct." : picked === "timeout" ? "Out of time." : "Not this time."}</strong>{" "}
            {picked !== current.correct
              ? (current.choices.find(c => c.letter === picked)?.note ?? current.explanation)
              : current.explanation}
          </div>
          <button className="qf-next" type="button" onClick={next}>
            {index + 1 >= questions.length ? "See your score" : "Next"} →
          </button>
        </>}
      </section>}

      {screen === "locked" && <section className="qf-home">
        <Link href="/" className="qf-exit" aria-label="Leave game mode">&#10005;</Link>
        <Nori className="qf-nori" />
        <p className="qf-eyebrow">VITALIS ARCADE</p>
        <h1>Quickfire</h1>
        {lock === "sign_in" ? <>
          <p className="qf-sub">Sign in to play. Quickfire comes with Premium.</p>
          <div className="qf-actions">
            <Link className="qf-play" href="/sign-in?next=%2Fquickfire" style={{ display: "grid", placeItems: "center" }}>Sign in</Link>
            <Link className="qf-ghost" href="/plans">See the plans</Link>
          </div>
        </> : <>
          <p className="qf-sub">Quickfire is part of Premium &mdash; real MCAT questions,
            {" "}{SECONDS_PER_QUESTION} seconds each, short enough for a queue.</p>
          <div className="qf-actions">
            <Link className="qf-play" href="/plans" style={{ display: "grid", placeItems: "center" }}>Get Premium</Link>
            <Link className="qf-ghost" href="/practice">Practice questions instead</Link>
          </div>
          <p className="qf-note">Premium also includes all 250 lessons, all five full-length exams
            and the 28 printable cheat sheets.</p>
        </>}
      </section>}

      {screen === "done" && <section className="qf-end">
        <p className="qf-eyebrow">ROUND COMPLETE</p>
        <p className="qf-big">{score.toLocaleString()}</p>
        <p className="qf-sub">{correctCount} of {log.length} correct · {verdict(correctCount, log.length)}</p>
        {score >= best && score > 0 && <p className="qf-best">New best.</p>}
        <div className="qf-breakdown">
          {bySection.map(([section, row]) => <div key={section}>
            <span>{LABEL[section] ?? section}</span><b>{row.right}/{row.n}</b>
          </div>)}
        </div>
        {bySection.length > 0 && bySection[0][1].right < bySection[0][1].n && <p className="qf-note">
          Weakest this round: <strong>{LABEL[bySection[0][0]] ?? bySection[0][0]}</strong>.{" "}
          <Link href={`/practice/${bySection[0][0]}?n=10&d=mixed`}>Drill it properly →</Link>
        </p>}
        <div className="qf-actions">
          <button className="qf-play" type="button" onClick={() => start(mode, length)} disabled={loading}>
            {loading ? "Dealing…" : "Play again"}
          </button>
          <button className="qf-ghost" type="button" onClick={() => setScreen("home")}>Change section</button>
          <Link className="qf-ghost" href="/">Leave game mode</Link>
        </div>

      </section>}
    </div>
  </main>;
}
