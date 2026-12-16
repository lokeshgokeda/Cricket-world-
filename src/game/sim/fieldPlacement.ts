import { CIRCLE_RADIUS, STRIKER_CREASE_Z, STRIKER_STUMPS_Z } from "./dimensions";
import { fieldPositions, type FielderSlot } from "./fielding";
import { clamp } from "./rng";

/**
 * Field placing for the bowling innings. Pure logic: the view draws the dots, the AI batter and the
 * batting aim arrow read the same gaps. Coordinates are world metres: +x is the off side of a
 * right-hander, +z is behind the striker's stumps, the pitch runs along z.
 */
export type FieldPreset = "STANDARD" | "ATTACKING" | "DEFENSIVE" | "DEATH";
export const FIELD_PRESETS: FieldPreset[] = ["ATTACKING", "STANDARD", "DEFENSIVE", "DEATH"];
export const PRESET_LABEL: Record<FieldPreset, string> = { STANDARD: "BALANCED", ATTACKING: "ATTACKING", DEFENSIVE: "DEFENSIVE", DEATH: "DEATH" };

/** Fielders other than the bowler and keeper (the last two slots) that may stand outside the 30-yard circle. */
export const MAX_OUTSIDE = 5;
/** Slots 0..8 can be moved; 9 is the bowler and 10 the keeper. */
export const MOVABLE = 9;
const MIN_X = 1.9;
const HALF_Z = 12.4;

/** The circle is two semicircles joined by straight lines along the pitch. */
export function insideCircle(x: number, z: number): boolean {
  const dz = Math.max(0, Math.abs(z) - STRIKER_STUMPS_Z);
  return Math.hypot(x, dz) <= CIRCLE_RADIUS;
}
/** How many of the nine movable fielders stand outside the circle. */
export function outsideCount(slots: readonly FielderSlot[]): number {
  let n = 0;
  for (let i = 0; i < Math.min(MOVABLE, slots.length); i++) if (!insideCircle(slots[i]!.x, slots[i]!.z)) n++;
  return n;
}
export function validateField(slots: readonly FielderSlot[]): { ok: boolean; outside: number; message: string } {
  const outside = outsideCount(slots);
  return outside > MAX_OUTSIDE ? { ok: false, outside, message: `Only ${MAX_OUTSIDE} fielders may stand outside the circle` } : { ok: true, outside, message: `${outside} of ${MAX_OUTSIDE} outside the circle` };
}

type Raw = [name: string, x: number, z: number, close?: boolean];
function build(rows: Raw[], side: 1 | -1): FielderSlot[] {
  return rows.map(([name, x, z, close]) => ({ name, x: x * side, z, close: !!close }));
}

/** A full XI for each preset: nine fielders, then the bowler and the keeper. */
export function presetField(preset: FieldPreset, rope: number, side: 1 | -1): FielderSlot[] {
  const d = rope - 7;
  const bowler: Raw = ["Bowler", 0, -12];
  const keeper: Raw = ["Keeper", 0.25, 17, true];
  switch (preset) {
    case "STANDARD":
      return fieldPositions(rope, side);
    case "ATTACKING":
      return build(
        [["Slip", 3, 15, true], ["Gully", 7.5, 13, true], ["Point", 15, 7], ["Cover", 17, -9], ["Mid-off", 9, -23], ["Mid-on", -9, -23], ["Short leg", -3, 7, true], ["Midwicket", -20, -5], ["Fine leg", -d * 0.5, d * 0.8], bowler, keeper],
        side,
      );
    case "DEFENSIVE":
      return build(
        [["Point", 21, 8], ["Cover", 23, -10], ["Mid-off", 11, -26], ["Square leg", -24, 4], ["Deep cover", d * 0.8, -d * 0.52], ["Long-off", d * 0.3, -d * 0.93], ["Long-on", -d * 0.3, -d * 0.93], ["Deep midwicket", -d * 0.82, -d * 0.4], ["Fine leg", -d * 0.52, d * 0.8], bowler, keeper],
        side,
      );
    case "DEATH":
      return build(
        [["Third man", d * 0.5, d * 0.85], ["Point", 18, 8], ["Cover", 22, -10], ["Mid-off", 10, -25], ["Square leg", -22, 4], ["Deep cover", d * 0.8, -d * 0.52], ["Long-on", -d * 0.3, -d * 0.93], ["Deep midwicket", -d * 0.82, -d * 0.4], ["Fine leg", -d * 0.52, d * 0.8], bowler, keeper],
        side,
      );
  }
}

