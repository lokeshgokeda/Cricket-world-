import * as THREE from "three";
import { BAT_BLADE, BAT_HANDLE, BAT_WIDTH } from "../sim/dimensions";
import type { KitPattern } from "../sim/league";

/**
 * Low-poly players drawn from one shared set of instanced parts, so a whole team costs
 * two draw calls. A pose is a list of numbers (hip, lean, feet, hands, bat direction);
 * limbs are solved from those points each frame, and poses blend by simple interpolation.
 */
export type Pose = Float32Array;
const I = { hip: 0, lean: 3, footL: 6, footR: 9, handL: 12, handR: 15, bat: 18 } as const;
export const POSE_SIZE = 21;
type V = [number, number, number];
export interface PoseDef {
  hip?: V;
  /** forward bend, lean to the figure's left, twist (radians) */
  lean?: V;
  footL?: V;
  footR?: V;
  handL?: V;
  handR?: V;
  /** direction from the hands to the toe of the bat */
  bat?: V;
}
export function makePose(d: PoseDef = {}): Pose {
  const p = new Float32Array(POSE_SIZE);
  p.set(d.hip ?? [0, 0.92, 0], I.hip);
  p.set(d.lean ?? [0.05, 0, 0], I.lean);
  p.set(d.footL ?? [0.12, 0, 0], I.footL);
  p.set(d.footR ?? [-0.12, 0, 0], I.footR);
  p.set(d.handL ?? [0.3, 0.85, 0.05], I.handL);
  p.set(d.handR ?? [-0.3, 0.85, 0.05], I.handR);
  p.set(d.bat ?? [0, -1, 0], I.bat);
  return p;
}
export function lerpPose(out: Pose, a: Pose, b: Pose, t: number): Pose {
  for (let i = 0; i < POSE_SIZE; i++) out[i] = a[i]! + (b[i]! - a[i]!) * t;
  return out;
}

/** Moves `out` towards `target` with frame-rate-independent smoothing (rate = how quickly, about 6 = relaxed, 14 = snappy). */
export function blendPose(out: Pose, target: Pose, rate: number, dt: number): Pose {
  return lerpPose(out, out, target, 1 - Math.exp(-rate * dt));
}
/** Smooth 0..1 ease for timed blends between two poses. */
export const smooth = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const ALT = new THREE.Vector3(1, 0, 0);

/** One rigid skin bone per body segment. All players share this skeleton layout and geometry.
 * Bone matrices are solved by Figure's two-bone IK, then uploaded once for the whole XI.
 * This is a single batched SkinnedMesh, not fourteen independent character draw calls.
 */
