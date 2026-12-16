import { catchProbability } from "./fielding";
import { clamp, range, type Rnd } from "./rng";
import { DIFFICULTY, MISS_MS, TIMING_WINDOWS, gradeTiming, type Difficulty, type Grade } from "./timing";

export type ShotId = "STRAIGHT_DRIVE" | "COVER_DRIVE" | "CUT" | "LATE_CUT" | "FLICK" | "PULL" | "SWEEP" | "LOFT" | "DEFEND";
export const SHOT_LABEL: Record<ShotId, string> = {
  STRAIGHT_DRIVE: "Straight drive", COVER_DRIVE: "Cover drive", CUT: "Cut", LATE_CUT: "Late cut", FLICK: "Flick", PULL: "Pull", SWEEP: "Sweep", LOFT: "Loft", DEFEND: "Defend",
};

interface ShotDef {
  /** bat speed given to the ball at full power, m/s */
  base: number;
  /** how far to the off side of the batter's body the shot wants the ball, m */
  reach: number;
  /** ball height the shot suits, m */
  yMin: number;
  yMax: number;
  elev: [number, number];
}
export const SHOTS: Record<ShotId, ShotDef> = {
  STRAIGHT_DRIVE: { base: 27, reach: 0.32, yMin: 0.05, yMax: 0.95, elev: [2, 7] },
  COVER_DRIVE: { base: 27, reach: 0.55, yMin: 0.05, yMax: 0.95, elev: [2, 8] },
  CUT: { base: 26, reach: 0.8, yMin: 0.45, yMax: 1.45, elev: [3, 10] },
  LATE_CUT: { base: 19, reach: 0.7, yMin: 0.15, yMax: 1.1, elev: [1, 6] },
  FLICK: { base: 25, reach: 0.12, yMin: 0.05, yMax: 1.05, elev: [3, 10] },
  PULL: { base: 29, reach: 0.18, yMin: 0.65, yMax: 1.75, elev: [4, 12] },
  SWEEP: { base: 23, reach: 0.28, yMin: 0, yMax: 0.65, elev: [3, 10] },
  LOFT: { base: 29, reach: 0.32, yMin: 0.08, yMax: 1.05, elev: [27, 38] },
  DEFEND: { base: 4, reach: 0.3, yMin: 0, yMax: 1.25, elev: [0, 3] },
};

export interface SwipeInput {
  /** pixels; dy grows downwards as on screen */
  dx: number;
  dy: number;
  durationMs: number;
  /** shorter side of the play area in pixels */
  minDim: number;
}
export interface ShotIntent {
  shot: ShotId;
  /** 0..1 from swipe speed */
  power: number;
  lofted: boolean;
  /** 0 = straight back past the bowler, positive = off side, negative = leg side */
  angleDeg: number;
}

export const TAP_LENGTH = 0.035;
export const LOFT_LENGTH = 0.3;
export const LOFT_SPEED = 1.8;

/** Swipe direction = shot direction, swipe speed = power, long fast swipe = lofted, tap = defend. */
export function swipeToShot(s: SwipeInput, ballShort: boolean, side: 1 | -1): ShotIntent {
  const len = Math.hypot(s.dx, s.dy) / Math.max(1, s.minDim);
  if (len < TAP_LENGTH) return { shot: "DEFEND", power: 0.2, lofted: false, angleDeg: 0 };
  const speed = len / Math.max(0.03, s.durationMs / 1000);
  const power = 0.25 + 0.75 * clamp((speed - 0.5) / 2.5, 0, 1);
  const lofted = len > LOFT_LENGTH && speed > LOFT_SPEED;
  const a = (Math.atan2(s.dx * side, -s.dy) * 180) / Math.PI;
  const abs = Math.abs(a);
  if (abs > 140) return { shot: "DEFEND", power: 0.2, lofted: false, angleDeg: 0 };
  if (abs <= 22) return { shot: lofted ? "LOFT" : "STRAIGHT_DRIVE", power, lofted, angleDeg: a * 0.7 };
  if (a > 0) {
    if (a <= 68) return { shot: "COVER_DRIVE", power, lofted, angleDeg: a };
    if (a <= 112) return { shot: "CUT", power, lofted, angleDeg: a };
    return { shot: "LATE_CUT", power, lofted: false, angleDeg: a + 15 };
  }
  if (a >= -68) return { shot: "FLICK", power, lofted, angleDeg: a };
  return { shot: ballShort ? "PULL" : "SWEEP", power, lofted, angleDeg: a };
}

