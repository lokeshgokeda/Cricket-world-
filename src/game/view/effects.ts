import * as THREE from "three";
import { glowTexture } from "./atmosphere";
import { Ribbon } from "./tracking";

/** Glowing streak that follows the bat during a swing, then fades. Fixed buffers: nothing is allocated per frame. */
export class SwingTrail {
  private ribbon = new Ribbon(18);
  private pts = new Float32Array(18 * 3);
  private n = 0;
  private fade = 0;
  color = 0xffe2a8;
  get mesh() {
    return this.ribbon.mesh;
  }
  begin() {
    this.n = 0;
    this.fade = 1;
    this.ribbon.clear();
  }
  push(p: THREE.Vector3) {
    if (this.n === 18) {
      this.pts.copyWithin(0, 3);
      this.n--;
    }
    this.pts[this.n * 3] = p.x;
    this.pts[this.n * 3 + 1] = p.y;
    this.pts[this.n * 3 + 2] = p.z;
    this.n++;
  }
  /** Draw it (camera-facing). `live` = still swinging; otherwise it fades out over about a third of a second. */
  update(dt: number, cam: THREE.Vector3, live: boolean) {
    if (live) this.fade = 1;
    else this.fade = Math.max(0, this.fade - dt * 3);
    if (this.fade <= 0 || this.n < 2) {
      this.ribbon.clear();
      return;
    }
    this.ribbon.set(this.pts, this.n, 0.22, this.color, 1, cam, 0, 1, 0, this.fade);
  }
  clear() {
    this.n = 0;
    this.fade = 0;
    this.ribbon.clear();
  }
  dispose() {
    this.ribbon.dispose();
  }
}

/** A burst of light where bat meets ball. */
export class HitFlash {
  readonly sprite: THREE.Sprite;
  private tex = glowTexture();
  private mat: THREE.SpriteMaterial;
  private age = 1;
  private size = 1;
  constructor() {
    this.mat = new THREE.SpriteMaterial({ map: this.tex, color: 0xfff2c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
    this.sprite = new THREE.Sprite(this.mat);
    this.sprite.renderOrder = 22;
    this.sprite.visible = false;
  }
  /** strength 0..1 */
  fire(x: number, y: number, z: number, strength: number, color = 0xfff2c8) {
    this.sprite.position.set(x, y, z);
    this.mat.color.setHex(color);
    this.size = 0.9 + 1.8 * strength;
    this.age = 0;
    this.sprite.visible = true;
  }
  update(dt: number) {
    if (this.age >= 1) return;
    this.age += dt / 0.22;
    if (this.age >= 1) {
      this.sprite.visible = false;
      return;
    }
    const k = 1 - this.age;
    const s = this.size * (0.5 + 0.9 * this.age);
    this.sprite.scale.set(s, s, 1);
    this.mat.opacity = k * k;
  }
  dispose() {
    this.sprite.removeFromParent();
    this.mat.dispose();
    this.tex.dispose();
  }
}

/** The ring on the pitch that shows where a delivery is aimed to pitch. Pulses gently. */
export class TargetMarker {
  readonly group = new THREE.Group();
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.MeshBasicMaterial[] = [];
  private ring: THREE.Mesh;
  constructor(color: number) {
    const mk = (geo: THREE.BufferGeometry, opacity: number) => {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      this.geos.push(geo);
      this.mats.push(mat);
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 18;
      return m;
    };
    this.ring = mk(new THREE.RingGeometry(0.3, 0.38, 32).rotateX(-Math.PI / 2), 0.95);
    const dot = mk(new THREE.CircleGeometry(0.1, 16).rotateX(-Math.PI / 2), 0.9);
    this.group.add(this.ring, dot);
    this.group.visible = false;
  }
  place(x: number, z: number, y: number) {
    this.group.position.set(x, y + 0.02, z);
  }
  update(time: number) {
    const s = 1 + 0.12 * Math.sin(time * 6);
    this.ring.scale.set(s, 1, s);
  }
  dispose() {
    this.group.removeFromParent();
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
  }
}