class TeamSkin {
  readonly mesh: THREE.SkinnedMesh;
  readonly bones: THREE.Bone[];
  private readonly vertices: number;
  private readonly indices: number;
  constructor(source: THREE.BufferGeometry, capacity: number, material: THREE.Material) {
    const geo = new THREE.BufferGeometry();
    this.vertices = source.getAttribute("position").count;
    this.indices = source.index?.count ?? this.vertices;
    for (const key of ["position", "normal"]) {
      const input = source.getAttribute(key);
      const out = new Float32Array(this.vertices * 3 * capacity);
      for (let i = 0; i < capacity; i++) out.set(input.array, i * this.vertices * 3);
      geo.setAttribute(key, new THREE.BufferAttribute(out, 3));
    }
    const skin = new Uint16Array(this.vertices * 4 * capacity);
    const weights = new Float32Array(skin.length);
    const colors = new Float32Array(this.vertices * 3 * capacity);
    const indices = new Uint32Array(this.indices * capacity);
    for (let i = 0; i < capacity; i++) {
      for (let v = 0; v < this.vertices; v++) { skin[(i * this.vertices + v) * 4] = i; weights[(i * this.vertices + v) * 4] = 1; }
      for (let k = 0; k < this.indices; k++) indices[i * this.indices + k] = i * this.vertices + (source.index?.getX(k) ?? k);
    }
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skin, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.setDrawRange(0, 0);
    this.bones = Array.from({ length: capacity }, (_, i) => { const bone = new THREE.Bone(); bone.name = `team-segment-${i}`; bone.matrixAutoUpdate = false; return bone; });
    this.mesh = new THREE.SkinnedMesh(geo, material);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh.bindMode = "detached";
    this.mesh.frustumCulled = false;
  }
  allocate(index: number, color: number) {
    _c.set(color);
    const attr = this.mesh.geometry.getAttribute("color");
    for (let v = 0; v < this.vertices; v++) attr.setXYZ(index * this.vertices + v, _c.r, _c.g, _c.b);
    attr.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (index + 1) * this.indices);
  }
  recolor(index: number, color: number) {
    _c.set(color);
    const attr = this.mesh.geometry.getAttribute("color");
    for (let v = 0; v < this.vertices; v++) attr.setXYZ(index * this.vertices + v, _c.r, _c.g, _c.b);
    attr.needsUpdate = true;
  }
  matrix(index: number, matrix: THREE.Matrix4) { this.bones[index]!.matrixWorld.copy(matrix); }
  dispose() { this.mesh.removeFromParent(); this.mesh.skeleton.dispose(); this.mesh.geometry.dispose(); }
}

export class PuppetBatch {
  readonly boxes: THREE.SkinnedMesh;
  readonly balls: THREE.SkinnedMesh;
  readonly blobs: THREE.InstancedMesh;
  private readonly bodySkin: TeamSkin;
  private readonly headSkin: TeamSkin;
  private nBox = 0;
  private nBall = 0;
  private nBlob = 0;
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly plates: THREE.Mesh[] = [];
  private root: THREE.Object3D | null = null;
  readonly detail: 0 | 1 | 2;

  constructor(maxFigures: number, detail: 0 | 1 | 2, castShadow: boolean, blobShadows: boolean) {
    this.detail = detail;
    // detail 2: smoother rounded limbs, rounder heads and a physically shaded cloth material
    const box = detail === 0 ? new THREE.BoxGeometry(1, 1, 1) : new THREE.CapsuleGeometry(0.5, 1, detail === 2 ? 4 : 2, detail === 2 ? 10 : 6).scale(1, 0.5, 1);
    const ball = new THREE.IcosahedronGeometry(1, detail === 0 ? 1 : detail === 2 ? 3 : 2);
    const blob = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
    const mat: THREE.Material = detail === 2 ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02 }) : new THREE.MeshLambertMaterial({ flatShading: detail === 0, vertexColors: true });
    const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
    this.geos.push(box, ball, blob);
    this.mats.push(mat, blobMat);
    this.bodySkin = new TeamSkin(box, maxFigures * 30, mat);
    this.headSkin = new TeamSkin(ball, maxFigures * 8, mat);
    this.boxes = this.bodySkin.mesh;
    this.balls = this.headSkin.mesh;
    this.blobs = new THREE.InstancedMesh(blob, blobMat, maxFigures);
    this.blobs.frustumCulled = false;
    this.blobs.count = 0;
    this.blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boxes.castShadow = castShadow;
    this.balls.castShadow = castShadow;
    this.blobs.visible = blobShadows;
    this.blobs.renderOrder = 2;
  }
  allocBox(color: number): number { const i = this.nBox++; this.bodySkin.allocate(i, color); return i; }
  allocBall(color: number): number { const i = this.nBall++; this.headSkin.allocate(i, color); return i; }
  recolorBox(i: number, color: number) { this.bodySkin.recolor(i, color); }
  recolorBall(i: number, color: number) { this.headSkin.recolor(i, color); }
  /** A flat plate (the name and number on a shirt) that follows a figure. Owned and freed by the batch. */
  attachPlate(mesh: THREE.Mesh) { this.plates.push(mesh); this.root?.add(mesh); }
  allocBlob(): number { const i = this.nBlob++; this.blobs.count = this.nBlob; return i; }
  setBox(i: number, a: THREE.Vector3, b: THREE.Vector3, w: number, d: number, hint: THREE.Vector3) {
    _y.subVectors(b, a);
    const len = Math.max(0.001, _y.length());
    _y.divideScalar(len);
    _x.copy(hint).addScaledVector(_y, -hint.dot(_y));
    if (_x.lengthSq() < 1e-4) { const alt = Math.abs(_y.y) > 0.9 ? ALT : UP; _x.copy(alt).addScaledVector(_y, -alt.dot(_y)); }
    _x.normalize(); _z.crossVectors(_x, _y); _mid.addVectors(a, b).multiplyScalar(0.5);
    _m.makeBasis(_x.multiplyScalar(w), _y.multiplyScalar(len), _z.multiplyScalar(d));
    _m.setPosition(_mid);
    this.bodySkin.matrix(i, _m);
  }
  setBall(i: number, p: THREE.Vector3, sx: number, sy: number, sz: number) { _m.makeScale(sx, sy, sz).setPosition(p); this.headSkin.matrix(i, _m); }
  setBlob(i: number, x: number, y: number, z: number, r: number) { _m.makeScale(r, 1, r).setPosition(x, y, z); this.blobs.setMatrixAt(i, _m); }
  commit() { this.blobs.instanceMatrix.needsUpdate = true; }
  addTo(scene: THREE.Object3D) { this.root = scene; scene.add(this.boxes, this.balls, this.blobs); this.plates.forEach((p) => scene.add(p)); }
  dispose() {
    this.plates.forEach((p) => { p.removeFromParent(); p.geometry.dispose(); (p.material as THREE.MeshBasicMaterial).map?.dispose(); (p.material as THREE.Material).dispose(); });
    this.bodySkin.dispose(); this.headSkin.dispose(); this.blobs.removeFromParent(); this.blobs.dispose();
    this.geos.forEach((g) => g.dispose()); this.mats.forEach((m) => m.dispose());
  }
}

