import { clamp } from "./rng";

/**
 * V73.1 catch odds: from how far the fielder is from the ball, how hard it was hit and the
 * fielder's skill, plus a small home adjustment. Always between 35% and 99%.
 */
export function catchProbability(distanceM: number, ballSpeed: number, skill: number, homeAdj = 0): number {
  const p = 0.99 - 0.035 * distanceM - 0.01 * Math.max(0, ballSpeed - 20) + (skill - 0.85) * 0.3 + homeAdj;
  return clamp(p, 0.35, 0.99);
}
/** V73.1 fielder skill: stable per fielder slot, close catchers slightly better. */
export function fielderSkill(index: number, closeCatcher: boolean): number {
  const s = 0.72 + ((index * 53 + 7) % 11) * 0.025 + (closeCatcher ? 0.05 : 0);
  return Math.min(0.99, s);
}

import type { HitPath } from "./hitFlight";
import type { Rnd } from "./rng";
import { STRIKER_STUMPS_Z } from "./dimensions";

export interface FielderSlot { name: string; x: number; z: number; close: boolean }
/** Nine outfielders plus bowler and keeper = a full fielding XI. Coordinates mirror for left-handers. */
export function fieldPositions(rope: number, side: 1 | -1): FielderSlot[] {
  const deep = rope - 7;
  return [
    { name: "Slip", x: 3, z: 15, close: true },
    { name: "Point", x: 21, z: 9, close: false },
    { name: "Cover", x: 23, z: -10, close: false },
    { name: "Mid-off", x: 10, z: -27, close: false },
    { name: "Mid-on", x: -11, z: -25, close: false },
    { name: "Midwicket", x: -24, z: -3, close: false },
    { name: "Fine leg", x: -deep * 0.52, z: deep * 0.8, close: false },
    { name: "Deep cover", x: deep * 0.8, z: -deep * 0.52, close: false },
    { name: "Long-on", x: -deep * 0.25, z: -deep * 0.94, close: false },
    { name: "Bowler", x: 0, z: -12, close: false },
    { name: "Keeper", x: 0.25, z: 17, close: true },
  ].map((p) => ({ ...p, x: p.x * side }));
}
export const FIELDER_SPEED = 7;
export const FIELDER_REACTION = 0.3;
export const THROW_SPEED = 25;
export interface FieldingPlan {
  slot: number; x: number; y: number; z: number; at: number;
  caught: boolean; dropped: boolean; dive: boolean;
  collectAt: number; collectX: number; collectZ: number;
  returnAt: number; throwDistance: number; ballSpeed: number; skill: number;
  boundary: 0 | 4 | 6;
}
const speedAt = (p: HitPath, i: number) => {
  const j = Math.max(0, i - 1) * 3, k = i * 3;
  return Math.hypot(p.pos[k]! - p.pos[j]!, p.pos[k + 1]! - p.pos[j + 1]!, p.pos[k + 2]! - p.pos[j + 2]!) / p.dt;
};
/** Select the first reachable point on the actual flight, not a random wicket on contact. */
export function planFielding(p: HitPath, slots: readonly FielderSlot[], canCatch: boolean, rnd: Rnd, homeAdj = 0): FieldingPlan {
  let slot = -1, at = Infinity, x = p.stop.x, y = p.stop.y, z = p.stop.z, speed = 0, distance = 0;
  for (let i = 1; i < p.n; i++) {
    const t = i * p.dt;
    if (p.tRope >= 0 && t >= p.tRope) break;
    const px = p.pos[i * 3]!, py = p.pos[i * 3 + 1]!, pz = p.pos[i * 3 + 2]!;
    const airborne = p.tFirstBounce < 0 || t < p.tFirstBounce;
    if (py > 2.25 || (airborne && !canCatch)) continue;
    for (let f = 0; f < slots.length; f++) {
      const s = slots[f]!;
      const d = Math.hypot(px - s.x, pz - s.z);
      if (d <= Math.max(0, t - FIELDER_REACTION) * FIELDER_SPEED + 1.1) {
        slot = f; at = t; x = px; y = py; z = pz; speed = speedAt(p, i); distance = d;
        break;
      }
    }
    if (slot >= 0) break;
  }
  if (slot < 0 && !p.boundary) {
    for (let f = 0; f < slots.length; f++) {
      const s = slots[f]!;
      const d = Math.hypot(x - s.x, z - s.z);
      const arrival = Math.max(p.tEnd, FIELDER_REACTION + d / FIELDER_SPEED);
      if (arrival < at) { slot = f; at = arrival; distance = d; }
    }
  }
  const skill = fielderSkill(Math.max(0, slot), slots[slot]?.close ?? false);
  const air = slot >= 0 && (p.tFirstBounce < 0 || at < p.tFirstBounce);
  const caught = air && canCatch && rnd() < catchProbability(distance, speed, skill, homeAdj);
  const dropped = air && !caught;
  let collectAt = at, collectX = x, collectZ = z;
  // A dropped chance stays live; chase the natural rolling continuation instead of awarding a catch.
  if (dropped) {
    collectX = p.stop.x; collectZ = p.stop.z;
    collectAt = Math.max(p.tEnd, at + 0.8 + Math.hypot(collectX - x, collectZ - z) / FIELDER_SPEED);
  }
  const throwDistance = Math.hypot(collectX, collectZ - STRIKER_STUMPS_Z);
  const returnAt = caught ? at : collectAt + 0.45 + throwDistance / THROW_SPEED;
  const boundary = slot < 0 || (dropped && p.tRope >= 0 && p.tRope <= collectAt) ? p.boundary : 0;
  return { slot, x, y, z, at, caught, dropped, dive: distance > Math.max(0, at - FIELDER_REACTION) * FIELDER_SPEED, collectAt, collectX, collectZ, returnAt, throwDistance, ballSpeed: speed, skill, boundary };
}
