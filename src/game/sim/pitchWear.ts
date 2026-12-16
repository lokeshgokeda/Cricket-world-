import { PITCHES, type PitchKey } from "./data";
import { clamp } from "./rng";

/** Legal balls needed for a completely fresh pitch to become fully worn on a normal-wear surface. */
export const FULL_WEAR_BALLS = 666;

/** Wear carries through a match. The pitch profile's V75 wear rate controls how quickly it grows. */
export function pitchWearAt(pitch: PitchKey, legalBalls: number): number {
  const p = PITCHES[pitch];
  return clamp(p.w0 + (Math.max(0, legalBalls) * p.k.wr) / FULL_WEAR_BALLS, 0, 1);
}