export interface FigureLook {
  kit: number;
  trousers: number;
  skin: number;
  /** batting pads */
  pads?: boolean;
  /** helmet colour, or cap colour when cap is set */
  head?: number;
  cap?: boolean;
  bat?: boolean;
  /** both hands on the bat */
  twoHanded?: boolean;
  gloves?: number;
  /** 1 = 1.8 m tall */
  height?: number;
  /** 1 = average, more = stockier */
  build?: number;
  hair?: number;
  beard?: boolean;
  name?: string;
  number?: number;
  /** jersey trim colour and the pattern it makes (detail 2 only) */
  trim?: number;
  pattern?: KitPattern;
}

const v = () => new THREE.Vector3();

export class Figure {
  readonly position = new THREE.Vector3();
  yaw = 0;
  /** mirror left and right, for left-handers */
  mirror = false;
  readonly pose: Pose = makePose();
  private readonly s: number;
  private readonly b: number;
  private readonly ix: Record<string, number> = {};
  private readonly blob: number;
  private readonly look: FigureLook;
  private readonly rot = new THREE.Matrix4();
  private readonly euler = new THREE.Euler(0, 0, 0, "YZX");
  // scratch points, reused every frame
  private readonly P = { hip: v(), top: v(), shL: v(), shR: v(), head: v(), hipL: v(), hipR: v(), anL: v(), anR: v(), knL: v(), knR: v(), haL: v(), haR: v(), elL: v(), elR: v(), toeL: v(), toeR: v(), batA: v(), batB: v(), batC: v(), t0: v(), t1: v(), fwd: v(), side: v(), pole: v(), bdir: v(), hat: v() };
  readonly handRWorld = v();
  readonly headWorld = v();
  /** world position of the bat's toe and of its middle, for the swing trail and the hit flash */
  readonly batTipWorld = v();
  readonly batMidWorld = v();
  private readonly detail: 0 | 1 | 2;
  private plate: THREE.Mesh | null = null;
  private plateCtx: CanvasRenderingContext2D | null = null;
  private plateTex: THREE.CanvasTexture | null = null;
  private readonly basis = new THREE.Matrix4();
  private readonly ax = v();
  private readonly ay = v();
  private readonly az = v();

