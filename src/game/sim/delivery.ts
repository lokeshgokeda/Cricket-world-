import type { PitchK } from "./data";
import { clamp, range, type Rnd } from "./rng";

export type DeliveryType = "PACE" | "SWING" | "SEAM" | "OFFSPIN" | "LEGSPIN" | "YORKER" | "BOUNCER" | "SLOWER" | "WIDEYORK";
export const DELIVERY_TYPES: DeliveryType[] = ["PACE", "SWING", "SEAM", "OFFSPIN", "LEGSPIN", "YORKER", "BOUNCER", "SLOWER", "WIDEYORK"];
export type Phase = "PP" | "MID" | "DEATH";
export type PitchKind = "SPIN" | "GREEN" | "BOUNCY" | "SLOW" | "FLAT";
export type BowlerKind = "pace" | "spin" | "spinOff" | "spinLeg";

export interface ChooseCtx {
  phase: Phase;
  pitch: PitchKind;
  kind: BowlerKind;
  /** required run rate when chasing */
  rrr: number | null;
  ballsLeft: number;
  lastBoundary: boolean;
  setBatter: boolean;
  /** last balls to this batter */
  batSeq: DeliveryType[];
  /** last balls of the innings */
  seq: DeliveryType[];
}

export function pitchKindOf(pitchKey: string): PitchKind {
  const k = pitchKey.toUpperCase();
  if (/TURN|DRY|DUST|WORN/.test(k)) return "SPIN";
  if (/GREEN/.test(k)) return "GREEN";
  if (/BOUNC/.test(k)) return "BOUNCY";
  if (/SLOW/.test(k)) return "SLOW";
  return "FLAT";
}

/** V73.1 weights, unchanged. A type that was bowled three times running gets weight 0. */
export function deliveryWeights(c: ChooseCtx): Record<DeliveryType, number> {
  const W: Record<DeliveryType, number> = { PACE: 3, SWING: 2, SEAM: 2, OFFSPIN: 1.2, LEGSPIN: 1.2, YORKER: 1, BOUNCER: 1, SLOWER: 1, WIDEYORK: 0.5 };
  const m = (k: DeliveryType, f: number) => {
    W[k] *= f;
  };
  if (c.kind.startsWith("spin")) {
    (["PACE", "SWING", "SEAM", "YORKER", "BOUNCER", "WIDEYORK"] as DeliveryType[]).forEach((k) => m(k, 0.04));
    W.OFFSPIN = c.kind === "spinLeg" ? 0.9 : 4;
    W.LEGSPIN = c.kind === "spinOff" ? 0.8 : 3.6;
    W.SLOWER = 1.3;
    if (c.phase === "DEATH") {
      W.SLOWER = 2.4;
      W.WIDEYORK = 0.5;
      W.YORKER = 0.3;
    }
  } else {
    m("OFFSPIN", 0.03);
    m("LEGSPIN", 0.03);
  }
  if (c.phase === "PP") {
    m("SWING", 1.8); m("SEAM", 1.5); m("PACE", 1.3); m("YORKER", 0.4); m("SLOWER", 0.5); m("OFFSPIN", 0.6); m("LEGSPIN", 0.6);
  } else if (c.phase === "MID") {
    m("OFFSPIN", 1.6); m("LEGSPIN", 1.6); m("SLOWER", 1.3); m("YORKER", 0.7); m("WIDEYORK", 0.6);
  } else {
    m("YORKER", 3.4); m("SLOWER", 2.2); m("WIDEYORK", 2.6); m("BOUNCER", 1.5); m("SWING", 0.6); m("SEAM", 0.6); m("OFFSPIN", 0.6); m("LEGSPIN", 0.6);
  }
  if (c.pitch === "SPIN") {
    m("OFFSPIN", 1.8); m("LEGSPIN", 1.8); m("SEAM", 0.6); m("SWING", 0.6);
  } else if (c.pitch === "GREEN") {
    m("SWING", 1.7); m("SEAM", 1.8); m("OFFSPIN", 0.5); m("LEGSPIN", 0.5);
  } else if (c.pitch === "BOUNCY") {
    m("BOUNCER", 2.2); m("PACE", 1.3);
  } else if (c.pitch === "SLOW") {
    m("SLOWER", 1.8); m("OFFSPIN", 1.3); m("LEGSPIN", 1.3); m("PACE", 0.8);
  } else {
    m("YORKER", 1.3); m("SLOWER", 1.2); m("WIDEYORK", 1.2);
  }
  if (c.rrr != null && (c.rrr > 9 || c.ballsLeft <= 6)) {
    m("YORKER", 1.3); m("WIDEYORK", 1.3); m("SLOWER", 1.2);
  } else if (c.rrr != null && c.rrr < 6) {
    m("SWING", 1.2); m("SEAM", 1.2);
  }
  if (c.lastBoundary) {
    m("YORKER", 1.5); m("SLOWER", 1.4); m("WIDEYORK", 1.3);
  }
  if (c.setBatter) {
    m("BOUNCER", 1.5); m("YORKER", 1.3);
  }
  const rec = c.batSeq.slice(-2);
  for (const k of DELIVERY_TYPES) if (rec.includes(k)) W[k] *= 0.6;
  const s = c.seq;
  const n = s.length;
  const l1 = s[n - 1];
  const l2 = s[n - 2];
  const l3 = s[n - 3];
  if (l1) W[l1] *= 0.8;
  if (l1 && l1 === l2) W[l1] *= 0.5;
  if (l1 && l1 === l2 && l2 === l3) W[l1] = 0;
  return W;
}

