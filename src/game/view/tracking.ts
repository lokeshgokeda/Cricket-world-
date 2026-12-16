import * as THREE from "three";
import type { DeliveryPath, Path } from "../sim/ballFlight";
import type { DeliveryType } from "../sim/delivery";
import type { PitchMark, WagonShot } from "../sim/session";

/** Trail and marker colour for each delivery type. */
export const DELIVERY_COLOR: Record<DeliveryType, number> = {
  PACE: 0xff5a3c, SWING: 0x35d0ff, SEAM: 0xffd23c, OFFSPIN: 0x6be675, LEGSPIN: 0xc37bff, YORKER: 0xff8a1f, BOUNCER: 0xff3355, SLOWER: 0x6aa0ff, WIDEYORK: 0xff7ad1,
};

const _d = new THREE.Vector3();
const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** A glowing strip through a list of points. Faces the camera, or lies flat when no camera is given. Buffers are reused. */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  private geo: THREE.BufferGeometry;
  private mat: THREE.MeshBasicMaterial;

  constructor(readonly max: number) {
    this.pos = new Float32Array(max * 6);
    this.col = new Float32Array(max * 6);
    const idx: number[] = [];
    for (let i = 0; i < max - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(idx);
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  /**
   * pts: xyz triples, oldest first. fade: 0 = even brightness, 1 = the oldest end fades out.
   * stride: use every nth point. dy: lift above the surface.
   */
  set(pts: Float32Array, count: number, width: number, color: number, fade: number, cam: THREE.Vector3 | null, start = 0, stride = 1, dy = 0, brightness = 1) {
    const n = Math.min(this.max, Math.floor(count / stride));
    if (n < 2) {
      this.geo.setDrawRange(0, 0);
      return;
    }
    _c.setHex(color);
    const at = (i: number, out: THREE.Vector3) => {
      const o = (start + Math.min(count - 1, i * stride)) * 3;
      return out.set(pts[o]!, pts[o + 1]! + dy, pts[o + 2]!);
    };
    for (let i = 0; i < n; i++) {
      at(i, _p);
      at(Math.min(n - 1, i + 1), _d).sub(at(Math.max(0, i - 1), _v));
      if (cam) _v.subVectors(cam, _p);
      else _v.copy(UP);
      _d.cross(_v);
      if (_d.lengthSq() < 1e-9) _d.set(1, 0, 0);
      _d.normalize().multiplyScalar(width / 2);
      const o = i * 6;
      this.pos[o] = _p.x + _d.x; this.pos[o + 1] = _p.y + _d.y; this.pos[o + 2] = _p.z + _d.z;
      this.pos[o + 3] = _p.x - _d.x; this.pos[o + 4] = _p.y - _d.y; this.pos[o + 5] = _p.z - _d.z;
      const k = brightness * (1 - fade + fade * (i / (n - 1)) ** 1.5);
      this.col[o] = this.col[o + 3] = _c.r * k;
      this.col[o + 1] = this.col[o + 4] = _c.g * k;
      this.col[o + 2] = this.col[o + 5] = _c.b * k;
    }
    this.geo.getAttribute("position").needsUpdate = true;
    this.geo.getAttribute("color").needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
  }
  clear() {
    this.geo.setDrawRange(0, 0);
  }
  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** Glowing trail behind the ball. */
export class Trail {
  readonly ribbon: Ribbon;
  private pts: Float32Array;
  private n = 0;
  color = 0xffffff;
  constructor(private max: number) {
    this.ribbon = new Ribbon(max);
    this.pts = new Float32Array(max * 3);
  }
  reset() {
    this.n = 0;
    this.ribbon.clear();
  }
  push(p: THREE.Vector3, cam: THREE.Vector3) {
    if (this.n === this.max) {
      this.pts.copyWithin(0, 3);
      this.n--;
    }
    this.pts[this.n * 3] = p.x;
    this.pts[this.n * 3 + 1] = p.y;
    this.pts[this.n * 3 + 2] = p.z;
    this.n++;
    this.ribbon.set(this.pts, this.n, 0.075, this.color, 1, cam);
  }
  dispose() {
    this.ribbon.dispose();
  }
}

function ringMesh(r0: number, r1: number, color: number, keep: { dispose(): void }[]) {
  const geo = new THREE.RingGeometry(r0, r1, 36).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  keep.push(geo, mat);
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 4;
  m.visible = false;
  return m;
}

/**
 * Everything that shows where the ball is going or went: bounce marker, landing ring with flight
 * arc and distance, Hawk-Eye paths, the pitch map of the over and the wagon wheel on the real ground.
 */
export class Tracking {
  readonly group = new THREE.Group();
  readonly trail: Trail;
  private keep: { dispose(): void }[] = [];
  private bounce: THREE.Mesh;
  private landing: THREE.Mesh;
  private arc = new Ribbon(48);
  private label: THREE.Sprite;
  private labelCanvas: HTMLCanvasElement;
  private labelTex: THREE.CanvasTexture;
  private hawkA = new Ribbon(96);
  private hawkB = new Ribbon(48);
  private hawkDot: THREE.Mesh;
  private hawkPitch: THREE.Mesh;
  private pitchDots: THREE.InstancedMesh;
  private wagon: THREE.InstancedMesh;
  private hawk: { path: DeliveryPath; color: number; iImpact: number } | null = null;
  private arcPath: Path | null = null;
  private arcCount = 0;
  private surfaceY: number;

  constructor(trailPoints: number, surfaceY: number) {
    this.surfaceY = surfaceY;
    this.trail = new Trail(trailPoints);
    this.bounce = ringMesh(0.09, 0.16, 0xffffff, this.keep);
    this.landing = ringMesh(0.85, 1.1, 0xffffff, this.keep);
    this.hawkPitch = ringMesh(0, 0.11, 0xffffff, this.keep);
    const dotGeo = new THREE.SphereGeometry(0.07, 10, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.keep.push(dotGeo, dotMat);
    this.hawkDot = new THREE.Mesh(dotGeo, dotMat);
    this.hawkDot.visible = false;
    // distance label, redrawn once per lofted hit
    this.labelCanvas = document.createElement("canvas");
    this.labelCanvas.width = 256;
    this.labelCanvas.height = 96;
    this.labelTex = new THREE.CanvasTexture(this.labelCanvas);
    this.labelTex.colorSpace = THREE.SRGBColorSpace;
    const sm = new THREE.SpriteMaterial({ map: this.labelTex, depthTest: false, depthWrite: false, transparent: true });
    this.keep.push(this.labelTex, sm);
    this.label = new THREE.Sprite(sm);
    this.label.renderOrder = 30;
    this.label.visible = false;
    // pitch map: one disc per ball of the over
    const pg = new THREE.CircleGeometry(0.1, 14).rotateX(-Math.PI / 2);
    const pm = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false });
    this.keep.push(pg, pm);
    this.pitchDots = new THREE.InstancedMesh(pg, pm, 8);
    // wagon wheel: one line per shot, lying on the outfield
    const wg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
    const wm = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    this.keep.push(wg, wm);
    this.wagon = new THREE.InstancedMesh(wg, wm, 64);
    for (const m of [this.pitchDots, this.wagon]) {
      m.count = 0;
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = 3;
    }
    this.group.add(this.trail.ribbon.mesh, this.bounce, this.landing, this.arc.mesh, this.label, this.hawkA.mesh, this.hawkB.mesh, this.hawkDot, this.hawkPitch, this.pitchDots, this.wagon);
  }

  // ----- during a ball -----
  showBounce(x: number, z: number, color: number) {
    this.bounce.position.set(x, this.surfaceY + 0.006, z);
    (this.bounce.material as THREE.MeshBasicMaterial).color.setHex(color);
    this.bounce.visible = true;
  }
  /** u: 0 at release, 1 when the ball lands. */
  updateBounce(u: number) {
    if (!this.bounce.visible) return;
    const s = 1 + 2.2 * Math.max(0, 1 - u);
    this.bounce.scale.set(s, 1, s);
    if (u >= 1.15) this.bounce.visible = false;
  }
  /** Lofted shot: ring where it will land, the arc through the air, and the distance in metres. */
  showLanding(path: Path, tFirstBounce: number, x: number, y: number, z: number, metres: number, color: number) {
    this.landing.position.set(x, y + 0.03, z);
    (this.landing.material as THREE.MeshBasicMaterial).color.setHex(color);
    this.landing.visible = true;
    this.arcPath = path;
    this.arcCount = Math.max(2, Math.min(path.n, Math.ceil(tFirstBounce / path.dt) + 1));
    const g = this.labelCanvas.getContext("2d");
    if (g) {
      g.clearRect(0, 0, 256, 96);
      g.fillStyle = "rgba(10,14,22,0.82)";
      g.beginPath();
      g.roundRect(8, 8, 240, 80, 20);
      g.fill();
      g.fillStyle = "#" + color.toString(16).padStart(6, "0");
      g.font = "bold 58px 'Barlow Condensed', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(`${Math.round(metres)} m`, 128, 52);
      this.labelTex.needsUpdate = true;
    }
    this.label.position.set(x, y + 2.2, z);
    this.label.visible = true;
  }
  /** u: 0 at the bat, 1 on landing. */
  updateLanding(u: number, cam: THREE.Vector3) {
    if (!this.landing.visible) return;
    const s = 1 + 1.8 * Math.max(0, 1 - u);
    this.landing.scale.set(s, 1, s);
    if (this.arcPath) this.arc.set(this.arcPath.pos, this.arcCount, 0.12, 0xffffff, 0, cam, 0, Math.max(1, Math.ceil(this.arcCount / 46)), 0, 0.5);
    const d = cam.distanceTo(this.label.position);
    this.label.scale.set(d * 0.13, d * 0.049, 1);
  }
  hideBall() {
    this.bounce.visible = false;
    this.landing.visible = false;
    this.label.visible = false;
    this.arc.clear();
    this.arcPath = null;
    this.trail.reset();
  }

  // ----- review views -----
  /** Hawk-Eye: the full path from the hand, the bounce point, and the predicted path on to the stumps. */
  showHawk(path: DeliveryPath, tImpact: number, color: number) {
    const iImpact = tImpact < 0 ? path.n - 1 : Math.max(1, Math.min(path.n - 1, Math.round(tImpact / path.dt)));
    this.hawk = { path, color, iImpact };
    this.hawkPitch.visible = path.tBounce >= 0;
    this.hawkPitch.position.set(path.bounce.x, this.surfaceY + 0.008, path.bounce.z);
    this.hawkPitch.scale.set(1.3, 1, 1.3);
    (this.hawkPitch.material as THREE.MeshBasicMaterial).color.setHex(color);
    this.hawkDot.visible = tImpact >= 0;
    const o = iImpact * 3;
    this.hawkDot.position.set(path.pos[o]!, path.pos[o + 1]! + this.surfaceY, path.pos[o + 2]!);
  }
  updateHawk(cam: THREE.Vector3) {
    const h = this.hawk;
    if (!h) return;
    const p = h.path;
    this.hawkA.set(p.pos, h.iImpact + 1, 0.085, h.color, 0, cam, 0, Math.max(1, Math.ceil((h.iImpact + 1) / 94)), this.surfaceY);
    // predicted: from the impact on to just past the stumps
    const iEnd = Math.min(p.n - 1, Math.ceil((p.tStumps > 0 ? p.tStumps + 0.02 : p.tEnd) / p.dt));
    const n = iEnd - h.iImpact + 1;
    if (n >= 2) this.hawkB.set(p.pos, n, 0.085, 0x4aa8ff, 0, cam, h.iImpact, Math.max(1, Math.ceil(n / 46)), this.surfaceY, 0.9);
    else this.hawkB.clear();
  }
  hideHawk() {
    this.hawk = null;
    this.hawkA.clear();
    this.hawkB.clear();
    this.hawkDot.visible = false;
    this.hawkPitch.visible = false;
  }
  showPitchMap(marks: PitchMark[]) {
    const m = new THREE.Matrix4();
    const n = Math.min(8, marks.length);
    for (let i = 0; i < n; i++) {
      const k = marks[marks.length - n + i]!;
      m.makeScale(1.25, 1, 1.25).setPosition(k.x, this.surfaceY + 0.01 + i * 0.0005, k.z);
      this.pitchDots.setMatrixAt(i, m);
      this.pitchDots.setColorAt(i, _c.setHex(DELIVERY_COLOR[k.type]));
    }
    this.pitchDots.count = n;
    this.pitchDots.instanceMatrix.needsUpdate = true;
    if (this.pitchDots.instanceColor) this.pitchDots.instanceColor.needsUpdate = true;
    this.pitchDots.visible = true;
  }
  showWagon(shots: WagonShot[], accent: number) {
    const o = new THREE.Object3D();
    const n = Math.min(64, shots.length);
    for (let i = 0; i < n; i++) {
      const s = shots[shots.length - n + i]!;
      const dx = s.x - s.fromX;
      const dz = s.z - s.fromZ;
      const len = Math.hypot(dx, dz);
      o.position.set(s.fromX, 0.06 + i * 0.001, s.fromZ);
      o.rotation.set(0, Math.atan2(-dx, -dz), 0);
      o.scale.set(s.runs >= 4 ? 0.7 : 0.4, 1, len);
      o.updateMatrix();
      this.wagon.setMatrixAt(i, o.matrix);
      this.wagon.setColorAt(i, _c.setHex(s.runs === 6 ? 0xff3d5a : s.runs === 4 ? accent : s.runs === 0 ? 0x8a93a6 : 0xffffff));
    }
    this.wagon.count = n;
    this.wagon.instanceMatrix.needsUpdate = true;
    if (this.wagon.instanceColor) this.wagon.instanceColor.needsUpdate = true;
    this.wagon.visible = true;
  }
  hideReview() {
    this.hideHawk();
    this.pitchDots.visible = false;
    this.wagon.visible = false;
  }
  dispose() {
    this.group.removeFromParent();
    this.trail.dispose();
    this.arc.dispose();
    this.hawkA.dispose();
    this.hawkB.dispose();
    this.pitchDots.dispose();
    this.wagon.dispose();
    this.keep.forEach((k) => k.dispose());
  }
}
