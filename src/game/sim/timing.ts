export type Difficulty = "EASY" | "MEDIUM" | "HARD";
export type Grade = "PERFECT" | "GOOD" | "EARLY" | "LATE";

/** V75 timing windows in milliseconds either side of the ideal moment. */
export const TIMING_WINDOWS: Record<Difficulty, { perfect: number; good: number }> = {
  EASY: { perfect: 44, good: 75 },
  MEDIUM: { perfect: 35, good: 60 },
  HARD: { perfect: 28, good: 48 },
};
/** Bowler line and length error, and the chance a clean but not perfect hit is mishit (V73.1). */
export const DIFFICULTY: Record<Difficulty, { acc: number; edge: number; save: number }> = {
  EASY: { acc: 0.36, edge: 0, save: 0.3 },
  MEDIUM: { acc: 0.2, edge: 0.03, save: 0 },
  HARD: { acc: 0.1, edge: 0.06, save: 0 },
};
/** A swing further off than this misses the ball completely. */
export const MISS_MS = 170;

/** errMs < 0 means the bat arrived before the ball. homeTim widens the windows slightly (home advantage). */
export function gradeTiming(errMs: number, diff: Difficulty, homeTim = 0): Grade {
  const w = TIMING_WINDOWS[diff];
  const a = Math.abs(errMs);
  const f = 1 + homeTim;
  if (a <= w.perfect * f) return "PERFECT";
  if (a <= w.good * f) return "GOOD";
  return errMs < 0 ? "EARLY" : "LATE";
}