export function chooseDelivery(c: ChooseCtx, rnd: Rnd): DeliveryType {
  const W = deliveryWeights(c);
  let tot = 0;
  for (const k of DELIVERY_TYPES) tot += W[k];
  let r = rnd() * tot;
  for (const k of DELIVERY_TYPES) {
    r -= W[k];
    if (r <= 0 && W[k] > 0) return k;
  }
  return DELIVERY_TYPES.find((k) => W[k] > 0) ?? "PACE";
}

export interface DeliverySpec {
  type: DeliveryType;
  /** label shown on the bowler card */
  tag: string;
  isSpin: boolean;
  /** release speed, m/s */
  speed: number;
  /** distance from the striker's stumps to the pitching point, m */
  lengthM: number;
  /** world X of the pitching point */
  lineX: number;
  /** sideways acceleration in the air, m/s^2 (world X) */
  swingAcc: number;
  /** sideways speed added at the bounce by seam or spin, m/s (world X) */
  breakVel: number;
  /** extra downward acceleration from over-spin, m/s^2 */
  dip: number;
  releaseX: number;
  releaseY: number;
  releaseZ: number;
  /** revolutions per second, for the visible seam */
  revs: number;
}

const TAGS: Record<DeliveryType, string> = {
  PACE: "PACE", SWING: "SWING", SEAM: "SEAM", OFFSPIN: "OFF SPIN", LEGSPIN: "LEG SPIN", YORKER: "YORKER", BOUNCER: "BOUNCER", SLOWER: "SLOWER BALL", WIDEYORK: "WIDE YORKER",
};

/**
 * Turns a delivery type into numbers for the flight maths.
 * side: +1 right-handed striker (off side = +X), -1 left-handed.
 * accErr: bowler line and length error from difficulty (0.36 / 0.20 / 0.10).
 */
export function makeDeliverySpec(type: DeliveryType, k: PitchK, wear: number, accErr: number, side: 1 | -1, rnd: Rnd): DeliverySpec {
  const isSpin = type === "OFFSPIN" || type === "LEGSPIN";
  let speed = range(rnd, 36, 40);
  let lengthM = range(rnd, 5.5, 8.5);
  let off = range(rnd, -0.05, 0.3); // metres outside the middle stump towards off
  let swingAcc = 0;
  let breakVel = 0;
  let dip = 0;
  let tag = TAGS[type];
  let revs = 22;
  switch (type) {
    case "PACE":
      break;
    case "SWING": {
      speed = range(rnd, 33, 36.5);
      lengthM = range(rnd, 4.2, 6.8);
      const out = rnd() < 0.55;
      const a = range(rnd, 3, 5.4) * k.swing;
      swingAcc = (out ? 1 : -1) * a * side;
      tag = out ? "OUTSWING" : "INSWING";
      off = out ? range(rnd, -0.1, 0.12) : range(rnd, 0.15, 0.4);
      break;
    }
    case "SEAM":
      speed = range(rnd, 34, 37.5);
      lengthM = range(rnd, 6, 8);
      breakVel = (rnd() < 0.5 ? -1 : 1) * range(rnd, 0.6, 1.5) * k.seam;
      off = range(rnd, 0.05, 0.3);
      break;
    case "OFFSPIN":
      speed = range(rnd, 22, 25);
      lengthM = range(rnd, 3.4, 5.6);
      breakVel = -range(rnd, 1.3, 2.5) * k.turn * (1 + 0.6 * wear);
      swingAcc = range(rnd, 0.4, 1.1); // drift away before it turns back
      dip = range(rnd, 1, 2.4);
      off = range(rnd, 0.15, 0.45) * side;
      revs = 30;
      break;
    case "LEGSPIN":
      speed = range(rnd, 21.5, 24.5);
      lengthM = range(rnd, 3.4, 5.6);
      breakVel = range(rnd, 1.4, 2.8) * k.turn * (1 + 0.6 * wear);
      swingAcc = -range(rnd, 0.4, 1.2);
      dip = range(rnd, 1.2, 2.8);
      off = range(rnd, -0.3, 0.05) * side;
      revs = 34;
      break;
    case "YORKER":
      speed = range(rnd, 37, 40.5);
      lengthM = range(rnd, 0.7, 1.7);
      off = range(rnd, -0.08, 0.12);
      break;
    case "BOUNCER":
      speed = range(rnd, 37, 40.5);
      lengthM = range(rnd, 10.2, 11.8);
      off = range(rnd, -0.25, 0.1);
      break;
    case "SLOWER":
      speed = range(rnd, 27, 30.5);
      lengthM = range(rnd, 5, 7);
      dip = range(rnd, 0.5, 1.5);
      revs = 14;
      break;
    case "WIDEYORK":
      speed = range(rnd, 36.5, 40);
      lengthM = range(rnd, 0.9, 1.8);
      off = range(rnd, 0.8, 0.97);
      break;
  }
  // bowler error
  lengthM += (rnd() - 0.5) * 2 * accErr * 3.2;
  off += (rnd() - 0.5) * 2 * accErr * 0.55;
  if (type === "WIDEYORK") lengthM = clamp(lengthM, 0.9, 1.8);
  lengthM = clamp(lengthM, 0.4, 12.5);
  speed *= isSpin ? 1 : clamp(k.pace, 0.94, 1.03);
  const lineX = (isSpin ? off : off * side);
  return {
    type, tag, isSpin, speed, lengthM, lineX, swingAcc, breakVel, dip,
    // right arm over the wicket: released from the off side of a right-hander, angling in
    releaseX: isSpin ? 0.5 : 0.62,
    releaseY: isSpin ? 2.0 : 2.18,
    releaseZ: -8.75,
    revs,
  };
}