  constructor(private batch: PuppetBatch, look: FigureLook) {
    this.look = look;
    this.s = look.height ?? 1;
    this.b = look.build ?? 1;
    const box = (name: string, color: number) => (this.ix[name] = batch.allocBox(color));
    const legCol = look.pads ? 0xf2f2ee : look.trousers;
    box("torso", look.kit);
    box("thL", look.trousers); box("thR", look.trousers);
    box("shinL", legCol); box("shinR", legCol);
    box("footL", 0xf5f5f5); box("footR", 0xf5f5f5);
    box("uaL", look.kit); box("uaR", look.kit);
    box("faL", look.skin); box("faR", look.skin);
    box("hdL", look.gloves ?? look.skin); box("hdR", look.gloves ?? look.skin);
    if (look.bat) {
      box("batH", 0x2a2a30);
      box("batB", 0xe2c48a);
    }
    if (look.head != null) box("peak", look.head);
    this.ix["head"] = batch.allocBall(look.skin);
    if (look.head != null) this.ix["hat"] = batch.allocBall(look.head);
    if (look.hair != null) this.ix["hair"] = batch.allocBall(look.hair);
    if (look.beard !== undefined) this.ix["beard"] = batch.allocBall(look.beard ? (look.hair ?? 0x171719) : look.skin);
    this.blob = batch.allocBlob();
    this.detail = batch.detail;
    if (this.detail === 2) this.allocDetail(batch, look);
  }

