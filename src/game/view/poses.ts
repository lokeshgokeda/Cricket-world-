import type { ShotId } from "../sim/shot";
import { makePose, type Pose } from "./puppet";

/**
 * Batter poses. Local axes: +x points at the bowler (front side), +z is the off side
 * the batter faces, y is up. handR is the bottom hand on the bat.
 */
export const STANCE = makePose({ hip: [0, 0.84, -0.06], lean: [0.38, 0.05, 0], footL: [0.21, 0, 0], footR: [-0.21, 0, 0], handR: [0.02, 0.7, 0.3], bat: [-0.24, -0.97, 0.02] });
export const BACKLIFT = makePose({ hip: [0, 0.86, -0.04], lean: [0.3, 0.02, -0.1], footL: [0.24, 0, 0], footR: [-0.21, 0, 0], handR: [-0.2, 1.02, 0.2], bat: [-0.6, 0.78, -0.2] });

/** Bat held high, waiting for the release. */
export const HELD = makePose({ hip: [0, 0.85, -0.06], lean: [0.28, 0.02, -0.18], footL: [0.26, 0, 0.04], footR: [-0.21, 0, 0], handR: [-0.28, 1.2, 0.12], bat: [-0.45, 0.88, -0.3] });
/** The bat raised as far as it goes: the end of a long hold, ready to be brought down hard. */
export const HELD_HIGH = makePose({ hip: [0, 0.84, -0.08], lean: [0.2, 0.0, -0.26], footL: [0.28, 0, 0.05], footR: [-0.22, 0, 0], handR: [-0.34, 1.42, 0.06], bat: [-0.3, 0.95, -0.34] });
/** Letting a wide ball go: bat lifted out of the way, weight on the back foot. */
export const LEAVE = makePose({ hip: [0, 0.84, -0.08], lean: [0.3, 0.1, -0.12], footL: [0.2, 0, 0], footR: [-0.24, 0, 0], handR: [-0.1, 1.28, 0.1], bat: [-0.1, 0.98, -0.1] });
export interface ShotPoses {
  contact: Pose;
  follow: Pose;
}
const drive = (z: number, twist: number): ShotPoses => ({
  contact: makePose({ hip: [0.3, 0.8, 0.02], lean: [0.3, 0.35, twist], footL: [0.78, 0, z * 0.4], footR: [-0.25, 0.05, 0], handR: [0.62, 0.62, 0.2 + z], bat: [0.12, -0.99, 0.05] }),
  follow: makePose({ hip: [0.36, 0.84, 0.02], lean: [0.12, 0.25, twist * 1.6], footL: [0.78, 0, z * 0.4], footR: [-0.22, 0.08, 0.02], handR: [0.58, 1.42, 0.12 + z * 0.6], bat: [-0.45, 0.88, -0.1] }),
});
export const SHOT_POSES: Record<ShotId, ShotPoses> = {
  STRAIGHT_DRIVE: drive(0, 0.15),
  COVER_DRIVE: drive(0.28, 0.05),
  LOFT: {
    contact: makePose({ hip: [0.26, 0.82, 0.02], lean: [0.2, 0.25, 0.2], footL: [0.7, 0, 0], footR: [-0.25, 0.05, 0], handR: [0.6, 0.72, 0.22], bat: [0.3, -0.95, 0.05] }),
    follow: makePose({ hip: [0.3, 0.88, 0.02], lean: [-0.08, 0.15, 0.5], footL: [0.7, 0, 0], footR: [-0.2, 0.1, 0.02], handR: [0.42, 1.66, 0.08], bat: [-0.62, 0.74, -0.25] }),
  },
  CUT: {
    contact: makePose({ hip: [-0.12, 0.84, 0.08], lean: [0.34, -0.1, -0.35], footL: [0.18, 0, 0], footR: [-0.42, 0, 0.16], handR: [0.02, 0.98, 0.72], bat: [0.22, -0.12, 0.96] }),
    follow: makePose({ hip: [-0.1, 0.86, 0.08], lean: [0.24, -0.05, 0.3], footL: [0.18, 0, 0], footR: [-0.42, 0, 0.16], handR: [0.5, 1.12, 0.42], bat: [0.92, 0.3, 0.22] }),
  },
  LATE_CUT: {
    contact: makePose({ hip: [-0.14, 0.8, 0.06], lean: [0.46, -0.15, -0.5], footL: [0.18, 0, 0], footR: [-0.42, 0, 0.12], handR: [-0.22, 0.72, 0.66], bat: [-0.3, -0.52, 0.8] }),
    follow: makePose({ hip: [-0.14, 0.82, 0.06], lean: [0.4, -0.12, -0.3], footL: [0.18, 0, 0], footR: [-0.42, 0, 0.12], handR: [-0.3, 0.8, 0.7], bat: [-0.7, -0.3, 0.64] }),
  },
  FLICK: {
    contact: makePose({ hip: [0.22, 0.82, 0], lean: [0.3, 0.25, 0.25], footL: [0.62, 0, -0.05], footR: [-0.25, 0.04, 0], handR: [0.5, 0.64, 0.12], bat: [0.1, -0.95, -0.28] }),
    follow: makePose({ hip: [0.26, 0.86, -0.02], lean: [0.12, 0.15, 0.9], footL: [0.62, 0, -0.05], footR: [-0.2, 0.08, 0], handR: [0.42, 1.24, -0.24], bat: [0.2, 0.6, -0.78] }),
  },
  PULL: {
    contact: makePose({ hip: [-0.1, 0.88, 0], lean: [0.12, -0.05, 0.5], footL: [0.2, 0, -0.1], footR: [-0.4, 0, 0.06], handR: [0.34, 1.16, 0.28], bat: [0.95, 0.02, 0.3] }),
    follow: makePose({ hip: [-0.08, 0.9, -0.02], lean: [0.05, 0, 1.5], footL: [0.2, 0, -0.14], footR: [-0.4, 0.06, 0.06], handR: [0.1, 1.34, -0.34], bat: [-0.35, 0.3, -0.88] }),
  },
  SWEEP: {
    contact: makePose({ hip: [0.22, 0.5, 0.02], lean: [0.5, 0.3, 0.3], footL: [0.7, 0, 0], footR: [-0.42, 0.02, 0], handR: [0.62, 0.36, 0.26], bat: [0.9, -0.12, 0.4] }),
    follow: makePose({ hip: [0.22, 0.52, 0], lean: [0.35, 0.2, 1.2], footL: [0.7, 0, 0], footR: [-0.42, 0.02, 0], handR: [0.34, 0.92, -0.36], bat: [-0.2, 0.5, -0.84] }),
  },
  DEFEND: {
    contact: makePose({ hip: [0.2, 0.8, 0.02], lean: [0.36, 0.3, 0.1], footL: [0.6, 0, 0.03], footR: [-0.24, 0.03, 0], handR: [0.5, 0.6, 0.22], bat: [0.26, -0.96, 0.04] }),
    follow: makePose({ hip: [0.2, 0.8, 0.02], lean: [0.36, 0.3, 0.1], footL: [0.6, 0, 0.03], footR: [-0.24, 0.03, 0], handR: [0.52, 0.62, 0.22], bat: [0.3, -0.95, 0.04] }),
  },
};

