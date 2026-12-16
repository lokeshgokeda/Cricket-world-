import type { DeliveryPath, Path, Vec3 } from "./ballFlight";
import { BALL_RADIUS, STRIKER_CREASE_Z, WICKET_WIDTH } from "./dimensions";
import type { Rnd } from "./rng";

/** Where the batter's pads are along the pitch. */
export const PAD_Z = STRIKER_CREASE_Z + 0.1;
/** Above this the ball hits the body, not the pad: never LBW. */
export const PAD_TOP = 0.85;
/** Half width of the line between wicket and wicket, ball included. */
export const IN_LINE = WICKET_WIDTH / 2 + BALL_RADIUS;
/** When a shot is played and missed, the front pad is behind the ball this often; otherwise it beats bat and pad. */
export const FRONT_PAD_CHANCE = 0.45;

/** Time and position where a sampled path crosses a given Z, or -1. */
export function crossingAtZ(p: Path, z: number, out: Vec3): number {
  const q = p.pos;
  for (let i = 1; i < p.n; i++) {
    const z0 = q[(i - 1) * 3 + 2]!;
    const z1 = q[i * 3 + 2]!;
    if (z0 < z && z1 >= z) {
      const a = (z - z0) / (z1 - z0);
      out.x = q[(i - 1) * 3]! + (q[i * 3]! - q[(i - 1) * 3]!) * a;
      out.y = q[(i - 1) * 3 + 1]! + (q[i * 3 + 1]! - q[(i - 1) * 3 + 1]!) * a;
      out.z = z;
      return (i - 1 + a) * p.dt;
    }
  }
  return -1;
}

export interface PadImpact {
  t: number;
  x: number;
  y: number;
  z: number;
}
/**
 * A ball that got past the bat: does it strike the pad?
 * The pads cover the batter's stance; when a shot was offered the front pad has also moved towards the line.
 */
export function padImpact(path: DeliveryPath, batterX: number, side: 1 | -1, shotOffered: boolean, rnd: Rnd): PadImpact | null {
  const at: Vec3 = { x: 0, y: 0, z: 0 };
  const t = crossingAtZ(path, PAD_Z, at);
  if (t < 0 || at.y > PAD_TOP) return null;
  const off = (at.x - batterX) * side; // + = towards the off side of the body
  const inStance = off >= -0.25 && off <= 0.22;
  const inStride = shotOffered && off > 0.22 && off <= 0.5;
  if (inStance || (inStride && rnd() < FRONT_PAD_CHANCE)) return { t, x: at.x, y: at.y, z: PAD_Z };
  return null;
}

export type Line = "IN LINE" | "OUTSIDE OFF" | "OUTSIDE LEG";
export interface LbwCall {
  pitching: Line | "FULL TOSS";
  impact: Line;
  wickets: "HITTING" | "MISSING";
  out: boolean;
}
export function lineOf(x: number, side: 1 | -1): Line {
  if (Math.abs(x) <= IN_LINE) return "IN LINE";
  return x * side > 0 ? "OUTSIDE OFF" : "OUTSIDE LEG";
}
/**
 * LBW law: not out if it pitched outside leg; impact must be in line unless no shot was offered
 * (then outside off also counts); and the ball must be going on to hit the stumps.
 */
export function lbwDecision(path: DeliveryPath, impact: { x: number; t: number }, side: 1 | -1, shotOffered: boolean): LbwCall {
  const pitched = path.tBounce >= 0 && path.tBounce < impact.t;
  const pitching: LbwCall["pitching"] = pitched ? lineOf(path.bounce.x, side) : "FULL TOSS";
  const imp = lineOf(impact.x, side);
  const wickets = path.hitsStumps ? "HITTING" : "MISSING";
  const impactOk = imp === "IN LINE" || (imp === "OUTSIDE OFF" && !shotOffered);
  return { pitching, impact: imp, wickets, out: pitching !== "OUTSIDE LEG" && impactOk && wickets === "HITTING" };
}
