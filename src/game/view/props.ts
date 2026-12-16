import * as THREE from "three";
import { BAIL_LENGTH, BALL_RADIUS, BOWLER_STUMPS_Z, G, STRIKER_STUMPS_Z, STUMP_HEIGHT, STUMP_RADIUS, WICKET_WIDTH } from "../sim/dimensions";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _e = new THREE.Euler();

interface Body {
  pos: THREE.Vector3;
  rot: THREE.Euler;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  rest: number;
  live: boolean;
}

/** Both wickets at real size: three stumps and two bails each. Bails fly and stumps cartwheel with light custom maths. */
export class Wickets {
  readonly stumps: THREE.InstancedMesh;
  readonly bails: THREE.InstancedMesh;
  private bodies: Body[] = [];
  private broken = false;
  flash = 0;
  private stumpMat: THREE.MeshLambertMaterial;

  constructor(segments: number) {
    this.stumpMat = new THREE.MeshLambertMaterial({ color: 0xf1e2b6, emissive: 0x000000 });
    this.stumps = new THREE.InstancedMesh(new THREE.CylinderGeometry(STUMP_RADIUS, STUMP_RADIUS, STUMP_HEIGHT, segments), this.stumpMat, 6);
    this.bails = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.011, 0.011, BAIL_LENGTH, 5).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xf7ecc8 }), 4);
    this.stumps.frustumCulled = false;
    this.bails.frustumCulled = false;
    const gap = WICKET_WIDTH / 2 - STUMP_RADIUS;
    for (const z of [STRIKER_STUMPS_Z, BOWLER_STUMPS_Z]) {
      for (const x of [-gap, 0, gap]) this.bodies.push(this.body(x, STUMP_HEIGHT / 2, z, STUMP_HEIGHT / 2));
    }
    for (const z of [STRIKER_STUMPS_Z, BOWLER_STUMPS_Z]) {
      for (const x of [-gap / 2, gap / 2]) this.bodies.push(this.body(x, STUMP_HEIGHT + 0.008, z, 0.012));
    }
    this.reset();
  }
  private body(x: number, y: number, z: number, rest: number): Body {
    return { pos: new THREE.Vector3(x, y, z), rot: new THREE.Euler(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), rest, live: false };
  }
  reset() {
    const gap = WICKET_WIDTH / 2 - STUMP_RADIUS;
    let i = 0;
    for (const z of [STRIKER_STUMPS_Z, BOWLER_STUMPS_Z]) for (const x of [-gap, 0, gap]) this.place(this.bodies[i++]!, x, STUMP_HEIGHT / 2, z);
    for (const z of [STRIKER_STUMPS_Z, BOWLER_STUMPS_Z]) for (const x of [-gap / 2, gap / 2]) this.place(this.bodies[i++]!, x, STUMP_HEIGHT + 0.008, z);
    this.broken = false;
    this.flash = 0;
    this.stumpMat.emissive.setHex(0);
    this.write();
  }
  private place(b: Body, x: number, y: number, z: number) {
    b.pos.set(x, y, z);
    b.rot.set(0, 0, 0);
    b.vel.set(0, 0, 0);
    b.spin.set(0, 0, 0);
    b.live = false;
  }
  /** The ball hit the striker's wicket at x, travelling with the given velocity. */
  breakStriker(x: number, vx: number, vz: number) {
    if (this.broken) return;
    this.broken = true;
    this.flash = 0.5;
    for (let i = 0; i < 3; i++) {
      const b = this.bodies[i]!;
      const near = 1 - Math.min(1, Math.abs(b.pos.x - x) / 0.16);
      const k = 0.25 + 0.75 * near;
      b.live = true;
      b.vel.set(vx * 0.08 + (b.pos.x - x) * 6, 2.2 + 2.6 * k, Math.abs(vz) * 0.11 * k + 0.6);
      b.spin.set(7 + 9 * k, (b.pos.x - x) * 12, (b.pos.x - x) * 20);
    }
    for (let i = 6; i < 8; i++) {
      const b = this.bodies[i]!;
      b.live = true;
      b.vel.set((b.pos.x - x) * 14 + vx * 0.05, 3.4 + Math.random() * 1.6, Math.abs(vz) * 0.07 + 0.8);
      b.spin.set(14, 9, 22);
    }
  }
  update(dt: number) {
    if (!this.broken) return;
    if (this.flash > 0) {
      this.flash -= dt;
      // stump lights flash when the bails come off
      this.stumpMat.emissive.setHex(this.flash > 0 && Math.floor(this.flash * 16) % 2 === 0 ? 0xff2a1a : 0x000000);
    }
    let any = false;
    for (const b of this.bodies) {
      if (!b.live) continue;
      any = true;
      b.vel.y -= G * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.rot.x += b.spin.x * dt;
      b.rot.y += b.spin.y * dt;
      b.rot.z += b.spin.z * dt;
      if (b.pos.y < b.rest * 0.12 + 0.02 && b.vel.y < 0) {
        b.pos.y = b.rest * 0.12 + 0.02;
        if (Math.abs(b.vel.y) > 1.2) {
          b.vel.y *= -0.3;
          b.vel.x *= 0.6;
          b.vel.z *= 0.6;
          b.spin.multiplyScalar(0.5);
        } else {
          b.live = false;
          b.rot.x = Math.PI / 2; // lies flat
        }
      }
    }
    if (any || this.flash > -1) this.write();
  }
  private write() {
    this.bodies.forEach((b, i) => {
      _e.copy(b.rot);
      _m.compose(b.pos, _q.setFromEuler(_e), _s);
      if (i < 6) this.stumps.setMatrixAt(i, _m);
      else this.bails.setMatrixAt(i - 6, _m);
    });
    this.stumps.instanceMatrix.needsUpdate = true;
    this.bails.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    for (const m of [this.stumps, this.bails]) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}

