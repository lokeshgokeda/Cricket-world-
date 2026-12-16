import type { PitchK } from "./data";
import { makeDeliverySpec, type DeliverySpec, type DeliveryType } from "./delivery";
import { STRIKER_STUMPS_Z } from "./dimensions";
import { NO_EFFECTS, type UpgradeEffects } from "./league";
import { clamp, range, type Rnd } from "./rng";
import type { Grade } from "./timing";

/**
 * Bowling controls. The player picks a style, drags a target on the pitch map, swipes for curve and
 * taps at the right moment to release. This file turns those four choices into the same DeliverySpec
 * the batting side already uses, so the ball flight, bounce, LBW and wides all work unchanged.
 * Pure logic: no three, React or DOM imports.
 */
export type BowlStyle = "FAST" | "SWING" | "SPIN" | "YORKER" | "BOUNCER" | "SLOWER";
export const BOWL_STYLES: BowlStyle[] = ["FAST", "SWING", "SPIN", "YORKER", "BOUNCER", "SLOWER"];

export interface BowlStyleInfo {
  id: BowlStyle;
  label: string;
  blurb: string;
  isSpin: boolean;
  /** the delivery type from delivery.ts this style bowls (spin picks off or leg from the curve) */
  type: DeliveryType;
  /** the pitching point may only be placed between these distances from the striker's stumps, m */
  length: [number, number];
  /** where the target marker starts: metres to the off side of middle stump, and length */
  start: { off: number; length: number };
}
export const STYLE_INFO: Record<BowlStyle, BowlStyleInfo> = {
  FAST: { id: "FAST", label: "FAST", blurb: "Raw pace on a good length.", isSpin: false, type: "PACE", length: [3.4, 9.5], start: { off: 0.2, length: 6.6 } },
  SWING: { id: "SWING", label: "SWING", blurb: "Swipe sideways to swing it in or out.", isSpin: false, type: "SWING", length: [2.8, 8.2], start: { off: 0.15, length: 5.4 } },
  SPIN: { id: "SPIN", label: "SPIN", blurb: "Swipe left or right for off or leg spin.", isSpin: true, type: "OFFSPIN", length: [2.4, 7.4], start: { off: 0.2, length: 4.6 } },
  YORKER: { id: "YORKER", label: "YORKER", blurb: "Full and at the toes. Hard to hit, easy to over-pitch.", isSpin: false, type: "YORKER", length: [0.5, 2.3], start: { off: 0.05, length: 1.2 } },
  BOUNCER: { id: "BOUNCER", label: "BOUNCER", blurb: "Short and fast at the body.", isSpin: false, type: "BOUNCER", length: [8.6, 12.2], start: { off: -0.1, length: 10.6 } },
  SLOWER: { id: "SLOWER", label: "SLOWER", blurb: "Off the pace to beat an early shot.", isSpin: false, type: "SLOWER", length: [3.6, 9], start: { off: 0.2, length: 6 } },
};

/** Where the ball is aimed to pitch. off: metres to the off side of middle stump (negative = leg side). length: metres from the striker's stumps. */
export interface BowlTarget {
  off: number;
  length: number;
}
export const MAX_OFF = 1.45;
export const MAX_LEG = -1.1;
export function clampTarget(style: BowlStyle, t: BowlTarget): BowlTarget {
  const [lo, hi] = STYLE_INFO[style].length;
  return { off: clamp(t.off, MAX_LEG, MAX_OFF), length: clamp(t.length, lo, hi) };
}
export function defaultTarget(style: BowlStyle): BowlTarget {
  return { ...STYLE_INFO[style].start };
}
/** Names for the length bands drawn on the pitch map. */
export function lengthLabel(lengthM: number): "YORKER" | "FULL" | "GOOD" | "SHORT" | "BOUNCER" {
  return lengthM < 2.3 ? "YORKER" : lengthM < 4.4 ? "FULL" : lengthM < 7 ? "GOOD" : lengthM < 9 ? "SHORT" : "BOUNCER";
}

/** Release timing: the meter sweeps and the player taps. Wider than batting because it is a single tap on a moving bar. */
export const RELEASE_WINDOWS = { perfect: 60, good: 135 };
export const RELEASE_METER_SECONDS = 1.1;
/** errMs < 0 means the tap came before the ideal moment. */
export function gradeRelease(errMs: number): Grade {
  const a = Math.abs(errMs);
  if (a <= RELEASE_WINDOWS.perfect) return "PERFECT";
  if (a <= RELEASE_WINDOWS.good) return "GOOD";
  return errMs < 0 ? "EARLY" : "LATE";
}

export interface ReleaseError {
  /** added to the aimed length, m (negative = fuller) */
  lengthDelta: number;
  /** added to the aimed line, m (world X is applied by the caller through `side`) */
  lineDelta: number;
  speedMul: number;
  /** short label for the result: what went wrong */
  note: string;
}
/**
 * A perfect release lands where it was aimed. A good one is close. An early release (before the
 * ideal moment) comes out too full, down to a full toss; a late release comes out short and wide.
 */
