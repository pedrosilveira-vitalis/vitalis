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
  span, step, trainActive, type Crossing, type Move, type Row,
} from "@/lib/arcade/crossing";
import { noriDataUrl } from "@/lib/arcade/nori-sprite";
import "../arcade.css";

/** Rows of grass behind the player, so the world does not end at their heels. */
const ROWS_BEHIND = 3;
const HOP_SECONDS = 0.13;

const PALETTE = {
  grassA: "#1e4030", grassB: "#224635", grassEdge: "#2b5742",
  road: "#131f2e", roadEdge: "#1b2a3c", kerb: "#2b3a4d",
  rail: "#2b2338", gravel: "#3a3045", sleeper: "#4a3f58",
  gate: "rgba(122,183,205,.18)", gateLine: "#7ab7cd",
};
const CAR_COLOURS = ["#e8744f", "#7ab7cd", "#e8b44f", "#9b8bd0", "#5bbf94"];

function readBest() { try { return Number(localStorage.getItem("ar-crossing-best") ?? "0") || 0; } catch { return 0; } }
function writeBest(value: number) { try { localStorage.setItem("ar-crossing-best", String(value)); } catch { /* private mode */ } }

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number, y: number, width: number, height: number, radius: number,
) {
  // roundRect is missing on older mobile Safari, where calling it throws and
  // leaves the board blank.
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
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

/**
 * Crossing.
 *
 * The rules live in lib/arcade/crossing.ts and are tested there. This file is
 * only presentation: sizing the canvas, easing the camera, animating the hop
 * and drawing the lanes. Keeping the two apart is what let the rules be
 * checked at all, since a canvas cannot be playtested from a build server.
 */
export default function CrossingPage() {
  const activity = useActivity();
  const record = useRef(activity.record);
  record.current = activity.record;

  const pool = useQuestionPool();
  const refill = pool.refill;

  const game = useRef<Crossing | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const frame = useRef<number>(0);
  /** Logical size in CSS pixels, recomputed on resize. */
  const size = useRef({ width: 360, height: 440, cell: 40 });
  /** The camera follows the player with a lag, so the board glides. */
  const camera = useRef(0);
  /** Where Nori is drawn, which trails where he logically is. */
  const sprite = useRef({ col: Math.floor(COLUMNS / 2), row: 0, hop: 0 });
  const nori = useRef<HTMLImageElement | null>(null);

  const [screen, setScreen] = useState<"intro" | "play" | "gate" | "over">("intro");
  const [hud, setHud] = useState({ score: 0, lives: 3, row: 0, right: 0 });
  const shown = useRef({ score: -1, lives: -1, row: -1, right: -1 });
  const [question, setQuestion] = useState<Dealt | null>(null);
  const [picked, setPicked] = useState<Choice["letter"] | null>(null);
  const [best, setBest] = useState(0);

  useEffect(() => { setBest(readBest()); void refill(); }, [refill]);

  // The sprite is rasterised once. Until it loads, nothing of Nori is drawn;
  // the board still plays, so a slow image never blocks a run.
  useEffect(() => {
    const image = new Image();
    image.onload = () => { nori.current = image; };
    image.src = noriDataUrl();
  }, []);

  /* ------------------------------------------------------------- sizing */
  const resize = useCallback(() => {
    const element = canvas.current;
    if (!element) return;
    const cssWidth = element.clientWidth || 360;
    const cell = cssWidth / COLUMNS;
    const cssHeight = Math.round(cell * VISIBLE_ROWS);
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    // The backing store is sized in device pixels and the context scaled to CSS
    // pixels. Drawing at CSS size on a retina phone is why this looked soft.
    element.width = Math.round(cssWidth * dpr);
    element.height = Math.round(cssHeight * dpr);
    element.style.height = `${cssHeight}px`;
    const context = element.getContext("2d");
    if (context) { context.setTransform(1, 0, 0, 1, 0, 0); context.scale(dpr, dpr); }
    size.current = { width: cssWidth, height: cssHeight, cell };
  }, []);

  useEffect(() => {
    if (screen !== "play" && screen !== "gate") return;
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
    };
  }, [screen, resize]);

  /* ---------------------------------------------------------- rendering */
  const drawRow = useCallback((
    context: CanvasRenderingContext2D, row: Row, y: number, cell: number, elapsed: number,
  ) => {
    const { width } = size.current;

    if (row.kind === "safe") {
      context.fillStyle = row.index % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(0, y, width, cell);
      // Tufts, placed off the row index so they do not crawl as the camera moves.
      context.fillStyle = PALETTE.grassEdge;
      for (let i = 0; i < 7; i++) {
        const tx = ((row.index * 37 + i * 53) % 100) / 100 * width;
        const ty = y + cell * (0.3 + ((row.index * 17 + i * 29) % 40) / 100);
        context.fillRect(tx, ty, Math.max(2, cell * 0.06), Math.max(3, cell * 0.12));
      }
    } else if (row.kind === "road") {
      context.fillStyle = PALETTE.road;
      context.fillRect(0, y, width, cell);
      context.fillStyle = PALETTE.kerb;
      context.fillRect(0, y, width, Math.max(1.5, cell * 0.04));
      context.fillRect(0, y + cell - Math.max(1.5, cell * 0.04), width, Math.max(1.5, cell * 0.04));
      context.strokeStyle = "rgba(245,241,234,.18)";
      context.lineWidth = Math.max(1.5, cell * 0.045);
      context.setLineDash([cell * 0.3, cell * 0.34]);
      context.beginPath();
      context.moveTo(0, y + cell / 2); context.lineTo(width, y + cell / 2);
      context.stroke(); context.setLineDash([]);

      row.vehicles.forEach((vehicle, index) => {
        const [left] = span(vehicle);
        const colour = CAR_COLOURS[(row.index * 3 + index) % CAR_COLOURS.length];
        const rightToLeft = vehicle.speed < 0;
        // Drawn twice so a car straddling the edge appears at both ends.
        for (const offset of [0, -COLUMNS]) {
          const x = (left + offset) * cell;
          const w = vehicle.width * cell - cell * 0.16;
          const h = cell * 0.62;
          const top = y + (cell - h) / 2;
          if (x + w < -cell || x > width + cell) continue;
          context.fillStyle = "rgba(0,0,0,.28)";
          roundedRect(context, x + cell * 0.12, top + h * 0.22, w, h, h * 0.3);
          context.fill();
          context.fillStyle = colour;
          roundedRect(context, x + cell * 0.08, top, w, h, h * 0.3);
          context.fill();
          // Windscreen towards the direction of travel.
          context.fillStyle = "rgba(12,26,46,.55)";
          const glassW = Math.min(w * 0.3, cell * 0.34);
          roundedRect(context,
            x + cell * 0.08 + (rightToLeft ? w * 0.08 : w - glassW - w * 0.08),
            top + h * 0.2, glassW, h * 0.6, h * 0.18);
          context.fill();
          context.fillStyle = "rgba(255,255,255,.22)";
          context.fillRect(x + cell * 0.08 + w * 0.2, top + h * 0.16, w * 0.6, Math.max(1, h * 0.07));
        }
      });
    } else {
      context.fillStyle = PALETTE.rail;
      context.fillRect(0, y, width, cell);
      context.fillStyle = PALETTE.gravel;
      context.fillRect(0, y + cell * 0.18, width, cell * 0.64);
      context.fillStyle = PALETTE.sleeper;
      for (let x = 0; x < width; x += cell * 0.5) {
        context.fillRect(x + cell * 0.1, y + cell * 0.2, cell * 0.22, cell * 0.6);
      }
      context.fillStyle = "rgba(245,241,234,.35)";
      context.fillRect(0, y + cell * 0.32, width, Math.max(1.5, cell * 0.05));
      context.fillRect(0, y + cell * 0.62, width, Math.max(1.5, cell * 0.05));

      if (trainActive(row, elapsed)) {
        const h = cell * 0.78;
        const top = y + (cell - h) / 2;
        context.fillStyle = "rgba(0,0,0,.3)";
        roundedRect(context, -cell, top + h * 0.2, width + cell * 2, h, h * 0.22); context.fill();
        context.fillStyle = "#e8b44f";
        roundedRect(context, -cell, top, width + cell * 2, h, h * 0.22); context.fill();
        context.fillStyle = "rgba(12,26,46,.5)";
        for (let x = cell * 0.4; x < width; x += cell * 1.1) {
          roundedRect(context, x, top + h * 0.22, cell * 0.5, h * 0.42, h * 0.12); context.fill();
        }
      } else {
        // Warning lights, blinking faster as the train nears.
        const cycle = (row.warnAt ?? 2) + 2.2;
        const phase = elapsed % cycle;
        const near = 1 - phase / (row.warnAt ?? 2);
        const on = Math.floor(phase * (near < 0.4 ? 6 : 3)) % 2 === 0;
        context.fillStyle = on ? "#e8744f" : "rgba(232,116,79,.25)";
        for (const cx of [cell * 0.5, width - cell * 0.5]) {
          context.beginPath(); context.arc(cx, y + cell / 2, cell * 0.14, 0, Math.PI * 2); context.fill();
        }
      }
    }

    if (row.gate) {
      context.fillStyle = PALETTE.gate;
      context.fillRect(0, y, width, cell);
      context.strokeStyle = PALETTE.gateLine;
      context.lineWidth = Math.max(1.5, cell * 0.05);
      context.setLineDash([cell * 0.22, cell * 0.18]);
      context.beginPath();
      context.moveTo(0, y + context.lineWidth / 2); context.lineTo(width, y + context.lineWidth / 2);
      context.moveTo(0, y + cell - context.lineWidth / 2); context.lineTo(width, y + cell - context.lineWidth / 2);
      context.stroke(); context.setLineDash([]);
      context.fillStyle = PALETTE.gateLine;
      context.font = `700 ${Math.round(cell * 0.42)}px system-ui, -apple-system, sans-serif`;
      context.textAlign = "center"; context.textBaseline = "middle";
      context.fillText("?", size.current.width / 2, y + cell / 2);
      context.textAlign = "left"; context.textBaseline = "alphabetic";
    }
  }, []);

  const draw = useCallback(() => {
    const state = game.current;
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!state || !context || !element) return;
    const { width, height, cell } = size.current;

    context.fillStyle = "#0a1626";
    context.fillRect(0, 0, width, height);

    // The camera's row sits at the bottom of the view.
    const base = camera.current - ROWS_BEHIND;
    const first = Math.floor(base) - 1;
    for (let i = -1; i <= VISIBLE_ROWS + 1; i++) {
      const rowIndex = first + i;
      const row = rowAt(state, rowIndex);
      if (!row) continue;
      const y = height - (rowIndex - base + 1) * cell;
      if (y > height || y + cell < 0) continue;
      drawRow(context, row, y, cell, state.elapsed);
    }

    // Nori, with a shadow that stays on the ground while he hops.
    const s = sprite.current;
    const px = s.col * cell + cell / 2;
    const py = height - (s.row - base + 1) * cell + cell / 2;
    const lift = Math.sin(s.hop * Math.PI) * cell * 0.34;
    const squash = 1 + Math.sin(s.hop * Math.PI) * 0.12;

    context.fillStyle = "rgba(0,0,0,.34)";
    context.beginPath();
    context.ellipse(px, py + cell * 0.3, cell * 0.3 * (1 - lift / (cell * 0.9)),
      cell * 0.1 * (1 - lift / (cell * 1.4)), 0, 0, Math.PI * 2);
    context.fill();

    const image = nori.current;
    if (image) {
      const w = cell * 1.02 * squash;
      const h = cell * 1.07 / squash;
      context.drawImage(image, px - w / 2, py - lift - h * 0.62, w, h);
    }
  }, [drawRow]);

  /* ---------------------------------------------------------- game loop */
  useEffect(() => {
    if (screen !== "play" && screen !== "gate") return;
    let last = performance.now();
    const loop = (now: number) => {
      const state = game.current;
      if (!state) { return; }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (screen === "play") step(state, dt);

      // Ease the camera and the sprite towards the truth. A hop is animated
      // rather than teleported, which is most of what "better quality" means.
      camera.current += (state.row - camera.current) * Math.min(1, dt * 12);
      const s = sprite.current;
      const movingTo = { col: state.col, row: state.row };
      if (s.col !== movingTo.col || s.row !== movingTo.row) {
        s.hop = Math.min(1, s.hop + dt / HOP_SECONDS);
        if (s.hop >= 1) { s.col = movingTo.col; s.row = movingTo.row; s.hop = 0; }
      } else if (s.hop > 0) {
        s.hop = Math.max(0, s.hop - dt / HOP_SECONDS);
      }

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

  /* -------------------------------------------------------------- input */
  const doMove = useCallback((direction: Move) => {
    const state = game.current;
    if (!state || state.over) return;
    const result = move(state, direction);
    if (result === "gate") {
      const next = pool.take();
      // Never punish a player for our own empty pool.
      if (!next) answerGate(state, true);
      else { setQuestion(next); setPicked(null); setScreen("gate"); }
    }
  }, [pool]);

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

  /* ------------------------------------------------------------ answers */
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
    camera.current = 0;
    sprite.current = { col: Math.floor(COLUMNS / 2), row: 0, hop: 0 };
    shown.current = { score: -1, lives: -1, row: -1, right: -1 };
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
              Swipe or tap to hop Nori forward. Dodge the traffic, wait for the train.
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
              ref={canvas} className="ar-board"
              onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
              aria-label="Crossing game board"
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