export const STAND = makePose({ handL: [0.26, 0.82, 0.04], handR: [-0.26, 0.82, 0.04] });
export const NON_STRIKER = makePose({ lean: [0.08, 0, 0], handL: [0.27, 0.84, 0.05], handR: [-0.3, 0.8, 0.12], bat: [0.05, -1, 0.1] });
export const KEEPER_CROUCH = makePose({ hip: [0, 0.48, -0.12], lean: [0.55, 0, 0], footL: [0.24, 0, 0], footR: [-0.24, 0, 0], handL: [0.1, 0.34, 0.34], handR: [-0.1, 0.34, 0.34] });
export const KEEPER_TAKE = makePose({ hip: [0, 0.74, -0.05], lean: [0.3, 0, 0], footL: [0.24, 0, 0], footR: [-0.24, 0, 0], handL: [0.08, 0.9, 0.36], handR: [-0.08, 0.9, 0.36] });

/** Bowler: u = 0..1 through the run-up, then the delivery stride and follow-through. Written into `out`. */
export function bowlerPose(out: Pose, runPhase: number, action: number, spin: boolean): Pose {
  const sw = Math.sin(runPhase);
  const cw = Math.cos(runPhase);
  const stride = spin ? 0.3 : 0.46;
  // running
  let hipY = 0.9 + Math.abs(cw) * 0.04;
  let lean = 0.22;
  let fLz = cw * stride, fLy = Math.max(0, sw) * 0.24;
  let fRz = -cw * stride, fRy = Math.max(0, -sw) * 0.24;
  let hLx = 0.28, hLy = 1.05 - cw * 0.12, hLz = 0.1 - cw * 0.3;
  let hRx = -0.28, hRy = 1.05 + cw * 0.12, hRz = 0.1 + cw * 0.3;
  let twist = 0;
  if (action > 0) {
    const a = Math.min(1, action);
    const k = Math.min(1, a / 0.25);
    // bowling arm circles over the top: behind and low, up, release at the top, down in front
    const ang = a < 0.8 ? -3.5 + (a / 0.8) * 3.5 : ((a - 0.8) / 0.2) * 2.3;
    const L = spin ? 0.5 : 0.56;
    const bx = -0.22, by = spin ? 1.3 : 1.4, bz = 0.02;
    const tx = bx, ty = by + Math.cos(ang) * L, tz = bz + Math.sin(ang) * L;
    hRx += (tx - hRx) * k; hRy += (ty - hRy) * k; hRz += (tz - hRz) * k;
    // front arm reaches up, then pulls down
    const fa = a < 0.45 ? a / 0.45 : 1 - (a - 0.45) / 0.55;
    hLx += (0.2 - hLx) * k; hLy += (0.95 + fa * 0.65 - hLy) * k; hLz += (0.25 - hLz) * k;
    // delivery stride: front foot lands, back foot drags through
    fLz += (0.5 - fLz) * k; fLy *= 1 - k;
    const through = Math.max(0, (a - 0.75) / 0.25);
    fRz += (-0.45 + through * 0.75 - fRz) * k; fRy += (through * 0.18 - fRy) * k;
    hipY += (0.9 - hipY) * k;
    lean += (0.05 + Math.max(0, a - 0.6) * 1.3 - lean) * k;
    twist = k * (a < 0.8 ? -0.5 + a : 0.6);
  }
  out[0] = 0; out[1] = hipY; out[2] = 0;
  out[3] = lean; out[4] = 0; out[5] = twist;
  out[6] = 0.11; out[7] = fLy; out[8] = fLz;
  out[9] = -0.11; out[10] = fRy; out[11] = fRz;
  out[12] = hLx; out[13] = hLy; out[14] = hLz;
  out[15] = hRx; out[16] = hRy; out[17] = hRz;
  out[18] = 0; out[19] = -1; out[20] = 0;
  return out;
}

