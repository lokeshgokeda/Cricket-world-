import * as THREE from "three";
import type { Ground } from "../sim/data";

/**
 * Cheap, level-gated stadium dressing. Everything here is a handful of sprites, one instanced mesh
 * or one small canvas, so the higher graphics levels can switch it on without a new draw-call bill.
 * Nothing is allocated per frame: update() only writes into buffers and textures made once.
 */
export interface Animated {
  update(dt: number, time: number): void;
  dispose(): void;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  return [c, ctx];
}
function rand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** Soft white disc that fades to nothing: the base of every glow and bokeh light. */
export function glowTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(64, 64);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function cloudTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(256, 96);
  const r = rand(77);
  for (let i = 0; i < 22; i++) {
    const cx = 40 + r() * 176;
    const cy = 36 + r() * 30;
    const rad = 16 + r() * 26;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const CLOUD_TINT: Record<Ground["tod"], { color: number; opacity: number }> = {
  DAY: { color: 0xffffff, opacity: 0.7 },
  DUSK: { color: 0xffc2a0, opacity: 0.6 },
  NIGHT: { color: 0x40527c, opacity: 0.35 },
};

/** A few slow clouds on the sky dome. */
export class Clouds implements Animated {
  readonly group = new THREE.Group();
  private sprites: { s: THREE.Sprite; a: number; r: number; h: number; v: number }[] = [];
  private tex: THREE.CanvasTexture;
  private mat: THREE.SpriteMaterial;
  constructor(count: number, tod: Ground["tod"], seed: number) {
    this.tex = cloudTexture();
    const tint = CLOUD_TINT[tod];
    this.mat = new THREE.SpriteMaterial({ map: this.tex, color: tint.color, opacity: tint.opacity, transparent: true, depthWrite: false, fog: false });
    const r = rand(seed);
    for (let i = 0; i < count; i++) {
      const s = new THREE.Sprite(this.mat);
      const w = 220 + r() * 220;
      s.scale.set(w, w * 0.34, 1);
      const o = { s, a: r() * Math.PI * 2, r: 380 + r() * 360, h: 150 + r() * 130, v: (0.0015 + r() * 0.003) * (r() < 0.5 ? 1 : -1) };
      this.sprites.push(o);
      this.group.add(s);
    }
    this.update(0, 0);
  }
  update(dt: number, _time = 0) {
    for (const c of this.sprites) {
      c.a += c.v * dt;
      c.s.position.set(Math.sin(c.a) * c.r, c.h, Math.cos(c.a) * c.r);
    }
  }
  dispose() {
    this.group.removeFromParent();
    this.mat.dispose();
    this.tex.dispose();
  }
}

/** Out-of-focus lights in the stands and around the roof, drifting in brightness. Night and dusk only. */
export class Bokeh implements Animated {
  readonly points: THREE.Points;
  private mat: THREE.PointsMaterial;
  private tex = glowTexture();
  private geo = new THREE.BufferGeometry();
  constructor(count: number, radius: number, height: number, colors: string[], seed: number) {
    const r = rand(seed);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const rr = radius * (0.55 + r() * 0.5);
      pos[i * 3] = Math.sin(a) * rr;
      pos[i * 3 + 1] = 3 + r() * height;
      pos[i * 3 + 2] = Math.cos(a) * rr;
      c.set(colors[Math.floor(r() * colors.length)] ?? "#ffffff").lerp(new THREE.Color(0xffffff), 0.4);
      c.toArray(col, i * 3);
    }
    this.geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.mat = new THREE.PointsMaterial({ map: this.tex, size: 7, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
  }
  update(_dt: number, time: number) {
    this.mat.opacity = 0.42 + 0.12 * Math.sin(time * 1.3);
  }
  dispose() {
    this.points.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

/** A soft halo at every floodlight head. */
export class FloodGlow implements Animated {
  readonly group = new THREE.Group();
  private mat: THREE.SpriteMaterial;
  private tex = glowTexture();
  private base: number;
  constructor(heads: { x: number; y: number; z: number }[], size: number, strength: number) {
    this.base = strength;
    this.mat = new THREE.SpriteMaterial({ map: this.tex, color: 0xfff4d0, transparent: true, opacity: strength, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (const h of heads) {
      const s = new THREE.Sprite(this.mat);
      s.position.set(h.x, h.y, h.z);
      s.scale.set(size, size, 1);
      this.group.add(s);
    }
  }
  update(_dt: number, time: number) {
    this.mat.opacity = this.base * (0.92 + 0.08 * Math.sin(time * 2.1));
  }
  dispose() {
    this.group.removeFromParent();
    this.mat.dispose();
    this.tex.dispose();
  }
}

/** Fans' flags along the first tier. One instanced mesh; each flag flaps by rewriting its matrix. */
export class Flags implements Animated {
  readonly mesh: THREE.InstancedMesh;
  private o = new THREE.Object3D();
  private n: number;
  private radius: number;
  private height: number;
  private geo = new THREE.PlaneGeometry(1.3, 0.85);
  private mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  constructor(count: number, radius: number, height: number, colors: string[]) {
    this.n = count;
    this.radius = radius;
    this.height = height;
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, count);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) this.mesh.setColorAt(i, c.set(colors[i % colors.length] ?? "#ffffff"));
    this.mesh.frustumCulled = false;
    this.update(0, 0);
  }
  update(_dt: number, time: number) {
    const o = this.o;
    for (let i = 0; i < this.n; i++) {
      const a = (i / this.n) * Math.PI * 2;
      const rr = this.radius + ((i * 7) % 5) * 0.6;
      o.position.set(Math.sin(a) * rr, this.height + 1.1 + ((i * 3) % 4) * 0.25, Math.cos(a) * rr);
      o.rotation.set(0, a + Math.PI / 2 + Math.sin(time * 3.2 + i * 1.7) * 0.5, Math.sin(time * 4 + i) * 0.12);
      o.scale.set(0.8 + 0.2 * Math.sin(time * 5 + i), 1, 1);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** The boundary boards. Static at LOW; from MEDIUM the ads rotate and a light sweeps along them (about 12 redraws a second). */
export class LedBoard implements Animated {
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private acc = 0;
  constructor(private g: Ground, private animated: boolean) {
    const [c, x] = canvas(1024, 48);
    this.ctx = x;
    this.draw(0);
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.wrapS = THREE.RepeatWrapping;
    this.texture.repeat.set(-6, 1); // read from inside the ring
  }
  private draw(time: number) {
    const g = this.g;
    const x = this.ctx;
    const n = 8;
    const phase = Math.floor(time / 2.6);
    for (let i = 0; i < n; i++) {
      x.fillStyle = g.spons[(i + phase) % g.spons.length] ?? "#224";
      x.fillRect((i * 1024) / n, 0, 1024 / n + 1, 48);
      x.fillStyle = (i + phase) % 2 ? "#10141c" : "#ffffff";
      x.font = "bold 26px sans-serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(g.tx[(i + phase) % g.tx.length] ?? "T20", ((i + 0.5) * 1024) / n, 25);
    }
    if (this.animated) {
      const sx = (time * 220) % 1024;
      const grad = x.createLinearGradient(sx - 90, 0, sx + 90, 0);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.35)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = grad;
      x.fillRect(0, 0, 1024, 48);
    }
  }
  update(dt: number, time: number) {
    if (!this.animated) return;
    this.acc += dt;
    if (this.acc < 1 / 12) return;
    this.acc = 0;
    this.draw(time);
    this.texture.needsUpdate = true;
  }
  dispose() {
    this.texture.dispose();
  }
}

/** The big screen: team, score, overs and target, redrawn only when the score changes. */
export class ScoreScreen {
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  constructor(private accent: string) {
    const [c, x] = canvas(512, 192);
    this.ctx = x;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.set(["", "0/0", "0.0 OVERS", ""]);
  }
  /** lines: team, score, overs, extra line (target or result) */
  set(lines: string[]) {
    const x = this.ctx;
    x.fillStyle = "#070b14";
    x.fillRect(0, 0, 512, 192);
    x.fillStyle = this.accent;
    x.fillRect(0, 0, 512, 8);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = "#cfd8ea";
    x.font = "bold 34px sans-serif";
    x.fillText((lines[0] ?? "").toUpperCase(), 256, 38);
    x.fillStyle = "#ffffff";
    x.font = "bold 80px sans-serif";
    x.fillText(lines[1] ?? "", 256, 100);
    x.fillStyle = "#9fb0cc";
    x.font = "bold 28px sans-serif";
    x.fillText(`${lines[2] ?? ""}${lines[3] ? "  ·  " + lines[3] : ""}`, 256, 160);
    this.texture.needsUpdate = true;
  }
  dispose() {
    this.texture.dispose();
  }
}

export interface CrowdWave {
  /** a wave runs round the stands; 1 = full */
  kick(strength: number): void;
  update(dt: number, idleSway: number): void;
}
/**
 * Adds a travelling wave and a gentle sway to the stand material by editing its shader: rows lift and
 * brighten as the wave passes. The geometry is untouched, so it costs no extra draw calls.
 */
export function patchCrowdWave(mat: THREE.MeshBasicMaterial): CrowdWave {
  const u = { uTime: { value: 0 }, uWave: { value: 0 }, uSway: { value: 0 } };
  mat.onBeforeCompile = (shader: { uniforms: Record<string, { value: number }>; vertexShader: string; fragmentShader: string }) => {
    shader.uniforms["uTime"] = u.uTime;
    shader.uniforms["uWave"] = u.uWave;
    shader.uniforms["uSway"] = u.uSway;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uWave;\nuniform float uSway;\nvarying float vLift;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float ang = atan(position.x, position.z);
        float wv = uWave * max(0.0, sin(ang * 3.0 - uTime * 2.4));
        float sw = uSway * sin(position.x * 0.35 + position.z * 0.27 + uTime * 2.1);
        transformed.y += wv * 0.9 + sw * 0.16;
        vLift = wv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vLift;")
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\n gl_FragColor.rgb *= 1.0 + vLift * 0.5;");
  };
  mat.customProgramCacheKey = () => "crowd-wave";
  return {
    kick(strength) {
      u.uWave.value = Math.max(u.uWave.value, strength);
    },
    update(dt, idleSway) {
      u.uTime.value += dt;
      u.uWave.value = Math.max(0, u.uWave.value - dt * 0.28);
      u.uSway.value = idleSway;
    },
  };
}