/** The ball with a visible seam that rotates with the delivery's spin. */
export class BallView {
  readonly group = new THREE.Group();
  readonly shadow: THREE.Mesh;
  private parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  private spinAxis = new THREE.Vector3(1, 0, 0);
  revs = 20;

  constructor(segments: number, blobShadow: boolean, castShadow: boolean) {
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      this.parts.push({ geo, mat });
      return new THREE.Mesh(geo, mat);
    };
    const ball = add(new THREE.SphereGeometry(BALL_RADIUS, segments, Math.max(6, segments - 2)), new THREE.MeshLambertMaterial({ color: 0xb3161c }));
    ball.castShadow = castShadow;
    const seam = add(new THREE.TorusGeometry(BALL_RADIUS * 1.005, BALL_RADIUS * 0.1, 4, Math.max(10, segments)), new THREE.MeshBasicMaterial({ color: 0xf6efe0 }));
    seam.rotation.y = Math.PI / 2;
    this.group.add(ball, seam);
    this.shadow = add(new THREE.CircleGeometry(BALL_RADIUS * 1.6, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false }));
    this.shadow.visible = blobShadow;
    this.shadow.renderOrder = 2;
  }
  setSpinAxis(x: number, y: number, z: number) {
    this.spinAxis.set(x, y, z).normalize();
  }
  update(dt: number, x: number, y: number, z: number, groundY: number) {
    this.group.position.set(x, y, z);
    this.group.rotateOnWorldAxis(this.spinAxis, this.revs * Math.PI * 2 * dt);
    this.shadow.position.set(x, groundY + 0.006, z);
    const k = 1 + Math.min(3, y * 0.5);
    this.shadow.scale.set(k, 1, k);
  }
  dispose() {
    this.group.removeFromParent();
    this.shadow.removeFromParent();
    this.parts.forEach((p) => {
      p.geo.dispose();
      p.mat.dispose();
    });
  }
}

/** Reused particle pool, sized by the graphics level. Nothing is allocated during a ball. */
export class Particles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private next = 0;
  private readonly n: number;

  constructor(n: number) {
    this.n = n;
    this.pos = new Float32Array(n * 3).fill(-999);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true }));
    this.points.frustumCulled = false;
  }
  burst(x: number, y: number, z: number, count: number, color: number, speed: number, up: number) {
    const r = ((color >> 16) & 255) / 255, g = ((color >> 8) & 255) / 255, b = (color & 255) / 255;
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(a) * s; this.vel[i * 3 + 1] = up * (0.4 + Math.random() * 0.6); this.vel[i * 3 + 2] = Math.sin(a) * s;
      this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
      this.life[i] = 0.35 + Math.random() * 0.4;
    }
  }
  update(dt: number) {
    let live = false;
    for (let i = 0; i < this.n; i++) {
      const l = this.life[i]!;
      if (l <= 0) continue;
      live = true;
      const nl = l - dt;
      this.life[i] = nl;
      if (nl <= 0) {
        this.pos[i * 3 + 1] = -999;
        continue;
      }
      this.vel[i * 3 + 1]! -= 4 * dt;
      this.pos[i * 3]! += this.vel[i * 3]! * dt;
      this.pos[i * 3 + 1]! += this.vel[i * 3 + 1]! * dt;
      this.pos[i * 3 + 2]! += this.vel[i * 3 + 2]! * dt;
    }
    if (live) {
      this.points.geometry.getAttribute("position").needsUpdate = true;
      this.points.geometry.getAttribute("color").needsUpdate = true;
    }
  }
  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

/** 3D timing ring at the ball's arrival point: the outer ring closes on the inner one as the ball comes. */
export class TimingRing {
  readonly group = new THREE.Group();
  private outer: THREE.Mesh;
  private inner: THREE.Mesh;
  private outerMat: THREE.MeshBasicMaterial;
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  constructor(accent: number) {
    const mk = (r0: number, r1: number, color: number, opacity: number) => {
      const geo = new THREE.RingGeometry(r0, r1, 40);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
      this.geos.push(geo);
      this.mats.push(mat);
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 20;
      return m;
    };
    this.inner = mk(0.24, 0.29, accent, 0.95);
    this.outer = mk(0.25, 0.285, 0xffffff, 0.95);
    this.outerMat = this.outer.material as THREE.MeshBasicMaterial;
    this.group.add(this.inner, this.outer);
    this.group.visible = false;
  }
  /** remaining: seconds until the ideal moment (negative once passed). window: GOOD window in seconds. */
  update(camera: THREE.Camera, remaining: number, total: number, good: number, accent: number) {
    this.group.quaternion.copy(camera.quaternion);
    const k = Math.max(0, remaining / Math.max(0.01, total));
    const s = 1 + 2.6 * k;
    this.outer.scale.set(s, s, 1);
    const inWindow = Math.abs(remaining) <= good;
    this.outerMat.color.setHex(inWindow ? accent : remaining < 0 ? 0xff5a4a : 0xffffff);
    this.outerMat.opacity = remaining < -0.2 ? 0 : 0.9;
  }
  dispose() {
    this.group.removeFromParent();
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
  }
}