export const FIELD_READY = makePose({ hip: [0, 0.75, 0], lean: [0.35, 0, 0], footL: [0.24, 0, 0], footR: [-0.24, 0, 0], handL: [0.2, 0.5, 0.35], handR: [-0.2, 0.5, 0.35] });
export const FIELD_CATCH = makePose({ hip: [0, 0.85, 0], lean: [0.1, 0, 0], handL: [0.07, 1.35, 0.38], handR: [-0.07, 1.35, 0.38] });
export const FIELD_DIVE = makePose({ hip: [0, 0.38, 0.15], lean: [1.3, 0, 0], footL: [0.12, 0.1, -0.5], footR: [-0.12, 0.08, -0.55], handL: [0.08, 0.24, 0.95], handR: [-0.08, 0.24, 0.95] });
export const FIELD_PICKUP = makePose({ hip: [0, 0.58, 0], lean: [0.95, 0, 0], handL: [0.2, 0.25, 0.4], handR: [-0.1, 0.1, 0.5] });
export const FIELD_THROW = makePose({ hip: [0, 0.92, 0], lean: [-0.1, 0, -0.7], footL: [0.14, 0, 0.45], footR: [-0.14, 0, -0.35], handL: [0.22, 1.3, 0.5], handR: [-0.2, 1.75, -0.25] });
export const CELEBRATE = makePose({ hip: [0, 0.98, 0], lean: [-0.1, 0, 0], handL: [0.42, 1.82, 0.1], handR: [-0.42, 1.82, 0.1] });
/** Batter after a six or a hundred: bat held high in one hand. */
export const BAT_RAISE = makePose({ hip: [0, 0.96, 0], lean: [-0.08, 0, 0], handL: [0.3, 0.9, 0.12], handR: [-0.3, 1.78, 0.1], bat: [-0.1, 0.99, 0.08] });
/** One arm in the air: a fist pump. */
export const CHEER_ONE = makePose({ hip: [0, 0.95, 0], lean: [-0.06, 0, 0], handL: [0.3, 0.86, 0.1], handR: [-0.36, 1.8, 0.1] });
/** Hands together in front of the chest. */
export const APPLAUD = makePose({ hip: [0, 0.92, 0], lean: [0.05, 0, 0], handL: [0.1, 1.08, 0.3], handR: [-0.1, 1.08, 0.3] });
/**
 * A celebration that keeps moving: bobbing on the spot with the arms pumping. variant 0 = both arms up,
 * 1 = one arm, 2 = bat raised (bat only when the figure holds one).
 */