export type ContactZone = "middle" | "good" | "mishit" | "outside edge" | "inside edge" | "top edge" | "toe end";
export interface ContactInput {
  intent: ShotIntent;
  /** bat arrival minus ball arrival, ms. Negative = early. */
  errMs: number;
  diff: Difficulty;
  /** ball at the contact line */
  ballX: number;
  ballY: number;
  ballSpeed: number;
  /** the ball would have hit the stumps if left */
  stumpsBound: boolean;
  batterX: number;
  side: 1 | -1;
  rnd: Rnd;
  /** home advantage: timing window bonus and mishit reduction */
  homeTim?: number;
  homeMis?: number;
  /** bat upgrade: widens the middle of the bat (0.08 = 8% wider). Default 0. */
  sweet?: number;
  /** power upgrade: multiplies the speed given to the ball. Default 1. */
  powerMul?: number;
}
export type ContactResult =
  | { kind: "miss"; grade: Grade }
  | {
      kind: "hit";
      grade: Grade;
      zone: ContactZone;
      speed: number;
      elevDeg: number;
      angleDeg: number;
      perfect: boolean;
      /** only ever set when the timing was EARLY or LATE */
      wicket: "BOWLED" | "CAUGHT BEHIND" | null;
    };

/**
 * Where the ball meets the bat (middle, edge, toe) plus timing and the swipe decide speed,
 * height and direction. PERFECT and GOOD timing never produce an edge that gets the batter out.
 */
export function resolveContact(c: ContactInput): ContactResult {
  const { intent, errMs, diff, rnd } = c;
  const def = SHOTS[intent.shot];
  const w = TIMING_WINDOWS[diff];
  const grade = gradeTiming(errMs, diff, c.homeTim ?? 0);
  const absErr = Math.abs(errMs);
  if (absErr > MISS_MS) return { kind: "miss", grade };
  const d = (c.ballX - c.batterX) * c.side - def.reach;
  const ad = Math.abs(d);
  const hOff = c.ballY < def.yMin ? def.yMin - c.ballY : c.ballY > def.yMax ? c.ballY - def.yMax : 0;
  const isDef = intent.shot === "DEFEND";
  if (ad > (isDef ? 0.85 : 0.7) || hOff > 0.55) return { kind: "miss", grade };
  const goodTiming = grade === "PERFECT" || grade === "GOOD";
  const bad = clamp((absErr - w.good) / (MISS_MS - w.good), 0, 1);
  const sweetW = 0.18 * (1 + (c.sweet ?? 0));
  const gq = 1 - 0.55 * clamp((ad - sweetW) / 0.5, 0, 1) - 0.45 * clamp(hOff / 0.5, 0, 1);
  const tf = grade === "PERFECT" ? 1.06 : grade === "GOOD" ? 1 - 0.12 * clamp((absErr - w.perfect) / Math.max(1, w.good - w.perfect), 0, 1) : 0.7 - 0.3 * bad;

  let zone: ContactZone;
  if (ad < sweetW && hOff < 0.08) zone = "middle";
  else if (ad > 0.45) zone = d > 0 ? "outside edge" : "inside edge";
  else if (hOff > 0.25) zone = c.ballY < def.yMin ? "toe end" : "top edge";
  else zone = "good";

  if (!goodTiming) {
    if (rnd() < 0.25 + 0.6 * bad) {
      if (grade === "LATE") zone = rnd() < 0.65 ? "outside edge" : "inside edge";
      else zone = rnd() < 0.5 ? "inside edge" : "top edge";
    } else if (zone === "middle" || zone === "good") zone = "mishit";
  } else {
    // good timing: a geometric edge is only a thick, safe mishit
    if (zone === "outside edge" || zone === "inside edge") zone = "mishit";
    const clean = zone === "middle" || zone === "good";
    const p = DIFFICULTY[diff].edge * (grade === "GOOD" ? 0.6 : 0) * (1 - (c.homeMis ?? 0));
    if (clean && !isDef && rnd() < p) zone = rnd() < 0.5 ? "top edge" : "toe end";
  }
  if (DIFFICULTY[diff].save > 0 && /edge/.test(zone) && rnd() < DIFFICULTY[diff].save) zone = "toe end";

  const sweet = (def.base * (0.5 + 0.5 * intent.power) + c.ballSpeed * 0.1) * gq * tf * (c.powerMul ?? 1);
  let speed = sweet;
  let elev = range(rnd, def.elev[0], def.elev[1]);
  let angle = intent.angleDeg + clamp(errMs * 0.22, -40, 40) + range(rnd, -4, 4);
  let wicket: "BOWLED" | "CAUGHT BEHIND" | null = null;
  if (intent.lofted && intent.shot !== "LOFT" && !isDef) elev = range(rnd, 24, 36);
  if ((intent.lofted || intent.shot === "LOFT") && c.ballY < 0.14) elev *= 0.45; // a yorker cannot be lifted cleanly

  switch (zone) {
    case "middle":
    case "good":
      break;
    case "mishit":
      speed = sweet * 0.55;
      elev = intent.lofted || intent.shot === "LOFT" ? range(rnd, 40, 58) : range(rnd, 4, 16);
      angle += range(rnd, -28, 28);
      break;
    case "outside edge":
      speed = c.ballSpeed * range(rnd, 0.45, 0.7);
      elev = range(rnd, 2, 14);
      angle = range(rnd, 150, 178);
      if (!goodTiming && rnd() < 0.6 * catchProbability(range(rnd, 0.3, 2.4), speed, 0.9)) wicket = "CAUGHT BEHIND";
      break;
    case "inside edge":
      speed = c.ballSpeed * range(rnd, 0.3, 0.5);
      elev = range(rnd, 1, 6);
      angle = -range(rnd, 145, 175);
      if (!goodTiming && c.stumpsBound && rnd() < 0.45) wicket = "BOWLED";
      break;
    case "top edge":
      speed = Math.max(9, sweet * 0.5);
      elev = range(rnd, 52, 72);
      angle += range(rnd, -40, 40);
      break;
    case "toe end":
      speed = range(rnd, 6, 11);
      elev = range(rnd, 1, 5);
      break;
  }
  return { kind: "hit", grade, zone, speed, elevDeg: elev, angleDeg: angle, perfect: grade === "PERFECT" && (zone === "middle" || zone === "good"), wicket };
}

