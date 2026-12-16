import type { PitchK } from "./data";
import { BALL_RADIUS, CONTACT_Z, G, STRIKER_STUMPS_Z, STUMP_HEIGHT, WICKET_WIDTH } from "./dimensions";
import type { DeliverySpec } from "./delivery";
import { clamp, type Rnd } from "./rng";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
/** A flight sampled at a fixed step so the view can replay it and reuse the buffers. */
export interface Path {
  dt: number;
  n: number;
  /** xyz triples */
  pos: Float32Array;
  tEnd: number;
}
export interface DeliveryPath extends Path {
  release: Vec3;
  tBounce: number;
  bounce: Vec3;
  /** time the ball reaches the normal contact line */
  tContact: number;
  contact: Vec3;
  speedAtContact: number;
  /** sideways and vertical speed at contact */
  vxAtContact: number;
  vyAtContact: number;
  tStumps: number;
  atStumps: Vec3;
  hitsStumps: boolean;
}
export interface FlightEnv {
  k: PitchK;
  /** 0 fresh .. 1 badly worn */
  wear: number;
  /** 0 dry .. 1 heavy dew: the ball skids on and grips less */
  dew: number;
  rnd: Rnd;
}

const STEP = 1 / 240;
const KEEP = 2; // store every second step: 120 samples a second
const MAX_SAMPLES = 720;
const E_PITCH = 0.5;
const KICK = 0.01;

export function samplePath(p: Path, t: number, out: Vec3): Vec3 {
  const f = clamp(t / p.dt, 0, p.n - 1);
  const i = Math.min(p.n - 2, Math.floor(f));
  const a = f - i;
  const o = i * 3;
  const q = p.pos;
  out.x = q[o]! + (q[o + 3]! - q[o]!) * a;
  out.y = q[o + 1]! + (q[o + 4]! - q[o + 1]!) * a;
  out.z = q[o + 2]! + (q[o + 5]! - q[o + 2]!) * a;
  return out;
}

/**
 * Light custom ball maths: swing in the air, drift and dip for spin, then a bounce whose
 * height, pace and sideways break come from the pitch type, its wear, the landing spot and dew.
 */
export function simulateDelivery(spec: DeliverySpec, env: FlightEnv, buffer?: Float32Array): DeliveryPath {
  const { k, wear, dew, rnd } = env;
  const x0 = spec.releaseX;
  const y0 = spec.releaseY;
  const z0 = spec.releaseZ;
  const zB = STRIKER_STUMPS_Z - spec.lengthM;
  const D = zB - z0;
  const gEff = G + spec.dip;
  const ax = spec.swingAcc;
  // the line is where the ball would pass the stumps, so it pitches a little short of that line
  const xB = x0 + (spec.lineX - x0) * (D / (D + spec.lengthM));
  // solve the launch so the ball pitches on the chosen spot at the chosen speed
  let T = D / spec.speed;
  let vx = 0;
  let vy = 0;
  let vz = spec.speed;
  for (let i = 0; i < 4; i++) {
    vy = (BALL_RADIUS - y0 + 0.5 * gEff * T * T) / T;
    vx = (xB - x0 - 0.5 * ax * T * T) / T;
    vz = Math.sqrt(Math.max(1, spec.speed * spec.speed - vy * vy - vx * vx));
    T = D / vz;
  }
  const pos = buffer && buffer.length >= MAX_SAMPLES * 3 ? buffer : new Float32Array(MAX_SAMPLES * 3);
  let x = x0;
  let y = y0;
  let z = z0;
  let t = 0;
  let n = 0;
  let bounces = 0;
  let tBounce = -1;
  const bounce: Vec3 = { x: xB, y: 0, z: zB };
  let tContact = -1;
  const contact: Vec3 = { x: 0, y: 0, z: CONTACT_Z };
  let speedAtContact = spec.speed;
  let vxC = 0;
  let vyC = 0;
  let tStumps = -1;
  const atStumps: Vec3 = { x: 0, y: 0, z: STRIKER_STUMPS_Z };
  const zEnd = STRIKER_STUMPS_Z + (spec.isSpin ? 1.6 : 9);
  let step = 0;
  while (n < MAX_SAMPLES) {
    if (step % KEEP === 0) {
      pos[n * 3] = x;
      pos[n * 3 + 1] = y;
      pos[n * 3 + 2] = z;
      n++;
    }
    step++;
    if (z >= zEnd || t > 5) break;
    const px = x;
    const py = y;
    const pz = z;
    if (bounces === 0) {
      vx += ax * STEP;
      vy -= gEff * STEP;
    } else {
      vy -= G * STEP;
    }
    x += vx * STEP;
    y += vy * STEP;
    z += vz * STEP;
    t += STEP;
    if (y <= BALL_RADIUS && vy < 0) {
      y = BALL_RADIUS;
      if (bounces === 0) {
        tBounce = t;
        bounce.x = x;
        bounce.z = z;
        // uneven bounce grows with cracks and wear
        const uneven = 1 + (rnd() - 0.6) * k.crack * wear * 0.9;
        vy = (E_PITCH * -vy + KICK * vz) * k.bounce * clamp(uneven, 0.45, 1.25);
        const grip = spec.isSpin ? 0.8 : 0.875;
        vz *= clamp((grip + 0.07 * dew) * k.pace, 0.6, 0.97);
        vx = vx * 0.8 + spec.breakVel * (1 - 0.4 * dew);
      } else {
        vy = -vy * 0.45;
        vz *= 0.86;
        vx *= 0.8;
      }
      bounces++;
    }
    if (tContact < 0 && z >= CONTACT_Z) {
      const a = (CONTACT_Z - pz) / (z - pz);
      tContact = t - STEP + a * STEP;
      contact.x = px + (x - px) * a;
      contact.y = py + (y - py) * a;
      speedAtContact = Math.hypot(vx, vy, vz);
      vxC = vx;
      vyC = vy;
    }
    if (tStumps < 0 && z >= STRIKER_STUMPS_Z) {
      const a = (STRIKER_STUMPS_Z - pz) / (z - pz);
      tStumps = t - STEP + a * STEP;
      atStumps.x = px + (x - px) * a;
      atStumps.y = py + (y - py) * a;
    }
  }
  const dt = STEP * KEEP;
  const hitsStumps = tStumps >= 0 && Math.abs(atStumps.x) <= WICKET_WIDTH / 2 + BALL_RADIUS && atStumps.y <= STUMP_HEIGHT + BALL_RADIUS;
  return {
    dt, n, pos, tEnd: (n - 1) * dt,
    release: { x: x0, y: y0, z: z0 },
    tBounce, bounce, tContact: tContact < 0 ? (n - 1) * dt : tContact, contact, speedAtContact,
    vxAtContact: vxC, vyAtContact: vyC, tStumps, atStumps, hitsStumps,
  };
}
