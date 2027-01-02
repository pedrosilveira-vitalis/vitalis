"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useActivity } from "@/components/ActivityProvider";
import {
  ArcadeLocked, QuestionCard, SECTION_LABEL, useQuestionPool,
  type Choice, type Dealt,
} from "@/components/ArcadeQuestion";
import {
  COLUMNS, VISIBLE_ROWS, answerGate, createCrossing, move, rowAt, score,
  span, step, trainActive, type Crossing, type Move,
} from "@/lib/arcade/crossing";
import "../arcade.css";

const CELL = 64;                 // logical pixels; the canvas is scaled to fit
const WIDTH = COLUMNS * CELL;
const HEIGHT = VISIBLE_ROWS * CELL;

/**
 * A rounded rectangle, drawn by hand.
 *
 * CanvasRenderingContext2D.roundRect is missing on older mobile Safari, where
 * calling it throws and leaves the board blank — and a blank board is exactly
 * what "the game isn't working" looks like.
 */
function roundedRect(
  context: CanvasRenderingContext2D,
  x: number, y: number, width: number, height: number, radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

const BAND: Record<string, string> = {
  safe: "#1d3a28", road: "#101d2e", rail: "#2a2235",
};

function readBest() { try { return Number(localStorage.getItem("ar-crossing-best") ?? "0") || 0; } catch { return 0; } }
function writeBest(value: number) { try { localStorage.setItem("ar-crossing-best", String(value)); } catch { /* private mode */ } }

/**
 * Crossing.
 *
 * The rules are all in lib/arcade/crossing.ts and tested there; this file draws
 * that state and turns taps into moves. Keeping the two apart is what let the
 * game be checked at all, since there is no way to playtest a canvas from a
 * build server.
 */
export default function CrossingPage() {
  const activity = useActivity();
  const record = useRef(activity.record);
  record.current = activity.record;

  const pool = useQuestionPool();
  const game = useRef<Crossing | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const frame = useRef<number>(0);

  const [screen, setScreen] = useState<"intro" | "play" | "gate" | "over">("intro");
  const [hud, setHud] = useState({ score: 0, lives: 3, row: 0, right: 0 });
  /**
   * The last HUD values pushed into React.
   *
   * The draw loop runs every frame; calling setHud every frame re-rendered the
   * whole page sixty times a second, which is what made the screen flicker.
   * The canvas is redrawn every frame, as it must be, but React only hears
   * about a number when it changes — a few times a run rather than 3,600.
   */
  const shown = useRef({ score: -1, lives: -1, row: -1, right: -1 });
  const [question, setQuestion] = useState<Dealt | null>(null);
  const [picked, setPicked] = useState<Choice["letter"] | null>(null);
  const [best, setBest] = useState(0);

  // Mount only. `refill` is stable; depending on the whole pool object here is
  // what made this refetch on every render.
  const refill = pool.refill;
  useEffect(() => { setBest(readBest()); void refill(); }, [refill]);

  /* ----------------------------------------------------------- rendering */
  const draw = useCallback(() => {
    const state = game.current;
    const context = canvas.current?.getContext("2d");
    if (!state || !context) return;

    // The player sits a third of the way up, so there is road to read ahead.
    const bottomRow = state.row - 3;
    context.clearRect(0, 0, WIDTH, HEIGHT);

    for (let i = 0; i < VISIBLE_ROWS; i++) {
      const rowIndex = bottomRow + (VISIBLE_ROWS - 1 - i);
      const row = rowAt(state, rowIndex);
      const y = i * CELL;
      context.fillStyle = row ? BAND[row.kind] : "#0a1626";
      context.fillRect(0, y, WIDTH, CELL);
      if (!row) continue;

      if (row.kind === "safe") {
        context.fillStyle = "rgba(255,255,255,.04)";
        for (let c = 0; c < COLUMNS; c += 2) context.fillRect(c * CELL, y, CELL, CELL);
      }
      if (row.kind === "road") {
        context.strokeStyle = "rgba(245,241,234,.16)";
        context.setLineDash([14, 16]); context.lineWidth = 2;
        context.beginPath(); context.moveTo(0, y + CELL / 2); context.lineTo(WIDTH, y + CELL / 2);
        context.stroke(); context.setLineDash([]);
        for (const vehicle of row.vehicles) {
          const [left] = span(vehicle);
          context.fillStyle = vehicle.speed > 0 ? "#e8744f" : "#7ab7cd";
          for (const offset of [0, COLUMNS]) {
            const x = (left - (offset === 0 ? 0 : COLUMNS)) * CELL;
            roundedRect(context, x + 4, y + 10, vehicle.width * CELL - 8, CELL - 20, 10);
            context.fill();
          }
        }
      }
      if (row.kind === "rail") {
        context.strokeStyle = "rgba(245,241,234,.2)"; context.lineWidth = 3;
        context.beginPath();
        context.moveTo(0, y + CELL * 0.36); context.lineTo(WIDTH, y + CELL * 0.36);
        context.moveTo(0, y + CELL * 0.64); context.lineTo(WIDTH, y + CELL * 0.64);
        context.stroke();
        if (trainActive(row, state.elapsed)) {
          context.fillStyle = "#e8b44f";
          context.fillRect(0, y + 8, WIDTH, CELL - 16);
        } else {
          context.fillStyle = "rgba(232,180,79,.75)";
          context.font = "700 22px system-ui, sans-serif"; context.textAlign = "center";
          context.fillText("! train !", WIDTH / 2, y + CELL / 2 + 8);
          context.textAlign = "left";
        }
      }
      if (row.gate) {
        context.fillStyle = "rgba(122,183,205,.16)";
        context.fillRect(0, y, WIDTH, CELL);
        context.fillStyle = "#7ab7cd";
        context.font = "700 20px system-ui, sans-serif"; context.textAlign = "center";
        context.fillText("? question ?", WIDTH / 2, y + CELL / 2 + 7);
        context.textAlign = "left";
      }
    }

    // Nori, as a simple shape: this is a game piece, not the brand mark.
    const px = state.col * CELL + CELL / 2;
    const py = (VISIBLE_ROWS - 1 - (state.row - bottomRow)) * CELL + CELL / 2;
    context.fillStyle = "#f5f1ea";
    context.beginPath(); context.ellipse(px, py, CELL * 0.33, CELL * 0.36, 0, 0, Math.PI * 2); context.fill();
    context.fillStyle = "#223d54";
    context.beginPath(); context.ellipse(px - 7, py - 3, 3.4, 5, 0, 0, Math.PI * 2); context.fill();
    context.beginPath(); context.ellipse(px + 7, py - 3, 3.4, 5, 0, 0, Math.PI * 2); context.fill();
  }, []);

  /* ---------------------------------------------------------- game loop  */
  useEffect(() => {
    if (screen !== "play") return;
    let last = performance.now();
    const loop = (now: number) => {
      const state = game.current;
      if (!state) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(state, dt);
      draw();
      if (state.over) {
        const final = score(state);
        setHud({ score: final, lives: 0, row: state.furthest, right: state.questionsRight });
        if (final > readBest()) { writeBest(final); setBest(final); }
        setScreen("over");
        return;
      }
      const next = { score: score(state), lives: state.lives, row: state.furthest, right: state.questionsRight };
      const prev = shown.current;
      if (next.score !== prev.score || next.lives !== prev.lives
        || next.row !== prev.row || next.right !== prev.right) {
        shown.current = next;
        setHud(next);
      }
      frame.current = requestAnimationFrame(loop);
    };
    frame.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame.current);
  }, [screen, draw]);

  /* ------------------------------------------------------------- input   */
  const doMove = useCallback((direction: Move) => {
    const state = game.current;
    if (!state || state.over) return;
    const result = move(state, direction);
    if (result === "gate") {
      const next = pool.take();
      if (!next) {
        // No question to hand: never punish the player for our own empty pool.
        answerGate(state, true);
      } else {
        setQuestion(next); setPicked(null); setScreen("gate");
      }
    }
    draw();
  }, [draw, pool]);

  useEffect(() => {
    if (screen !== "play") return;
    const onKey = (event: KeyboardEvent) => {
      const map: Record<string, Move> = {
        ArrowUp: "forward", ArrowDown: "back", ArrowLeft: "left", ArrowRight: "right",
        w: "forward", s: "back", a: "left", d: "right",
      };
      const direction = map[event.key] ?? map[event.key.toLowerCase()];
      if (direction) { event.preventDefault(); doMove(direction); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, doMove]);

  // Swipe, because a thumb on a phone is the main way this gets played.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (event: React.TouchEvent) => {
    const point = event.changedTouches[0];
    touch.current = { x: point.clientX, y: point.clientY };
  };
  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touch.current;
    if (!start) return;
    const point = event.changedTouches[0];
    const dx = point.clientX - start.x;
    const dy = point.clientY - start.y;
    touch.current = null;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) { doMove("forward"); return; }
    if (Math.abs(dx) > Math.abs(dy)) doMove(dx > 0 ? "right" : "left");
    else doMove(dy > 0 ? "back" : "forward");
  };

  /* ------------------------------------------------------------ answers  */
  function pick(letter: Choice["letter"]) {
    if (picked || !question) return;
    setPicked(letter);
    if (question.activityToken) record.current(question.activityToken, letter);
  }
  function resumeFromGate() {
    const state = game.current;
    if (state && question) answerGate(state, picked === question.correct);
    setQuestion(null); setPicked(null);
    if (state?.over) {
      const final = score(state);
      setHud({ score: final, lives: 0, row: state.furthest, right: state.questionsRight });
      if (final > readBest()) { writeBest(final); setBest(final); }
      setScreen("over");
    } else {
      setScreen("play");
    }
  }

  function start() {
    game.current = createCrossing(Math.floor(Math.random() * 2 ** 31) + 1);
    setHud({ score: 0, lives: 3, row: 0, right: 0 });
    setQuestion(null); setPicked(null);
    setScreen("play");
  }

  if (pool.state === "locked" || pool.state === "signin" || pool.state === "error") {
    return <main className="ar-stage"><div className="ar-shell">
      <Link href="/arcade" className="ar-exit" aria-label="Back to the arcade">&#10005;</Link>
      <p className="ar-eyebrow ar-center">VITALIS ARCADE</p>
      <h1 className="ar-title ar-center">Crossing</h1>
      <ArcadeLocked reason={pool.state} />
    </div></main>;
  }

  return (
    <main className="ar-stage">
      <div className="ar-shell">
        {screen === "intro" && (
          <div className="ar-center">
            <Link href="/arcade" className="ar-exit" aria-label="Back to the arcade">&#10005;</Link>
            <p className="ar-eyebrow">VITALIS ARCADE</p>
            <h1 className="ar-title">Crossing</h1>
            <p className="ar-sub">
              Swipe or tap to hop forward. Dodge the traffic, wait for the train.
              Every few rows a question blocks the way.
            </p>
            {best > 0 && <p className="ar-note" style={{ marginTop: 0 }}>Best <b>{best.toLocaleString()}</b></p>}
            <div className="ar-actions">
              <button className="ar-play" type="button" onClick={start}>Play</button>
              <Link className="ar-ghost" href="/arcade">Other games</Link>
            </div>
            <p className="ar-note">Three mistakes ends the run — a lorry and a wrong answer cost the same.</p>
          </div>
        )}

        {(screen === "play" || screen === "gate") && (
          <>
            <div className="ar-hud">
              <Link href="/arcade" className="ar-exit" aria-label="Leave this run">&#10005;</Link>
              <span className="ar-lives">{"\u2665".repeat(Math.max(0, hud.lives))}</span>
              <span className="ar-note" style={{ margin: 0 }}>{`row ${hud.row}`}</span>
              <span className="ar-score">{hud.score.toLocaleString()}</span>
            </div>
            <canvas
              ref={canvas} className="ar-board" width={WIDTH} height={HEIGHT}
              onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
              style={{ aspectRatio: `${COLUMNS} / ${VISIBLE_ROWS}`, height: "auto" }}
            />
            {screen === "play" && (
              <div className="ar-pad">
                <button type="button" className="wide" onClick={() => doMove("forward")} aria-label="Hop forward">&#9650;</button>
                <button type="button" onClick={() => doMove("left")} aria-label="Move left">&#9664;</button>
                <button type="button" onClick={() => doMove("back")} aria-label="Step back">&#9660;</button>
                <button type="button" onClick={() => doMove("right")} aria-label="Move right">&#9654;</button>
              </div>
            )}
            {screen === "gate" && question && (
              <>
                <p className="ar-eyebrow" style={{ marginTop: 14 }}>
                  {SECTION_LABEL[question.section] ?? question.section} · answer to cross
                </p>
                <QuestionCard
                  question={question} picked={picked} onPick={pick}
                  onNext={resumeFromGate}
                  nextLabel={picked === question.correct ? "Cross →" : "That costs a life →"}
                />
              </>
            )}
          </>
        )}

        {screen === "over" && (
          <div className="ar-center">
            <Link href="/arcade" className="ar-exit" aria-label="Back to the arcade">&#10005;</Link>
            <p className="ar-eyebrow">RUN OVER</p>
            <p className="ar-big">{hud.score.toLocaleString()}</p>
            <p className="ar-sub">
              {`${hud.row} rows crossed · ${hud.right} question${hud.right === 1 ? "" : "s"} right`}
            </p>
            {hud.score >= best && hud.score > 0 && <p className="ar-eyebrow">NEW BEST</p>}
            <div className="ar-actions">
              <button className="ar-play" type="button" onClick={start}>Play again</button>
              <Link className="ar-ghost" href="/arcade/nori">Try Nori&rsquo;s Day</Link>
              <Link className="ar-ghost" href="/arcade">Back to the arcade</Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