/** Hold-and-release batting (Cricket League style): press to lift and hold the bat, release to swing. */
export const HOLD_FULL_MS = 700;
export const HOLD_LOFT_MS = 900;
/** dragging up by more than this share of the screen's short side lofts the shot (drag up = lofted) */
export const LOFT_DRAG = 0.14;
/** shorter than this without a drag is a tap: a forward defence */
export const TAP_HOLD_MS = 120;
export interface HoldRelease {
  heldMs: number;
  /** release time minus the ideal moment, ms; negative = early */
  errMs: number;
  /** ball across the crease at contact, m (+ = off side of a right-hander) */
  ballX: number;
  ballShort: boolean;
  side: 1 | -1;
  /** optional drag while holding, pixels; a clear drag aims the shot */
  dx?: number;
  dy?: number;
  minDim: number;
}
/** Holding longer = more power; a full hold lofts it. Without a drag, timing aims: early goes leg side, late goes off side, plus the ball's line. */
export function holdReleaseToShot(h: HoldRelease): ShotIntent {
  const power = 0.35 + 0.65 * clamp(h.heldMs / HOLD_FULL_MS, 0, 1);
  const lofted = h.heldMs >= HOLD_LOFT_MS || -(h.dy ?? 0) / Math.max(1, h.minDim) >= LOFT_DRAG;
  const drag = Math.hypot(h.dx ?? 0, h.dy ?? 0) / Math.max(1, h.minDim);
  if (h.heldMs < TAP_HOLD_MS && drag < TAP_LENGTH * 2) return { shot: "DEFEND", power: 0.2, lofted: false, angleDeg: 0 };
  let a: number;
  if (drag >= TAP_LENGTH * 2) a = (Math.atan2((h.dx ?? 0) * h.side, -(h.dy ?? 0)) * 180) / Math.PI;
  else a = clamp(h.errMs * 1.1 + h.ballX * h.side * 60, -120, 120);
  const r = (a * Math.PI) / 180;
  const base = swipeToShot({ dx: Math.sin(r) * h.side * 100, dy: -Math.cos(r) * 100, durationMs: 100, minDim: 100 }, h.ballShort, h.side);
  if (base.shot === "DEFEND") return { ...base, power: 0.2 };
  const shot = lofted && base.shot === "STRAIGHT_DRIVE" ? "LOFT" : base.shot;
  return { ...base, shot, power, lofted: lofted && base.shot !== "LATE_CUT" };
}

/** The direction and loft a drag while holding would give, for the aim arrow. Same maths as holdReleaseToShot. */
export function dragAim(dx: number, dy: number, side: 1 | -1, minDim: number): { aiming: boolean; angleDeg: number; lofted: boolean } {
  const drag = Math.hypot(dx, dy) / Math.max(1, minDim);
  return { aiming: drag >= TAP_LENGTH * 2, angleDeg: (Math.atan2(dx * side, -dy) * 180) / Math.PI, lofted: -dy / Math.max(1, minDim) >= LOFT_DRAG };
}