export function celebratePose(out: Pose, time: number, variant: 0 | 1 | 2, phase = 0): Pose {
  const base = variant === 0 ? CELEBRATE : variant === 1 ? CHEER_ONE : BAT_RAISE;
  const k = Math.sin(time * 9 + phase);
  out.set(base);
  out[1] = base[1]! + Math.abs(k) * 0.06;
  out[13] = base[13]! + k * 0.06;
  out[16] = base[16]! + Math.cos(time * 9 + phase) * 0.06;
  return out;
}
/** Wicketkeeper flying to a snicked ball. sign: +1 = to the keeper's own right (local +x), -1 = left. Written into `out`. */
export function keeperDivePose(out: Pose, sign: 1 | -1, u: number): Pose {
  out.set(KEEPER_TAKE);
  const k = u <= 0 ? 0 : u >= 1 ? 1 : u;
  out[0] = sign * 0.55 * k;
  out[1] = 0.84 - 0.42 * k;
  out[3] = 0.3 + 0.6 * k;
  out[4] = sign * 0.9 * k;
  out[12] = sign * 1.05 * k + 0.08;
  out[13] = 0.55 - 0.2 * k;
  out[14] = 0.36;
  out[15] = sign * 1.05 * k - 0.08;
  out[16] = 0.55 - 0.2 * k;
  out[17] = 0.36;
  out[6] = sign * 0.3 * k + 0.24;
  out[9] = sign * 0.3 * k - 0.24;
  return out;
}
export const SIGNAL_FOUR = makePose({ handL: [0.3, 1.25, 0.1], handR: [-0.65, 1.3, 0.1] });
export const SIGNAL_OUT = makePose({ handR: [-0.18, 1.95, 0] });
export const SLIDE_BAT = makePose({ hip: [0, 0.42, -0.1], lean: [0.75, 0, 0], footL: [0.12, 0, 0.55], footR: [-0.12, 0, -0.4], handR: [-0.12, 0.15, 0.65], bat: [0, -0.15, 0.98] });
export function sprintPose(out: Pose, phase: number, withBat = false) {
  bowlerPose(out, phase, 0, false);
  out[3] = 0.28;
  if (withBat) { out[15] = -0.24; out[16] = 0.7; out[17] = 0.1; out[18] = 0; out[19] = -0.85; out[20] = -0.4; }
  return out;
}
