import * as THREE from "three";
import { STRIKER_STUMPS_Z } from "../sim/dimensions";

export type CamMode = "batting" | "runup" | "stump" | "side" | "pitchmap" | "spider" | "chase" | "follow" | "flyin" | "replay";
export interface CamCtx {
  ball: THREE.Vector3;
  bowler: THREE.Vector3;
  side: 1 | -1;
  portrait: boolean;
  aspect: number;
  rope: number;
  /** batting camera leans a little towards a ball in play */
  track: boolean;
  /** horizontal direction of the hit, unit length */
  hitDir: THREE.Vector3;
  /** 0..1 through the stadium fly-in */
  fly: number;
}

const S = STRIKER_STUMPS_Z;
const ease = (u: number) => u * u * (3 - 2 * u);

/**
 * Broadcast cameras: batting, bowler run-up, stump, side-on (Hawk-Eye), pitch map, spider cam,
 * chase, ball-follow and the stadium fly-in. `cut` jumps, `go` glides.
 */
export class CameraRig {
  mode: CamMode = "batting";
  shake = 0;
  private pos = new THREE.Vector3(0, 3, S + 8);
  private look = new THREE.Vector3(0, 0.7, 1.5);
  private fov = 40;
  private dPos = new THREE.Vector3();
  private dLook = new THREE.Vector3();
  private dFov = 40;
  private snap = true;
  private followBack = false;
  private fixed: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  cut(mode: CamMode) {
    this.mode = mode;
    this.snap = true;
  }
  go(mode: CamMode) {
    this.mode = mode;
  }
  /** Ball-follow from behind the batter, or from the far end for a hit behind square. */
  followFrom(back: boolean) {
    this.followBack = back;
    this.cut("follow");
  }
  private batting(c: CamCtx, pos: THREE.Vector3, look: THREE.Vector3): number {
    pos.set(0.55 * c.side, c.portrait ? 3.3 : 2.5, S + (c.portrait ? 8.2 : 8.6));
    look.set(0, c.portrait ? 0.7 : 0.1, c.portrait ? 1.5 : 0);
    return c.portrait ? 40 : 26;
  }
  private desired(c: CamCtx): { posRate: number; lookRate: number } {
    const p = this.dPos;
    const l = this.dLook;
    switch (this.mode) {
      case "batting":
        this.dFov = this.batting(c, p, l);
        if (c.track && c.ball.z < p.z - 3) l.set(Math.max(-14, Math.min(14, c.ball.x * 0.45)), Math.max(0.7, Math.min(9, c.ball.y * 0.55)), Math.max(-30, c.ball.z * 0.6));
        return { posRate: 5, lookRate: c.track ? 5 : 3.5 };
      case "runup":
        p.set(c.bowler.x + 1.9, 2.5, c.bowler.z - 6.5);
        l.set(0, 1.0, 7);
        this.dFov = c.portrait ? 48 : 32;
        return { posRate: 30, lookRate: 30 };
      case "stump":
        p.set(-1.5 * c.side, 0.5, S + 2.4);
        l.set(0, 0.55, S - 0.8);
        this.dFov = c.portrait ? 52 : 34;
        return { posRate: 6, lookRate: 6 };
      case "side":
        if (c.portrait) {
          // a phone held upright is too narrow for a true side-on view of 20 m, so stand off to the side behind the stumps
          p.set(5.2 * c.side, 5.2, S + 9.5);
          l.set(0, -1.2, 0.5);
          this.dFov = 40;
        } else {
          p.set(26 * c.side, 2.4, 0.5);
          l.set(0, 0.8, 0.8);
          this.dFov = 30;
        }
        return { posRate: 3.2, lookRate: 4 };
      case "pitchmap":
        p.set(0, c.portrait ? 23 : 13, S + (c.portrait ? 5 : 12));
        l.set(0, 0, c.portrait ? 6.5 : 3);
        this.dFov = c.portrait ? 34 : 24;
        return { posRate: 3.2, lookRate: 4 };
      case "spider": {
        const v = (55 * Math.PI) / 360;
        const h = Math.atan(Math.tan(v) * c.aspect);
        const dist = ((c.rope + 6) / Math.tan(Math.min(v, h))) * 1.02;
        p.set(0, dist * 0.95, dist * 0.3 + (c.portrait ? c.rope * 0.3 : 0));
        l.set(0, 0, c.portrait ? c.rope * 0.3 : 0);
        this.dFov = 55;
        return { posRate: 2.6, lookRate: 4 };
      }
      case "chase":
        p.copy(c.ball).addScaledVector(c.hitDir, -8).setY(2.4);
        l.copy(c.ball).addScaledVector(c.hitDir, 5).setY(0.4);
        this.dFov = c.portrait ? 52 : 36;
        return { posRate: 7, lookRate: 9 };
      case "follow": {
        if (this.followBack) p.set(0, 8, -16);
        else p.set(1.2 * c.side, 6.5, S + 13);
        l.copy(c.ball);
        const d = p.distanceTo(c.ball);
        this.dFov = Math.max(c.portrait ? 20 : 13, (c.portrait ? 44 : 30) - d * 0.22);
        return { posRate: 30, lookRate: 9 };
      }
      case "replay": {
        // broadcast replay: side-on, low and wide, tracking the ball
        p.set(24 * c.side, 3.4, S - 2 + Math.max(-14, Math.min(14, c.ball.z * 0.25)));
        l.copy(c.ball).multiplyScalar(0.85).setY(Math.max(0.6, c.ball.y * 0.7));
        this.dFov = c.portrait ? 38 : 24;
        return { posRate: 3, lookRate: 6 };
      }
      case "flyin": {
        const u = ease(Math.min(1, c.fly));
        const fov = this.batting(c, p, l);
        const a = (1 - u) * 2.5;
        const r = S + 8.2 + (1 - u) * (c.rope + 75);
        p.set(Math.sin(a) * r + p.x * u, 3.3 + (1 - u ** 1.4) * 78, Math.cos(a) * r);
        l.multiplyScalar(u);
        l.y += 6 * (1 - u);
        this.dFov = 52 + (fov - 52) * u;
        return { posRate: 30, lookRate: 30 };
      }
    }
  }
  /** Test hook: hold the camera at one place. */
  fix(x: number, y: number, z: number, lx: number, ly: number, lz: number) {
    this.fixed = { pos: new THREE.Vector3(x, y, z), look: new THREE.Vector3(lx, ly, lz) };
    this.snap = true;
  }
  update(dt: number, c: CamCtx) {
    const r = this.desired(c);
    if (this.fixed) {
      this.dPos.copy(this.fixed.pos);
      this.dLook.copy(this.fixed.look);
    }
    if (this.snap) {
      this.pos.copy(this.dPos);
      this.look.copy(this.dLook);
      this.fov = this.dFov;
      this.snap = false;
    } else {
      this.pos.lerp(this.dPos, 1 - Math.exp(-r.posRate * dt));
      this.look.lerp(this.dLook, 1 - Math.exp(-r.lookRate * dt));
      this.fov += (this.dFov - this.fov) * (1 - Math.exp(-5 * dt));
    }
    const cam = this.camera;
    cam.position.copy(this.pos);
    if (this.shake > 0.001) {
      cam.position.x += (Math.random() - 0.5) * this.shake;
      cam.position.y += (Math.random() - 0.5) * this.shake;
      this.shake *= Math.exp(-9 * dt);
    }
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(this.look);
  }
}