/** The field a captain would set by default for the stage of the innings. */
export function suggestPreset(phase: "PP" | "MID" | "DEATH"): FieldPreset {
  return phase === "PP" ? "ATTACKING" : phase === "DEATH" ? "DEATH" : "STANDARD";
}

/**
 * Drag one fielder to (x, z). Keeps him on the field and off the pitch, and never lets more than
 * MAX_OUTSIDE stand outside the circle: a drag that would break that rule stops at the circle edge.
 * Returns a new array; the bowler and keeper cannot be moved.
 */
export function moveFielder(slots: readonly FielderSlot[], index: number, x: number, z: number, rope: number): FielderSlot[] {
  if (index < 0 || index >= MOVABLE || index >= slots.length) return slots.slice();
  let nx = x;
  let nz = z;
  const r = Math.hypot(nx, nz);
  const maxR = rope - 2;
  if (r > maxR) {
    nx *= maxR / r;
    nz *= maxR / r;
  }
  const offPitch = () => {
    // keep off the pitch strip and its ends
    if (Math.abs(nx) < MIN_X && Math.abs(nz) < HALF_Z) nx = (nx < 0 ? -1 : 1) * MIN_X;
  };
  offPitch();
  let othersOut = 0;
  for (let i = 0; i < Math.min(MOVABLE, slots.length); i++) if (i !== index && !insideCircle(slots[i]!.x, slots[i]!.z)) othersOut++;
  if (othersOut >= MAX_OUTSIDE && !insideCircle(nx, nz)) {
    // the rule is full: pull the point back along the ray from the middle until it is inside the circle
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (insideCircle(nx * mid, nz * mid)) lo = mid;
      else hi = mid;
    }
    nx *= lo * 0.995;
    nz *= lo * 0.995;
    offPitch();
  }
  const next = slots.slice();
  next[index] = { ...slots[index]!, x: nx, z: nz };
  return next;
}

const BAT_X = 0;
const BAT_Z = STRIKER_CREASE_Z;
export interface ShotLine {
  /** metres between the line of the shot and the nearest fielder that could stop it */
  clearance: number;
  blocker: string | null;
  grade: "GAP" | "TIGHT" | "BLOCKED";
}
export const GAP_CLEAR = 7;
export const TIGHT_CLEAR = 3.5;
/** A lofted ball only meets fielders out near the boundary. */
const LOFT_REACH = 26;

/**
 * Is the line of a shot at angleDeg (0 = straight back past the bowler, + = off side) open?
 * Ground shots can be stopped by anyone on the line; lofted shots only by fielders out deep.
 */
export function shotLine(slots: readonly FielderSlot[], side: 1 | -1, angleDeg: number, lofted: boolean, rope: number): ShotLine {
  const a = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(a) * side;
  const dz = -Math.cos(a);
  let best = Infinity;
  let blocker: string | null = null;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]!;
    if (s.name === "Keeper") continue;
    const rx = s.x - BAT_X;
    const rz = s.z - BAT_Z;
    const along = rx * dx + rz * dz;
    if (along < 3 || along > rope + 6) continue;
    if (lofted && along < LOFT_REACH) continue;
    const perp = Math.abs(rx * dz - rz * dx);
    if (perp < best) {
      best = perp;
      blocker = s.name;
    }
  }
  const clearance = best === Infinity ? 99 : best;
  return { clearance, blocker: clearance >= GAP_CLEAR ? null : blocker, grade: clearance >= GAP_CLEAR ? "GAP" : clearance >= TIGHT_CLEAR ? "TIGHT" : "BLOCKED" };
}

/** The most open angle within a window around `preferred` (degrees). Ties go to the angle closest to `preferred`. */
export function bestAngle(slots: readonly FielderSlot[], side: 1 | -1, preferred: number, window: number, lofted: boolean, rope: number): number {
  let bestA = preferred;
  let bestC = -1;
  for (let a = preferred - window; a <= preferred + window + 1e-6; a += 5) {
    const c = clamp(shotLine(slots, side, a, lofted, rope).clearance, 0, 14) - Math.abs(a - preferred) * 0.02;
    if (c > bestC) {
      bestC = c;
      bestA = a;
    }
  }
  return bestA;
}
