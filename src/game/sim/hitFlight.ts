import type { Path, Vec3 } from "./ballFlight";
import { BALL_RADIUS, G } from "./dimensions";

export interface HitInput {
  start: Vec3;
  speed: number;
  elevDeg: number;
  /** 0 = straight back past the bowler, positive = off side */
  angleDeg: number;
  side: 1 | -1;
  /** boundary radius from the middle of the pitch, m */
  rope: number;
  dew: number;
  /** pitch carry factor from the pitch profile (-0.12 .. 0.14) */
  carry: number;
}
export interface HitPath extends Path {
  boundary: 0 | 4 | 6;
  /** time the ball crossed the rope, or -1 */
  tRope: number;
  tFirstBounce: number;
  /** where it first landed */
  landing: Vec3;
  /** metres through the air from the bat to the first landing */
  carryM: number;
  apex: number;
  stop: Vec3;
  totalM: number;
}

const STEP = 1 / 120;
const KEEP = 2;
const MAX_SAMPLES = 900;
const DRAG = 0.0065;
export const OUTFIELD_ROLL_DECEL = 4.2;
export const OUTFIELD_BOUNCE = 0.42;
/** share of sideways speed lost per m/s of downward impact, capped */
export const OUTFIELD_GRIP_PER_MS = 0.045;
export const OUTFIELD_GRIP_MAX = 0.32;

/** The ball after the bat: flight with drag, bounces, a slowing roll, the rope, and the stands for a six. */
export function simulateHit(h: HitInput, buffer?: Float32Array): HitPath {
  const pos = buffer && buffer.length >= MAX_SAMPLES * 3 ? buffer : new Float32Array(MAX_SAMPLES * 3);
  const el = (h.elevDeg * Math.PI) / 180;
  const an = (h.angleDeg * Math.PI) / 180;
  const v0 = h.speed * (1 + h.carry * 0.25);
  let vx = v0 * Math.cos(el) * Math.sin(an) * h.side;
  let vz = -v0 * Math.cos(el) * Math.cos(an);
  let vy = v0 * Math.sin(el);
  let x = h.start.x;
  let y = Math.max(BALL_RADIUS, h.start.y);
  let z = h.start.z;
  let t = 0;
  let n = 0;
  let step = 0;
  let bounces = 0;
  let rolling = false;
  let boundary: 0 | 4 | 6 = 0;
  let tRope = -1;
  let tFirstBounce = -1;
  let apex = y;
  const landing: Vec3 = { x, y: 0, z };
  let afterRope = 0;
  const rollDecel = OUTFIELD_ROLL_DECEL * (1 - 0.25 * h.dew);
  while (n < MAX_SAMPLES) {
    if (step % KEEP === 0) {
      pos[n * 3] = x;
      pos[n * 3 + 1] = y;
      pos[n * 3 + 2] = z;
      n++;
    }
    step++;
    const sp = Math.hypot(vx, vy, vz);
    if (rolling) {
      const hs = Math.hypot(vx, vz);
      if (hs < 0.25) break;
      const dec = (boundary === 4 ? 30 : rollDecel) * STEP;
      const f = Math.max(0, hs - dec) / hs;
      vx *= f;
      vz *= f;
    } else {
      const dr = DRAG * sp * STEP;
      vx -= vx * dr;
      vy -= vy * dr + G * STEP;
      vz -= vz * dr;
    }
    x += vx * STEP;
    y += vy * STEP;
    z += vz * STEP;
    t += STEP;
    if (y > apex) apex = y;
    const r = Math.hypot(x, z);
    // stands rise behind the rope: a six lands in them
    const floor = boundary === 6 ? Math.max(0, (r - h.rope - 5) * 0.5) + BALL_RADIUS : BALL_RADIUS;
    if (!rolling && y <= floor && vy < 0) {
      y = floor;
      if (bounces === 0) {
        tFirstBounce = t;
        landing.x = x;
        landing.z = z;
        landing.y = floor;
      }
      bounces++;
      if (boundary === 6) break;
      // a skimming ball keeps its pace, a ball dropping steeply bites and slows
      const grip = 1 - Math.min(OUTFIELD_GRIP_MAX, OUTFIELD_GRIP_PER_MS * -vy) * (1 - 0.3 * h.dew);
      vy = -vy * OUTFIELD_BOUNCE;
      vx *= grip;
      vz *= grip;
      if (vy < 0.7) {
        vy = 0;
        rolling = true;
      }
    }
    if (rolling) y = BALL_RADIUS;
    if (boundary === 0 && r >= h.rope) {
      boundary = bounces === 0 ? 6 : 4;
      tRope = t;
    }
    if (boundary === 4) {
      afterRope += STEP;
      rolling = true;
      y = BALL_RADIUS;
      if (afterRope > 0.5) break;
    }
    if (t > 14) break;
  }
  const dt = STEP * KEEP;
  if (tFirstBounce < 0) {
    landing.x = x;
    landing.z = z;
  }
  return {
    dt, n, pos, tEnd: (n - 1) * dt, boundary, tRope, tFirstBounce, landing,
    carryM: Math.hypot(landing.x - h.start.x, landing.z - h.start.z),
    apex, stop: { x, y, z }, totalM: Math.hypot(x - h.start.x, z - h.start.z),
  };
}

/** Stage 1 only: runs for a ball that stays inside the rope, until fielders exist (stage 4). */
export function provisionalRuns(p: HitPath): number {
  if (p.boundary) return p.boundary;
  const d = p.totalM;
  return d < 15 ? 0 : d < 35 ? 1 : d < 52 ? 2 : 3;
}
