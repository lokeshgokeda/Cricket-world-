import { clamp } from "./rng";
import { STRIKER_CREASE_Z } from "./dimensions";

export const RUN_DISTANCE = STRIKER_CREASE_Z * 2;
export const RUN_SPEED = 6.4;
export const RUN_START = 0.35;
export const RUN_TURN = 0.18;
export const RUN_SECONDS = RUN_DISTANCE / RUN_SPEED;

/** Proposed physical run-out model; the exact reference coefficients await V74/V75. */
export function runOutProbability(shortByM: number, throwDistance: number, ballSpeed: number, skill: number): number {
  if (shortByM <= 0) return 0;
  return clamp((0.45 + shortByM * 0.12 + (skill - 0.85) * 0.5 - throwDistance * 0.003 - Math.max(0, ballSpeed - 20) * 0.004), 0.05, 0.95);
}
export function completedRuns(t: number, requested: number): number {
  if (t < RUN_START + RUN_SECONDS) return 0;
  return Math.min(requested, 1 + Math.floor((t - RUN_START - RUN_SECONDS) / (RUN_SECONDS + RUN_TURN)));
}
export function runProgress(t: number, requested: number): { completed: number; fraction: number; active: boolean } {
  const completed = completedRuns(t, requested);
  const start = RUN_START + completed * (RUN_SECONDS + RUN_TURN);
  const fraction = completed >= requested ? 0 : clamp((t - start) / RUN_SECONDS, 0, 1);
  return { completed, fraction, active: t >= start && completed < requested };
}
export function safeRuns(returnAt: number): number {
  return clamp(completedRuns(Math.max(0, returnAt - 0.45), 3), 0, 3);
}