export function releaseError(grade: Grade, errMs: number, rnd: Rnd): ReleaseError {
  const a = Math.abs(errMs);
  const sign = () => (rnd() < 0.5 ? -1 : 1);
  if (grade === "PERFECT") return { lengthDelta: range(rnd, -0.08, 0.08), lineDelta: range(rnd, -0.03, 0.03), speedMul: 1.01, note: "Perfect release" };
  if (grade === "GOOD") {
    const f = clamp((a - RELEASE_WINDOWS.perfect) / (RELEASE_WINDOWS.good - RELEASE_WINDOWS.perfect), 0, 1);
    return { lengthDelta: sign() * (0.1 + 0.4 * f) * rnd(), lineDelta: sign() * (0.04 + 0.2 * f) * rnd(), speedMul: 1, note: "Good release" };
  }
  const f = clamp((a - RELEASE_WINDOWS.good) / 220, 0, 1);
  if (grade === "EARLY") return { lengthDelta: -(1.4 + 1.8 * f), lineDelta: sign() * (0.15 + 0.35 * f), speedMul: 0.97, note: "Released early: too full" };
  return { lengthDelta: 1.2 + 1.8 * f, lineDelta: sign() * (0.55 + 0.75 * f), speedMul: 0.97, note: "Released late: short and wide" };
}

export interface PlayerDeliveryInput {
  style: BowlStyle;
  target: BowlTarget;
  /** -1..1 swipe: + = towards the off side of a right-hander. Swing: out. Spin: leg-spin. */
  curve: number;
  grade: Grade;
  /** release error in ms, for how bad an early or late release is */
  errMs: number;
  side: 1 | -1;
  k: PitchK;
  wear: number;
  effects?: UpgradeEffects;
  rnd: Rnd;
}
export interface PlayerDelivery {
  spec: DeliverySpec;
  error: ReleaseError;
  /** the type actually bowled, after the curve picked off or leg spin */
  type: DeliveryType;
}

/** Curve strength from the swipe: even a tiny swipe gives a little movement, a full one the most. */
export function curveStrength(curve: number): number {
  return 0.4 + 0.9 * Math.abs(clamp(curve, -1, 1));
}

/** Everything the player chose, as a DeliverySpec for simulateDelivery. */
export function makePlayerDelivery(i: PlayerDeliveryInput): PlayerDelivery {
  const fx = i.effects ?? NO_EFFECTS;
  const info = STYLE_INFO[i.style];
  const curve = clamp(i.curve, -1, 1);
  // spin type comes from the swipe: towards the off side is leg spin (turns away from a right-hander), the other way is off spin
  const type: DeliveryType = i.style === "SPIN" ? (curve >= 0 ? "LEGSPIN" : "OFFSPIN") : info.type;
  const spec = makeDeliverySpec(type, i.k, i.wear, 0, i.side, i.rnd);
  const error = releaseError(i.grade, i.errMs, i.rnd);
  // pace and spin upgrades make the bowler a little more accurate
  error.lengthDelta *= 1 - fx.bowlAccuracy;
  error.lineDelta *= 1 - fx.bowlAccuracy;
  const t = clampTarget(i.style, i.target);
  // bowler error from the release, then clamp: a mistake can leave the style's normal band
  const length = clamp(t.length + error.lengthDelta, 0.35, 12.4);
  const lineOff = t.off + error.lineDelta;
  const tx = lineOff * i.side;
  // aimed pitching point -> the line the ball passes the stumps on (the flight code pitches a little short of it)
  const zB = STRIKER_STUMPS_Z - length;
  const D = zB - spec.releaseZ;
  spec.lengthM = length;
  spec.lineX = spec.releaseX + (tx - spec.releaseX) * ((D + length) / D);
  const s = curveStrength(curve);
  if (i.style === "SWING") {
    const out = curve >= 0;
    spec.swingAcc = (out ? 1 : -1) * Math.abs(spec.swingAcc || 4) * s * i.k.swing * fx.bowlSpin * i.side;
    spec.tag = out ? "OUTSWING" : "INSWING";
  } else if (i.style === "SPIN") {
    spec.breakVel = Math.sign(spec.breakVel || (curve >= 0 ? 1 : -1)) * Math.abs(spec.breakVel) * (0.45 + 0.9 * Math.abs(curve)) * fx.bowlSpin;
    spec.swingAcc *= fx.bowlSpin;
    spec.dip *= fx.bowlSpin;
  } else {
    // seam movement off the pitch for the other styles, from the same swipe
    spec.breakVel = curve * 0.9 * i.k.seam * (i.style === "FAST" ? 1 : 0.5);
  }
  spec.speed *= (spec.isSpin ? 1 : fx.bowlPace) * error.speedMul;
  return { spec, error, type };
}

/** How good a delivery was, 0..1, for the XP bonus and the shot-by-shot call-outs. Used only for feedback. */
export function deliveryQuality(grade: Grade): number {
  return grade === "PERFECT" ? 1 : grade === "GOOD" ? 0.7 : 0.25;
}
