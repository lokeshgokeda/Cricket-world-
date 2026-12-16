import type { DeliveryPath } from "./ballFlight";
import type { DeliverySpec } from "./delivery";
import { isWide } from "./extras";
import { bestAngle } from "./fieldPlacement";
import type { FielderSlot } from "./fielding";
import { clamp, range, type Rnd } from "./rng";
import { SHOTS, type ShotId, type ShotIntent } from "./shot";
import type { Difficulty } from "./timing";

/**
 * The computer batter in the bowling innings. It reads the line and length of the ball you bowled,
 * chooses a shot, aims for a gap in the field you set, and then plays it with a timing and footwork
 * error that depends on the opponent's strength. Mistakes are not scripted: a poor judgement of line
 * or a bad timing goes through the same contact rules as the player's own batting (resolveContact),
 * so it misses, edges or skies the ball just as a human would.
 *
 * Pure logic: no three, React or DOM imports.
 */

/** The batter's stance is this far to the leg side of middle stump, and footwork moves him this far either way. */
export const STANCE_OFFSET = 0.32;
export const FOOTWORK_REACH = 0.45;

export interface Skill {
  /** timing error, standard deviation in ms */
  sigma: number;
  /** footwork error, standard deviation in slider units */
  foot: number;
  /** chance the batter picks the most open gap instead of a random angle in the shot's range */
  gap: number;
  /** chance he leaves a ball that is clearly wide */
  leaveWide: number;
  /** base appetite for attacking shots, 0..1 */
  aggression: number;
}
export const AI_SKILL: Record<Difficulty, Skill> = {
  EASY: { sigma: 50, foot: 0.24, gap: 0.35, leaveWide: 0.55, aggression: 0.44 },
  MEDIUM: { sigma: 38, foot: 0.16, gap: 0.7, leaveWide: 0.78, aggression: 0.52 },
  HARD: { sigma: 28, foot: 0.08, gap: 0.9, leaveWide: 0.92, aggression: 0.6 },
};

/**
 * resolveContact grades timing with windows made for a human player, where a harder setting means
 * narrower windows. The computer batter is the opposite: a stronger opponent should time it better,
 * so the mapping is inverted (and no opponent gets windows narrower than MEDIUM).
 */
export const AI_TIMING_DIFF: Record<Difficulty, Difficulty> = { EASY: "MEDIUM", MEDIUM: "EASY", HARD: "EASY" };

export interface AiContext {
  difficulty: Difficulty;
  side: 1 | -1;
  rnd: Rnd;
  /** the field the player has set, mirrored for the batter's hand */
  field: readonly FielderSlot[];
  rope: number;
  /** balls left in the innings, or null for an open innings */
  ballsLeft: number | null;
  /** required run rate when chasing */
  rrr: number | null;
  wicketsLeft: number;
}
export interface AiDecision {
  kind: "play" | "leave";
  /** null when the ball is left */
  intent: ShotIntent | null;
  /** release time minus the ideal moment, ms (negative = early). 0 when the ball is left. */
  errMs: number;
  /** footwork slider position, -1..1 (the same control the player uses) */
  footwork: number;
  /** why, for the commentary line */
  note: string;
}

const gauss = (rnd: Rnd) => (rnd() + rnd() + rnd() - 1.5) * 2;

/** A base direction and how far the batter will look either side of it for a gap. */
const SHOT_AIM: Record<ShotId, { angle: number; window: number }> = {
  STRAIGHT_DRIVE: { angle: 0, window: 22 },
  COVER_DRIVE: { angle: 38, window: 22 },
  CUT: { angle: 90, window: 16 },
  LATE_CUT: { angle: 125, window: 12 },
  FLICK: { angle: -40, window: 25 },
  PULL: { angle: -85, window: 20 },
  SWEEP: { angle: -80, window: 22 },
  LOFT: { angle: 0, window: 40 },
  DEFEND: { angle: 0, window: 0 },
};

/** How attacking the batter is right now: his own strength, the chase and the wickets in hand. */
export function appetite(ctx: AiContext): number {
  let a = AI_SKILL[ctx.difficulty].aggression;
  if (ctx.rrr != null) a += clamp((ctx.rrr - 7.5) * 0.05, -0.1, 0.3);
  if (ctx.ballsLeft != null && ctx.ballsLeft <= 12) a += 0.1;
  if (ctx.wicketsLeft <= 2) a -= 0.08;
  return clamp(a, 0.1, 0.9);
}

