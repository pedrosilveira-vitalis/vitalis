"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Nori from "@/components/Nori";
import { useActivity } from "@/components/ActivityProvider";
import {
  ArcadeLocked, QuestionCard, SECTION_LABEL, useQuestionPool,
  type Choice, type Dealt,
} from "@/components/ArcadeQuestion";
import {
  ITEMS, MAX_NEED, NEEDS, answer, canAfford, careScore, createCare, lowest,
  tick, useItem, type Care, type Need,
} from "@/lib/arcade/care";
import "../arcade.css";

const NEED_LABEL: Record<Need, string> = { fed: "Fed", rested: "Rested", focused: "Focused" };

function readBest() { try { return Number(localStorage.getItem("ar-nori-best") ?? "0") || 0; } catch { return 0; } }
function writeBest(value: number) { try { localStorage.setItem("ar-nori-best", String(value)); } catch { /* private mode */ } }

/**
 * Nori's Day.
 *
 * The rules live in lib/arcade/care.ts and are tested there. This file renders
 * them and keeps the clock running. The clock is the whole pressure: needs fall
 * while a question is on screen, so taking a long time over one costs
 * something, and there is no pause.
 */
export default function NoriPage() {
  const activity = useActivity();
  const record = useRef(activity.record);
  record.current = activity.record;

  const pool = useQuestionPool();
  const care = useRef<Care | null>(null);
  const [screen, setScreen] = useState<"intro" | "play" | "over">("intro");
  const [view, setView] = useState<Care>(createCare());
  const [question, setQuestion] = useState<Dealt | null>(null);
  const [picked, setPicked] = useState<Choice["letter"] | null>(null);
  const [best, setBest] = useState(0);
  const [flash, setFlash] = useState("");

  // Mount only. `refill` is stable; depending on the whole pool object here is
  // what made this refetch on every render.
  const refill = pool.refill;
  useEffect(() => { setBest(readBest()); void refill(); }, [refill]);

  const finish = useCallback((state: Care) => {
    const final = careScore(state);
    if (final > readBest()) { writeBest(final); setBest(final); }
    setView({ ...state, needs: { ...state.needs } });
    setScreen("over");
  }, []);

  // One interval rather than a rAF loop: nothing here animates per frame.
  useEffect(() => {
    if (screen !== "play") return;
    const handle = setInterval(() => {
      const state = care.current;
      if (!state) return;
      tick(state, 0.25);
      // Four times a second is slow enough to render directly; the meters are
      // meant to creep, and a CSS transition carries them between updates.
      setView({ ...state, needs: { ...state.needs } });
      if (state.over) finish(state);
    }, 250);
    return () => clearInterval(handle);
  }, [screen, finish]);

  function start() {
    care.current = createCare();
    setView({ ...care.current, needs: { ...care.current.needs } });
    setQuestion(null); setPicked(null); setFlash("");
    setScreen("play");
  }

  function ask() {
    const next = pool.take();
    if (!next) { setFlash("Fetching more questions…"); return; }
    setQuestion(next); setPicked(null);
  }

  function pick(letter: Choice["letter"]) {
    const state = care.current;
    if (picked || !question || !state) return;
    setPicked(letter);
    if (question.activityToken) record.current(question.activityToken, letter);
    const correct = letter === question.correct;
    // A passage question is the longer read, so it is worth the larger payout.
    const earned = answer(state, correct, Boolean(question.passage));
    setView({ ...state, needs: { ...state.needs } });
    setFlash(correct ? `+${earned} token${earned === 1 ? "" : "s"}` : "No token — try another");
  }

  function buy(id: string) {
    const state = care.current;
    if (!state) return;
    const item = ITEMS.find(candidate => candidate.id === id);
    if (useItem(state, id)) {
      setFlash(`${item?.name} — Nori perks up`);
      setView({ ...state, needs: { ...state.needs } });
      if (state.over) finish(state);
    }
  }

  if (pool.state === "locked" || pool.state === "signin" || pool.state === "error") {
    return <main className="ar-stage"><div className="ar-shell">
      <Link href="/arcade" className="ar-exit" aria-label="Back to the arcade">&#10005;</Link>
      <p className="ar-eyebrow ar-center">VITALIS ARCADE</p>
      <h1 className="ar-title ar-center">Nori&rsquo;s Day</h1>
      <ArcadeLocked reason={pool.state} />
    </div></main>;
  }

  return (
    <main className="ar-stage">
      <div className="ar-shell">
        {screen === "intro" && (
          <div className="ar-center">
            <Link href="/arcade" className="ar-exit" aria-label="Back to the arcade">&#10005;</Link>
            <Nori className="ar-nori big" />
            <p className="ar-eyebrow">VITALIS ARCADE</p>
            <h1 className="ar-title">Nori&rsquo;s Day</h1>
            <p className="ar-sub">
              His needs run down while you play. Answering questions earns tokens, tokens buy food and
              rest, and better answers unlock better things. Keep all three above zero.
            </p>
            {best > 0 && <p className="ar-note" style={{ marginTop: 0 }}>Best <b>{best.toLocaleString()}</b></p>}
            <div className="ar-actions">
              <button className="ar-play" type="button" onClick={start}>Play</button>
              <Link className="ar-ghost" href="/arcade">Other games</Link>
            </div>
            <p className="ar-note">There is no pause. The clock runs while you read.</p>
          </div>
        )}

        {screen === "play" && (
          <>
            <div className="ar-hud">
              <Link href="/arcade" className="ar-exit" aria-label="Leave this run">&#10005;</Link>
              <span className="ar-note" style={{ margin: 0 }}>{`${Math.floor(view.elapsed)}s`}</span>
              <span className="ar-score">{careScore(view).toLocaleString()}</span>
            </div>

            <Nori className={`ar-nori big ${view.needs[lowest(view)] < 30 ? "sad" : ""}`} />

            <div className="ar-needs">
              {NEEDS.map(need => {
                const value = view.needs[need];
                const level = value < 22 ? "low" : value < 45 ? "warn" : "";
                return (
                  <div className="ar-need" key={need}>
                    <div className="ar-need-top">
                      <span>{NEED_LABEL[need]}</span><span>{Math.round(value)}</span>
                    </div>
                    <div className={`ar-meter ${level}`}>
                      <i style={{ width: `${(value / MAX_NEED) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="ar-tokens">
              <b>{view.tokens}</b><span>{view.tokens === 1 ? "token" : "tokens"}</span>
            </div>
            <p className="ar-note ar-center" style={{ marginTop: 2, minHeight: 20 }} aria-live="polite">{flash}</p>

            {question ? (
              <>
                <p className="ar-eyebrow" style={{ marginTop: 10 }}>
                  {SECTION_LABEL[question.section] ?? question.section}
                  {question.passage ? " · worth 2 tokens" : " · worth 1 token"}
                </p>
                <QuestionCard
                  question={question} picked={picked} onPick={pick}
                  onNext={() => { setQuestion(null); setPicked(null); }}
                  nextLabel="Back to Nori →"
                />
              </>
            ) : (
              <>
                <button className="ar-play" type="button" onClick={ask}>Answer a question for tokens</button>
                <div className="ar-shop" style={{ marginTop: 12 }}>
                  {ITEMS.map(item => {
                    const locked = view.correct < item.unlockAt;
                    return (
                      <button key={item.id} type="button" onClick={() => buy(item.id)}
                        disabled={!canAfford(view, item)}>
                        <span style={{ flex: 1 }}>
                          <strong>{locked ? "Locked" : item.name}</strong>
                          <span>{locked
                            ? `Unlocks at ${item.unlockAt} correct answers`
                            : item.blurb}</span>
                        </span>
                        <span className="ar-cost">{locked ? `${item.unlockAt}\u2713` : `${item.cost}\u25C6`}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}

        {screen === "over" && (
          <div className="ar-center">
            <Link href="/arcade" className="ar-exit" aria-label="Back to the arcade">&#10005;</Link>
            <Nori className="ar-nori big sad" />
            <p className="ar-eyebrow">DAY OVER</p>
            <p className="ar-big">{careScore(view).toLocaleString()}</p>
            <p className="ar-sub">
              {`${Math.floor(view.elapsed)} seconds · ${view.correct} of ${view.answered} right`}
              {view.failed && ` · Nori ran out of ${NEED_LABEL[view.failed].toLowerCase()}`}
            </p>
            {careScore(view) >= best && careScore(view) > 0 && <p className="ar-eyebrow">NEW BEST</p>}
            <div className="ar-actions">
              <button className="ar-play" type="button" onClick={start}>Play again</button>
              <Link className="ar-ghost" href="/arcade/crossing">Try Crossing</Link>
              <Link className="ar-ghost" href="/arcade">Back to the arcade</Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
