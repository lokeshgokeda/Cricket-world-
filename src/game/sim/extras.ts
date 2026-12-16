import type { DeliveryPath } from "./ballFlight";
import type { Rnd } from "./rng";

/** A conservative overstep rate; a no-ball adds one and does not consume a legal delivery. */
export const NO_BALL_CHANCE = 0.012;
/** Wide lines from middle stump, in metres, including the ball. Leg side is stricter. */
export const WIDE_OFF_LINE = 0.9;
export const WIDE_LEG_LINE = 0.75;

export function rollNoBall(rnd: Rnd): boolean {
  return rnd() < NO_BALL_CHANCE;
}

/** A ball the bat did not touch is wide when it passes outside the wide line. */
export function isWide(path: DeliveryPath, side: 1 | -1, batContact: boolean): boolean {
  if (batContact || path.tStumps < 0) return false;
  const off = path.atStumps.x * side;
  return off > WIDE_OFF_LINE || off < -WIDE_LEG_LINE;
}

/** Rare byes when a deviating ball beats both bat and keeper. Full fielding arrives in stage 4. */
export function byeRuns(path: DeliveryPath, rnd: Rnd): number {
  if (Math.abs(path.atStumps.x) < 0.45 || rnd() >= 0.16) return 0;
  return rnd() < 0.12 ? 4 : 1;
}