/** The shot a batter would pick for this line and length. rel = metres to the off side of his body at contact. */
export function chooseShot(rel: number, lengthM: number, ballY: number, isSpin: boolean, aggro: number, rnd: Rnd): ShotId {
  const r = rnd();
  const yorker = lengthM < 2.3 || ballY < 0.2;
  const short = lengthM > 7.2 && !isSpin;
  const full = lengthM < 4.2;
  if (yorker) return r < 0.5 + (1 - aggro) * 0.3 ? "DEFEND" : rel < 0.1 ? "FLICK" : "LOFT";
  if (short) {
    if (rel > 0.95) return "LATE_CUT";
    if (rel > 0.45) return "CUT";
    return r < 0.2 + aggro * 0.5 ? "PULL" : "DEFEND";
  }
  if (isSpin) {
    if (rel > 0.75) return "CUT";
    if (rel < 0.1) return r < 0.5 ? "SWEEP" : "FLICK";
    return r < aggro + 0.25 ? "COVER_DRIVE" : "DEFEND";
  }
  if (full) {
    if (rel < 0.05) return "FLICK";
    if (rel > 0.5) return "COVER_DRIVE";
    return r < 0.3 && aggro > 0.4 ? "LOFT" : "STRAIGHT_DRIVE";
  }
  // good length
  if (rel > 0.85) return "CUT";
  if (rel < -0.05) return "FLICK";
  if (rel > 0.4) return r < aggro + 0.15 ? "COVER_DRIVE" : "DEFEND";
  return r < aggro * 0.8 ? "STRAIGHT_DRIVE" : "DEFEND";
}

/**
 * Decide what the batter does with a delivery. Called once at release, with the ball's real flight,
 * so the choice reacts to where it will actually pass.
 */
export function decideAiShot(path: DeliveryPath, spec: DeliverySpec, ctx: AiContext): AiDecision {
  const sk = AI_SKILL[ctx.difficulty];
  const rnd = ctx.rnd;
  const side = ctx.side;
  const stanceX = -STANCE_OFFSET * side;
  const contactX = path.contact.x;
  const rel = (contactX - stanceX) * side;
  const aggro = appetite(ctx);

  // leave: a clearly wide ball, or a high bouncer, when it is not going to hit the stumps
  const wide = isWide(path, side, false);
  const bouncerOverHead = path.contact.y > 1.85;
  if (!path.hitsStumps && ((wide && rnd() < sk.leaveWide) || (bouncerOverHead && rnd() < 0.7))) {
    return { kind: "leave", intent: null, errMs: 0, footwork: clamp((contactX - side * SHOTS.DEFEND.reach - stanceX) / FOOTWORK_REACH, -1, 1) * 0.5, note: wide ? "Leaves the wide" : "Ducks the bouncer" };
  }

  const shot = chooseShot(rel, spec.lengthM, path.contact.y, spec.isSpin, aggro, rnd);
  const lofted = shot === "LOFT" || (shot !== "DEFEND" && shot !== "LATE_CUT" && rnd() < aggro * 0.45);
  const aim = SHOT_AIM[shot];
  let angle = aim.angle;
  if (shot !== "DEFEND") {
    angle = rnd() < sk.gap ? bestAngle(ctx.field, side, aim.angle, aim.window, lofted, ctx.rope) : aim.angle + range(rnd, -aim.window, aim.window);
  }
  const power = shot === "DEFEND" ? 0.2 : clamp(0.5 + 0.55 * aggro + (lofted ? 0.15 : 0) + range(rnd, -0.1, 0.15), 0.35, 1);

  // footwork: move to where the shot wants the ball, with an error that depends on the batter
  const reach = SHOTS[shot].reach;
  const idealX = contactX - side * reach;
  const footwork = clamp((idealX - stanceX) / FOOTWORK_REACH + gauss(rnd) * sk.foot, -1, 1);

  // timing: the stronger the opponent, the smaller the error; movement, pace changes and yorkers add to it
  let sigma = sk.sigma;
  sigma *= 1 + Math.abs(spec.swingAcc) * 0.07 + Math.abs(spec.breakVel) * 0.14;
  if (spec.type === "YORKER" || spec.type === "WIDEYORK") sigma *= 1.2;
  if (spec.type === "BOUNCER") sigma *= 1.12;
  if (spec.speed > 38.5) sigma *= 1.06;
  if (Math.abs(contactX * side) > 0.8) sigma *= 1.12;
  let bias = 0;
  // a slower ball is played too early: the classic way to beat an attacking batter
  if (spec.type === "SLOWER") bias = -range(rnd, 25, 70) * (0.6 + aggro);
  const errMs = gauss(rnd) * sigma + bias;
  return {
    kind: "play",
    intent: { shot, power, lofted, angleDeg: angle },
    errMs,
    footwork,
    note: shot === "DEFEND" ? "Defends" : lofted ? "Goes aerial" : "Plays a shot",
  };
}