  /** Extra parts that only the detailed model has: helmet grille, knee rolls, glove cuffs, soles, kit pattern, shirt number. */
  private allocDetail(batch: PuppetBatch, look: FigureLook) {
    const box = (name: string, color: number) => (this.ix[name] = batch.allocBox(color));
    const helmet = look.head != null && !look.cap;
    if (helmet) for (const n of ["gr0", "gr1", "gr2", "grH"]) box(n, 0x2b2f38);
    if (look.pads) {
      box("kneeL", 0xf2f2ee);
      box("kneeR", 0xf2f2ee);
    }
    if (look.gloves != null) {
      box("cuffL", look.gloves);
      box("cuffR", look.gloves);
    }
    box("soleL", 0x1c1c20);
    box("soleR", 0x1c1c20);
    const trim = look.trim ?? 0xffffff;
    const pat = look.pattern ?? "plain";
    if (pat === "stripe" || pat === "sash") box("pat0", trim);
    if (pat === "hoops") {
      box("pat0", trim);
      box("pat1", trim);
    }
    if (look.number != null || look.name) {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      this.plateCtx = c.getContext("2d");
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.plateTex = tex;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.3 * this.s, 0.3 * this.s), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      mesh.frustumCulled = false;
      this.plate = mesh;
      batch.attachPlate(mesh);
      this.setPlate(look.name ?? "", look.number, trim);
    }
  }

  /** Redraw the name and number on the back of the shirt (detail 2 only). */
  setPlate(name: string, number: number | undefined, color: number) {
    const ctx = this.plateCtx;
    if (!ctx || !this.plateTex) return;
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = "#" + color.toString(16).padStart(6, "0");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText(name.toUpperCase().slice(0, 9), 64, 22);
    ctx.font = "bold 84px sans-serif";
    ctx.fillText(number == null ? "" : String(number), 64, 82);
    this.plateTex.needsUpdate = true;
  }

  /** Change skin tone, hair and beard after the figure was built. */
  setLook(skin: number, hair?: number, beard?: boolean) {
    const B = this.batch;
    const ix = this.ix;
    for (const n of ["faL", "faR"]) if (ix[n] != null) B.recolorBox(ix[n]!, skin);
    if (this.look.gloves == null) for (const n of ["hdL", "hdR"]) if (ix[n] != null) B.recolorBox(ix[n]!, skin);
    if (ix["head"] != null) B.recolorBall(ix["head"], skin);
    if (hair != null && ix["hair"] != null) B.recolorBall(ix["hair"], hair);
    if (ix["beard"] != null) B.recolorBall(ix["beard"], beard ? (hair ?? 0x171719) : skin);
  }

  /** Change the colours of a figure after it was built (a new innings, a different team). */
  setKit(kit: number, trousers: number, head?: number, trim?: number) {
    const B = this.batch;
    const ix = this.ix;
    for (const n of ["torso", "uaL", "uaR"]) if (ix[n] != null) B.recolorBox(ix[n]!, kit);
    for (const n of ["thL", "thR"]) if (ix[n] != null) B.recolorBox(ix[n]!, trousers);
    if (!this.look.pads) for (const n of ["shinL", "shinR"]) if (ix[n] != null) B.recolorBox(ix[n]!, trousers);
    if (head != null) {
      if (ix["hat"] != null) B.recolorBall(ix["hat"], head);
      if (ix["peak"] != null) B.recolorBox(ix["peak"], head);
    }
    if (trim != null) for (const n of ["pat0", "pat1"]) if (ix[n] != null) B.recolorBox(ix[n]!, trim);
  }
  /** Hide the number plate: used for the figures that are never seen from behind. */
  get hasPlate(): boolean {
    return this.plate != null;
  }

  private w(out: THREE.Vector3): THREE.Vector3 {
    if (this.mirror) out.x = -out.x;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const x = out.x * c + out.z * s;
    const z = -out.x * s + out.z * c;
    out.x = x + this.position.x;
    out.z = z + this.position.z;
    out.y += this.position.y;
    return out;
  }
  private dir(out: THREE.Vector3): THREE.Vector3 {
    if (this.mirror) out.x = -out.x;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const x = out.x * c + out.z * s;
    out.z = -out.x * s + out.z * c;
    out.x = x;
    return out;
  }
  /** Two-bone limb: where the knee or elbow goes. */
  private ik(out: THREE.Vector3, a: THREE.Vector3, t: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
    const P = this.P;
    P.t0.subVectors(t, a);
    let d = P.t0.length();
    const max = (l1 + l2) * 0.999;
    if (d > max) {
      // target out of reach: pull it in so the limb stays connected
      t.copy(a).addScaledVector(P.t0, max / d);
      d = max;
    }
    P.t0.divideScalar(Math.max(1e-5, d));
    const ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    P.t1.copy(pole).addScaledVector(P.t0, -pole.dot(P.t0));
    if (P.t1.lengthSq() < 1e-5) P.t1.set(0, 0, 1);
    P.t1.normalize();
    out.copy(a).addScaledVector(P.t0, l1 * ca).addScaledVector(P.t1, l1 * sa);
  }

  private updateDetail(s: number, b: number) {
    const P = this.P;
    const B = this.batch;
    const ix = this.ix;
    const look = this.look;
    // helmet grille: three vertical bars and a cross bar in front of the face
    if (ix["gr0"] != null) {
      P.t0.set(0, 0, 0);
      for (let k = -1; k <= 1; k++) {
        P.t0.copy(P.head).addScaledVector(P.fwd, 0.105 * s).addScaledVector(P.side, k * 0.04 * s);
        P.t0.y += 0.0;
        P.t1.copy(P.t0);
        P.t1.y -= 0.11 * s;
        B.setBox(ix[`gr${k + 1}`]!, P.t0, P.t1, 0.012 * s, 0.012 * s, P.side);
      }
      P.t0.copy(P.head).addScaledVector(P.fwd, 0.108 * s).addScaledVector(P.side, -0.06 * s);
      P.t0.y -= 0.05 * s;
      P.t1.copy(P.head).addScaledVector(P.fwd, 0.108 * s).addScaledVector(P.side, 0.06 * s);
      P.t1.y -= 0.05 * s;
      B.setBox(ix["grH"]!, P.t0, P.t1, 0.012 * s, 0.012 * s, P.fwd);
    }
    // knee rolls on the pads
    if (ix["kneeL"] != null) {
      B.setBox(ix["kneeL"]!, P.knL, P.t0.copy(P.knL).lerp(P.anL, 0.42), 0.21 * s, 0.2 * s, P.side);
      B.setBox(ix["kneeR"]!, P.knR, P.t0.copy(P.knR).lerp(P.anR, 0.42), 0.21 * s, 0.2 * s, P.side);
    }
    // glove cuffs
    if (ix["cuffL"] != null) {
      B.setBox(ix["cuffL"]!, P.t0.copy(P.elL).lerp(P.haL, 0.62), P.t1.copy(P.elL).lerp(P.haL, 0.95), 0.12 * s, 0.12 * s, P.fwd);
      B.setBox(ix["cuffR"]!, P.t0.copy(P.elR).lerp(P.haR, 0.62), P.t1.copy(P.elR).lerp(P.haR, 0.95), 0.12 * s, 0.12 * s, P.fwd);
    }
    // soles
    P.t0.copy(P.anL).addScaledVector(P.fwd, -0.06 * s);
    P.t0.y -= 0.06 * s;
    P.t1.copy(P.toeL);
    P.t1.y -= 0.03 * s;
    B.setBox(ix["soleL"]!, P.t0, P.t1, 0.108 * s, 0.03 * s, P.side);
    P.t0.copy(P.anR).addScaledVector(P.fwd, -0.06 * s);
    P.t0.y -= 0.06 * s;
    P.t1.copy(P.toeR);
    P.t1.y -= 0.03 * s;
    B.setBox(ix["soleR"]!, P.t0, P.t1, 0.108 * s, 0.03 * s, P.side);
    // kit pattern
    if (ix["pat0"] != null) {
      const lo = P.t0.copy(P.hip);
      lo.y -= 0.1 * s;
      if (look.pattern === "hoops") {
        for (const [name, f] of [["pat0", 0.35], ["pat1", 0.7]] as const) {
          P.t1.copy(lo).lerp(P.top, f - 0.05);
          P.pole.copy(lo).lerp(P.top, f + 0.05);
          B.setBox(ix[name]!, P.t1, P.pole, 0.415 * s * b, 0.245 * s * b, P.side);
        }
      } else if (look.pattern === "sash") {
        B.setBox(ix["pat0"]!, P.shL, P.t1.copy(P.hip).lerp(P.shR, 0.15), 0.07 * s * b, 0.245 * s * b, P.fwd);
      } else {
        B.setBox(ix["pat0"]!, lo, P.top, 0.07 * s * b, 0.245 * s * b, P.side);
      }
    }
    // name and number: a flat plate behind the shoulders, kept upright so it reads from the batting camera
    const plate = this.plate;
    if (plate) {
      this.ay.subVectors(P.top, P.hip).normalize();
      this.az.copy(P.fwd).negate();
      this.az.addScaledVector(this.ay, -this.az.dot(this.ay)).normalize();
      this.ax.crossVectors(this.ay, this.az);
      this.basis.makeBasis(this.ax, this.ay, this.az);
      plate.quaternion.setFromRotationMatrix(this.basis);
      plate.position.copy(P.hip).lerp(P.top, 0.62).addScaledVector(P.fwd, -0.122 * s * b);
      plate.visible = true;
    }
  }

  update() {
    const p = this.pose;
    const P = this.P;
    const s = this.s;
    const b = this.b;
    const B = this.batch;
    P.hip.set(p[0]! * s, p[1]! * s, p[2]! * s);
    this.euler.set(p[3]!, p[5]!, -p[4]!);
    this.rot.makeRotationFromEuler(this.euler);
    const at = (out: THREE.Vector3, x: number, y: number, z: number) => out.set(x * s, y * s, z * s).applyMatrix4(this.rot).add(P.hip);
    at(P.top, 0, 0.52, 0);
    at(P.shL, 0.2 * b, 0.48, 0);
    at(P.shR, -0.2 * b, 0.48, 0);
    at(P.head, 0, 0.72, 0.02);
    at(P.hat, 0, 0.76, 0.0);
    P.hipL.set(0.1 * s * b, -0.02 * s, 0).add(P.hip);
    P.hipR.set(-0.1 * s * b, -0.02 * s, 0).add(P.hip);
    P.anL.set(p[6]! * s, p[7]! * s + 0.07 * s, p[8]! * s);
    P.anR.set(p[9]! * s, p[10]! * s + 0.07 * s, p[11]! * s);
    P.haR.set(p[15]! * s, p[16]! * s, p[17]! * s);
    P.bdir.set(p[18]!, p[19]!, p[20]!).normalize();
    if (this.look.twoHanded) P.haL.copy(P.haR).addScaledVector(P.bdir, -0.1 * s);
    else P.haL.set(p[12]! * s, p[13]! * s, p[14]! * s);
    // knees bend forwards, elbows down and back
    P.pole.set(0.15, 0.1, 1);
    this.ik(P.knL, P.hipL, P.anL, 0.45 * s, 0.44 * s, P.pole);
    P.pole.set(-0.15, 0.1, 1);
    this.ik(P.knR, P.hipR, P.anR, 0.45 * s, 0.44 * s, P.pole);
    P.pole.set(0.6, -1, -0.5);
    this.ik(P.elL, P.shL, P.haL, 0.3 * s, 0.28 * s, P.pole);
    P.pole.set(-0.6, -1, -0.5);
    this.ik(P.elR, P.shR, P.haR, 0.3 * s, 0.28 * s, P.pole);
    P.toeL.copy(P.anL).add(P.t0.set(0, -0.04 * s, 0.2 * s));
    P.toeR.copy(P.anR).add(P.t0.set(0, -0.04 * s, 0.2 * s));
    if (this.look.bat) {
      P.batA.copy(P.haR).addScaledVector(P.bdir, -0.2);
      P.batB.copy(P.batA).addScaledVector(P.bdir, BAT_HANDLE);
      P.batC.copy(P.batB).addScaledVector(P.bdir, BAT_BLADE);
    }
    P.side.set(1, 0, 0).applyMatrix4(this.rot).sub(P.t0.set(0, 0, 0).applyMatrix4(this.rot));
    P.fwd.set(0, 0, 1);
    // to world space
    for (const k of ["hip", "top", "shL", "shR", "head", "hat", "hipL", "hipR", "anL", "anR", "knL", "knR", "haL", "haR", "elL", "elR", "toeL", "toeR", "batA", "batB", "batC"] as const) this.w(P[k]);
    this.dir(P.side);
    this.dir(P.fwd);
    this.dir(P.bdir);
    const ix = this.ix;
    const d2 = this.detail === 2;
    const tw = d2 ? 0.41 : 0.4;
    const td = d2 ? 0.24 : 0.22;
    const th = d2 ? 0.17 : 0.15;
    B.setBox(ix["torso"]!, P.t0.copy(P.hip).setY(P.hip.y - 0.1 * s), P.top, tw * s * b, td * s * b, P.side);
    B.setBox(ix["thL"]!, P.hipL, P.knL, th * s * b, th * s * b, P.side);
    B.setBox(ix["thR"]!, P.hipR, P.knR, th * s * b, th * s * b, P.side);
    const shin = this.look.pads ? (d2 ? 0.19 : 0.17) : d2 ? 0.125 : 0.115;
    B.setBox(ix["shinL"]!, P.knL, P.anL, shin * s, shin * s, P.side);
    B.setBox(ix["shinR"]!, P.knR, P.anR, shin * s, shin * s, P.side);
    B.setBox(ix["footL"]!, P.t0.copy(P.anL).addScaledVector(P.fwd, -0.06 * s).setY(P.anL.y - 0.03 * s), P.toeL, 0.1 * s, 0.08 * s, P.side);
    B.setBox(ix["footR"]!, P.t0.copy(P.anR).addScaledVector(P.fwd, -0.06 * s).setY(P.anR.y - 0.03 * s), P.toeR, 0.1 * s, 0.08 * s, P.side);
    B.setBox(ix["uaL"]!, P.shL, P.elL, 0.11 * s * b, 0.11 * s * b, P.fwd);
    B.setBox(ix["uaR"]!, P.shR, P.elR, 0.11 * s * b, 0.11 * s * b, P.fwd);
    B.setBox(ix["faL"]!, P.elL, P.haL, 0.085 * s, 0.085 * s, P.fwd);
    B.setBox(ix["faR"]!, P.elR, P.haR, 0.085 * s, 0.085 * s, P.fwd);
    const g = this.look.gloves != null ? 0.12 : 0.09;
    B.setBox(ix["hdL"]!, P.haL, P.t0.copy(P.haL).addScaledVector(P.t1.subVectors(P.haL, P.elL).normalize(), 0.1 * s), g * s, g * s, P.fwd);
    B.setBox(ix["hdR"]!, P.haR, P.t0.copy(P.haR).addScaledVector(P.t1.subVectors(P.haR, P.elR).normalize(), 0.1 * s), g * s, g * s, P.fwd);
    if (this.look.bat) {
      // the face of the blade looks along the line of the pitch
      P.t1.copy(P.fwd);
      B.setBox(ix["batH"]!, P.batA, P.batB, 0.035, 0.035, P.t1);
      B.setBox(ix["batB"]!, P.batB, P.batC, BAT_WIDTH, 0.045, P.t1);
    }
    if (ix["hair"] != null && this.look.head == null) B.setBall(ix["hair"], P.t0.copy(P.head).addScaledVector(UP, 0.075 * s), 0.112 * s, 0.055 * s, 0.112 * s);
    if (ix["beard"] != null) B.setBall(ix["beard"], P.t0.copy(P.head).addScaledVector(P.fwd, 0.05 * s).addScaledVector(UP, -0.07 * s), 0.082 * s, 0.045 * s, 0.083 * s);
    B.setBall(ix["head"]!, P.head, 0.11 * s, 0.125 * s, 0.11 * s);
    if (ix["hat"] != null) {
      if (this.look.cap) B.setBall(ix["hat"], P.hat, 0.118 * s, 0.085 * s, 0.118 * s);
      else B.setBall(ix["hat"], P.hat, 0.135 * s, 0.125 * s, 0.14 * s);
      // cap peak or helmet grille, pointing where the head faces
      P.t1.copy(P.side);
      const a = P.t0.copy(P.head).addScaledVector(P.fwd, 0.08 * s);
      a.y += (this.look.cap ? 0.05 : -0.02) * s;
      const e = P.pole.copy(a).addScaledVector(P.fwd, (this.look.cap ? 0.1 : 0.07) * s);
      B.setBox(ix["peak"]!, a, e, (this.look.cap ? 0.14 : 0.16) * s, (this.look.cap ? 0.02 : 0.1) * s, P.t1);
    }
    if (this.look.bat) {
      this.batTipWorld.copy(P.batC);
      this.batMidWorld.copy(P.batB).lerp(P.batC, 0.5);
    }
    if (d2) this.updateDetail(s, b);
    B.setBlob(this.blob, P.hip.x, this.position.y + 0.012, P.hip.z, 0.42 * s * b);
    this.handRWorld.copy(P.haR);
    this.headWorld.copy(P.head);
  }
}
