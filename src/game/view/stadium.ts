import * as THREE from "three";
import type { Ground, PitchKey } from "../sim/data";
import { BOWLER_CREASE_Z, BOWLER_STUMPS_Z, CIRCLE_RADIUS, PITCH_LENGTH, PITCH_WIDTH, POPPING_CREASE, RETURN_CREASE_HALF, STRIKER_CREASE_Z, STRIKER_STUMPS_Z } from "../sim/dimensions";
import { Bokeh, Clouds, FloodGlow, Flags, LedBoard, ScoreScreen, patchCrowdWave, type Animated, type CrowdWave } from "./atmosphere";
import type { LevelPack } from "./levels";

const rgb = (c: number[], f = 1) => `rgb(${Math.round((c[0] ?? 0) * f)},${Math.round((c[1] ?? 0) * f)},${Math.round((c[2] ?? 0) * f)})`;
const hex = (s: string | undefined, fallback = 0xffffff) => (s ? new THREE.Color(s).getHex() : fallback);

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  return [c, ctx];
}
// stable noise so the ground looks the same every load
function rand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** Mown stripes in the ground's own pattern. */
function grassTexture(g: Ground, size: number, span: number): THREE.CanvasTexture {
  const [c, x] = canvas(size, size);
  const m = size / span; // pixels per metre
  x.fillStyle = rgb(g.grass);
  x.fillRect(0, 0, size, size);
  x.fillStyle = "rgba(255,255,255,0.11)";
  const cx = size / 2;
  const w = (g.stripe === "wide" ? 9 : 5.5) * m;
  if (g.stripe === "ring") {
    for (let r = span / 2; r > 0; r -= 12) {
      x.beginPath();
      x.arc(cx, cx, r * m, 0, Math.PI * 2);
      x.arc(cx, cx, Math.max(0, r - 6) * m, 0, Math.PI * 2, true);
      x.fill();
    }
  } else if (g.stripe === "fan") {
    for (let i = 0; i < 24; i += 2) {
      x.beginPath();
      x.moveTo(cx, cx);
      x.arc(cx, cx, size, (i / 24) * Math.PI * 2, ((i + 1) / 24) * Math.PI * 2);
      x.fill();
    }
  } else if (g.stripe === "check") {
    for (let i = 0; i * w < size; i++) for (let j = 0; j * w < size; j++) if ((i + j) % 2 === 0) x.fillRect(i * w, j * w, w, w);
  } else {
    x.save();
    x.translate(cx, cx);
    if (g.stripe === "diag") x.rotate(Math.PI / 4);
    for (let i = -Math.ceil(size / w); i * w < size; i += 2) x.fillRect(-size, i * w, size * 2, w);
    x.restore();
  }
  const r = rand(g.cap);
  for (let i = 0; i < size * 6; i++) {
    x.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.04)";
    x.fillRect(r() * size, r() * size, 2, 2);
  }
  // the square: lighter, closely mown
  x.fillStyle = "rgba(214,222,150,0.22)";
  x.fillRect(cx - 13 * m, cx - 14 * m, 26 * m, 28 * m);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

const PITCH_TINT: Record<PitchKey, string> = { ROAD: "#cdbb8c", DRY: "#c9b07c", GREEN: "#a9b47a", BOUNCY: "#c4b78f", SLOW: "#b9a878", TURNER: "#c2a06a", WORN: "#b89a68" };
const PITCH_PLANE_LEN = PITCH_LENGTH + POPPING_CREASE * 2 + 1.2;

/** Pitch strip with creases painted at their real positions and worn patches at the creases. */
function pitchTexture(pitch: PitchKey, size: number, wear: number, dust: boolean): THREE.CanvasTexture {
  const w = Math.max(64, size / 8);
  const [c, x] = canvas(w, size);
  const mx = w / PITCH_WIDTH;
  const mz = size / PITCH_PLANE_LEN;
  x.fillStyle = PITCH_TINT[pitch];
  x.fillRect(0, 0, w, size);
  const r = rand(pitch.length * 977 + 5);
  for (let i = 0; i < 900; i++) {
    x.fillStyle = r() < 0.5 ? "rgba(90,70,40,0.07)" : "rgba(255,250,230,0.07)";
    x.fillRect(r() * w, r() * size, 1 + r() * 2, 2 + r() * 8);
  }
  const zToY = (z: number) => (z + PITCH_PLANE_LEN / 2) * mz;
  const xToX = (px: number) => (px + PITCH_WIDTH / 2) * mx;
  // worn, darker patches where batters stand and bowlers land
  const patch = (px: number, z: number, rx: number, rz: number, a: number) => {
    x.fillStyle = `rgba(98,74,44,${a})`;
    x.beginPath();
    x.ellipse(xToX(px), zToY(z), rx * mx, rz * mz, 0, 0, Math.PI * 2);
    x.fill();
  };
  const a0 = 0.07 + wear * 0.25;
  patch(0, STRIKER_CREASE_Z + 0.2, 0.75, 0.9, a0);
  patch(0, BOWLER_CREASE_Z - 0.2, 0.75, 0.9, a0);
  patch(-0.75, BOWLER_CREASE_Z + 0.6, 0.3, 1.2, a0 * 0.9);
  patch(0.75, BOWLER_CREASE_Z + 0.6, 0.3, 1.2, a0 * 0.7);
  patch(-0.75, STRIKER_CREASE_Z - 0.6, 0.3, 1.2, a0 * 0.7);
  patch(0.75, STRIKER_CREASE_Z - 0.6, 0.3, 1.2, a0 * 0.7);
  for (let i = 0; i < 6 + wear * 30; i++) patch((r() - 0.5) * 1.6, (r() - 0.5) * 12, 0.08 + r() * 0.18, 0.2 + r() * 0.5, 0.04 + wear * 0.2);
  if (dust) {
    // dust scuffed up around both creases and the bowlers' landing areas, and cracks on dry, worn surfaces
    const dr = rand(pitch.length * 131 + 9);
    const dry = pitch === "DRY" || pitch === "TURNER" || pitch === "WORN";
    const zones = [STRIKER_CREASE_Z - 1, BOWLER_CREASE_Z + 1, STRIKER_CREASE_Z - 4.6, BOWLER_CREASE_Z + 4.6];
    for (let i = 0; i < (dry ? 800 : 280); i++) {
      const z = (zones[Math.floor(dr() * zones.length)] ?? 0) + (dr() - 0.5) * 2.6;
      x.fillStyle = `rgba(238,224,192,${0.04 + dr() * (dry ? 0.12 : 0.07)})`;
      x.fillRect(xToX((dr() - 0.5) * 2.2), zToY(z), 1 + dr() * 3, 1 + dr() * 2);
    }
    if (dry || wear > 0.3) {
      x.strokeStyle = "rgba(58,42,24,0.4)";
      x.lineWidth = Math.max(1, mx * 0.012);
      for (let i = 0; i < 10 + wear * 36; i++) {
        let px = xToX((dr() - 0.5) * 1.8);
        let pz = zToY((dr() - 0.5) * 12);
        x.beginPath();
        x.moveTo(px, pz);
        for (let k = 0; k < 4; k++) {
          px += (dr() - 0.5) * mx * 0.12;
          pz += dr() * mz * 0.35;
          x.lineTo(px, pz);
        }
        x.stroke();
      }
    }
  }
  // creases
  x.fillStyle = "rgba(255,255,255,0.93)";
  const lw = Math.max(2, 0.05 * mz);
  for (const sgn of [1, -1]) {
    const stumps = sgn * STRIKER_STUMPS_Z;
    const pop = sgn * STRIKER_CREASE_Z;
    x.fillRect(xToX(-RETURN_CREASE_HALF), zToY(stumps) - lw / 2, RETURN_CREASE_HALF * 2 * mx, lw); // bowling crease
    x.fillRect(0, zToY(pop) - lw / 2, w, lw); // popping crease
    const y0 = zToY(Math.min(pop, stumps + sgn * 1.0));
    const y1 = zToY(Math.max(pop, stumps + sgn * 1.0));
    const tw = Math.max(1.5, 0.05 * mx);
    x.fillRect(xToX(-RETURN_CREASE_HALF) - tw / 2, y0, tw, y1 - y0);
    x.fillRect(xToX(RETURN_CREASE_HALF) - tw / 2, y0, tw, y1 - y0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Stands seen from the middle: rows of seats with a crowd in the home colours. */
function crowdTexture(g: Ground, home: string[]): THREE.CanvasTexture {
  const [c, x] = canvas(512, 128);
  const r = rand(g.cap + 17);
  for (let row = 0; row < 16; row++) {
    const seat = g.seat[row % g.seat.length] ?? [80, 80, 90];
    x.fillStyle = rgb(seat, 0.55);
    x.fillRect(0, row * 8, 512, 8);
    for (let i = 0; i < 128; i++) {
      if (r() > 0.86) continue; // empty seat
      const col = r() < 0.62 ? home[Math.floor(r() * home.length)] : ["#e8d2b8", "#3a3f4c", "#c9ccd6", "#a86f4a"][Math.floor(r() * 4)];
      x.fillStyle = col ?? "#ffffff";
      x.fillRect(i * 4 + r(), row * 8 + 2, 3, 4);
      x.fillStyle = ["#c58c63", "#8a5a3b", "#e0b48f"][Math.floor(r() * 3)] ?? "#c58c63";
      x.fillRect(i * 4 + 0.5 + r(), row * 8, 2, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(14, 1);
  return t;
}

const SKY: Record<Ground["tod"], { top: number; mid: number; low: number; sun: number; hemi: number; ground: number; sunI: number; hemiI: number; sunPos: [number, number, number] }> = {
  DAY: { top: 0x2f7fd6, mid: 0x8fc4f2, low: 0xdcecf7, sun: 0xfff4de, hemi: 0xcfe6ff, ground: 0x5d7a4a, sunI: 3.4, hemiI: 2.6, sunPos: [60, 120, -40] },
  DUSK: { top: 0x25346e, mid: 0xb0688a, low: 0xf6a968, sun: 0xffc48a, hemi: 0xc8b6d6, ground: 0x4c5d48, sunI: 2.9, hemiI: 2.5, sunPos: [-90, 95, -50] },
  NIGHT: { top: 0x05070f, mid: 0x0d1630, low: 0x1b2a4a, sun: 0xeef3ff, hemi: 0x93a6d8, ground: 0x34453a, sunI: 3.1, hemiI: 2.1, sunPos: [50, 110, 40] },
};

export interface Stadium {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  /** drop a footmark or bounce mark on the pitch */
  addMark(x: number, z: number, radius: number, dark: number): void;
  /** crowd, flags, boards and clouds move: call every frame with the frame time and the running time */
  update(dt: number, time: number): void;
  /** the crowd does a wave (a six or a wicket); 1 = full */
  wave(strength: number): void;
  /** the big screen: team, score, overs, target or result */
  setScoreboard(lines: string[]): void;
  dispose(): void;
}

/**
 * One ground built to real scale: outfield with mown stripes, a slightly raised square,
 * the 20.12 m pitch with creases, the 30-yard circle, rope, boards, sight screens,
 * dugouts, tiered stands and floodlight towers. Only the chosen ground is ever built.
 */
export function buildStadium(g: Ground, pitch: PitchKey, wear: number, home: string[], pack: LevelPack, tod: Ground["tod"] = g.tod): Stadium {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(o: T): T => {
    disposables.push(o);
    return o;
  };
  const R = g.rope;
  const sky = SKY[tod];
  const fx = pack.fx;
  const animated: Animated[] = [];
  let crowdWave: CrowdWave | null = null;
  let screen: ScoreScreen | null = null;
  const seg = pack.standSegments;
  const receive = pack.shadow !== "blob";

  // sky dome
  {
    const geo = keep(new THREE.SphereGeometry(900, 24, 12));
    const pos = geo.getAttribute("position");
    const col = new Float32Array(pos.count * 3);
    const top = new THREE.Color(sky.top), mid = new THREE.Color(sky.mid), low = new THREE.Color(sky.low), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const h = Math.max(0, pos.getY(i) / 900);
      if (h < 0.18) c.copy(low).lerp(mid, h / 0.18);
      else c.copy(mid).lerp(top, Math.min(1, (h - 0.18) / 0.5));
      c.toArray(col, i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false })));
    m.renderOrder = -10;
    group.add(m);
  }
  const hemi = new THREE.HemisphereLight(sky.hemi, sky.ground, sky.hemiI);
  const sun = new THREE.DirectionalLight(sky.sun, sky.sunI);
  sun.position.set(...sky.sunPos);
  group.add(hemi, sun, sun.target);
  if (pack.shadow !== "blob") {
    sun.castShadow = true;
    sun.shadow.mapSize.set(pack.shadowSize, pack.shadowSize);
    const cam = sun.shadow.camera;
    const half = pack.shadow === "soft" ? 16 : 34;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
    cam.near = 20; cam.far = 400;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = pack.shadow === "soft" ? 4 : 2;
  }

  // outfield
  const span = (R + 9) * 2;
  const grass = keep(grassTexture(g, pack.grassTexture, span));
  const field = new THREE.Mesh(keep(new THREE.CircleGeometry(R + 9, 72).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ map: grass })));
  field.receiveShadow = receive;
  group.add(field);
  // surround beyond the boards
  const apron = new THREE.Mesh(keep(new THREE.RingGeometry(R + 8.5, R + 850, 48).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ color: 0x3b4048 })));
  apron.position.y = -0.02;
  group.add(apron);

  // the square is raised a few centimetres, the pitch sits on it
  const squareMat = keep(new THREE.MeshLambertMaterial({ color: new THREE.Color(rgb(g.grass, 1.12)) }));
  const square = new THREE.Mesh(keep(new THREE.BoxGeometry(24, 0.03, 27)), squareMat);
  square.position.y = 0.015;
  square.receiveShadow = receive;
  group.add(square);
  const pitchTex = keep(pitchTexture(pitch, pack.pitchTexture, wear, fx.pitchDust));
  const strip = new THREE.Mesh(keep(new THREE.PlaneGeometry(PITCH_WIDTH, PITCH_PLANE_LEN).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ map: pitchTex })));
  strip.position.y = 0.034;
  strip.receiveShadow = receive;
  group.add(strip);

  // 30-yard circle: white discs, two semicircles joined by straight lines
  {
    const dots: [number, number][] = [];
    const stepM = 4.2;
    const nArc = Math.round((Math.PI * CIRCLE_RADIUS) / stepM);
    for (const sgn of [1, -1]) {
      for (let i = 0; i <= nArc; i++) {
        const a = (i / nArc) * Math.PI;
        dots.push([Math.cos(a) * CIRCLE_RADIUS, sgn * (STRIKER_STUMPS_Z + Math.sin(a) * CIRCLE_RADIUS)]);
      }
    }
    for (let z = -STRIKER_STUMPS_Z + stepM; z < STRIKER_STUMPS_Z; z += stepM) dots.push([CIRCLE_RADIUS, z], [-CIRCLE_RADIUS, z]);
    const im = new THREE.InstancedMesh(keep(new THREE.CircleGeometry(0.14, 8).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: 0xffffff })), dots.length);
    const m = new THREE.Matrix4();
    dots.forEach(([dx, dz], i) => im.setMatrixAt(i, m.makeTranslation(dx, 0.02, dz)));
    group.add(im);
  }

  // rope
  const ropeColor = hex(home[0], 0xffffff);
  const rope = new THREE.Mesh(keep(new THREE.TorusGeometry(R, 0.13, 6, Math.max(48, seg * 2)).rotateX(Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ color: 0xf4f4f0 })));
  rope.position.y = 0.11;
  group.add(rope);
  // padded rope cushion all the way round, in the home colours with a pale stripe
  {
    const n = 96;
    const im = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(2.1, 0.42, 0.5)), keep(new THREE.MeshLambertMaterial({ color: 0xffffff })), n);
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    const c2 = new THREE.Color(0xf4f4f0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      o.position.set(Math.sin(a) * (R + 0.4), 0.21, Math.cos(a) * (R + 0.4));
      o.rotation.y = a;
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      im.setColorAt(i, i % 4 === 3 ? c2 : c.set(ropeColor));
    }
    group.add(im);
  }

  // advertising boards all the way round
  const lathe = (pts: [number, number][], mat: THREE.Material) => {
    const geo = keep(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg));
    const m = new THREE.Mesh(geo, mat);
    group.add(m);
    return m;
  };
  const led = new LedBoard(g, fx.ledAnim);
  animated.push(led);
  lathe([[R + 4, 0], [R + 4.15, 1.25]], keep(new THREE.MeshBasicMaterial({ map: led.texture, side: THREE.DoubleSide })));

  // tiered stands with the crowd
  const crowd = keep(crowdTexture(g, home));
  const crowdMat = keep(new THREE.MeshBasicMaterial({ map: crowd, side: THREE.DoubleSide }));
  if (fx.crowdAnim === "wave") crowdWave = patchCrowdWave(crowdMat);
  const wallMat = keep(new THREE.MeshLambertMaterial({ color: hex(g.fas[0]), side: THREE.DoubleSide }));
  const roofMat = keep(new THREE.MeshLambertMaterial({ color: new THREE.Color(rgb(g.roof)), side: THREE.DoubleSide }));
  const base = R + 6;
  let topR = base;
  let topH = 0;
  g.tiers.forEach((t, i) => {
    if (fx.steppedStands) {
      // a staircase of seat rows instead of one slope
      const pts: [number, number][] = [[base + t.r0, t.h0]];
      const rows = Math.max(3, t.rows);
      for (let k = 1; k <= rows; k++) {
        const rPrev = base + t.r0 + ((t.r1 - t.r0) * (k - 1)) / rows;
        const rNext = base + t.r0 + ((t.r1 - t.r0) * k) / rows;
        const h = t.h0 + ((t.h1 - t.h0) * k) / rows;
        pts.push([rPrev, h], [rNext, h]);
      }
      lathe(pts, crowdMat);
    } else lathe([[base + t.r0, t.h0], [base + t.r1, t.h1]], crowdMat);
    // front wall of each tier
    lathe([[base + t.r0, i === 0 ? 0 : t.h0 - 2.2], [base + t.r0, t.h0]], wallMat);
    topR = base + t.r1;
    topH = t.h1;
  });
  lathe([[topR, 0], [topR + 0.5, topH + 2]], wallMat);
  if (g.rf !== "none") {
    const full = g.rf === "full";
    const start = full ? 0 : (g.ra?.[0] ?? 0) - (g.ra?.[1] ?? 1);
    const len = full ? Math.PI * 2 : (g.ra?.[1] ?? 1) * 2;
    const geo = keep(new THREE.LatheGeometry([new THREE.Vector2(topR - 16, topH + 7.5), new THREE.Vector2(topR + 2, topH + 4)], Math.max(12, Math.round((seg * len) / (Math.PI * 2))), start, len));
    group.add(new THREE.Mesh(geo, roofMat));
  }

  // sight screens behind each end
  const screenMat = keep(new THREE.MeshLambertMaterial({ color: 0xeef0f2 }));
  const screenGeo = keep(new THREE.BoxGeometry(15, 8, 0.6));
  for (const sgn of [1, -1]) {
    const s = new THREE.Mesh(screenGeo, screenMat);
    s.position.set(0, 4.6, sgn * (R + 5.4));
    group.add(s);
  }
  // dugouts
  const dugGeo = keep(new THREE.BoxGeometry(9, 2.4, 3));
  const dugMat = keep(new THREE.MeshLambertMaterial({ color: hex(g.fas[1], 0xdddddd) }));
  for (const a of [0.9, -0.9]) {
    const d = new THREE.Mesh(dugGeo, dugMat);
    d.position.set(Math.sin(a + Math.PI / 2) * (R + 5.4), 1.2, Math.cos(a + Math.PI / 2) * (R + 5.4));
    d.rotation.y = a + Math.PI / 2;
    group.add(d);
  }
  // scoreboard and big screen
  {
    const a = g.scr.a;
    let mat: THREE.Material;
    if (fx.scoreboard) {
      screen = new ScoreScreen(g.spons[0] ?? "#ff8a1f");
      mat = keep(new THREE.MeshBasicMaterial({ map: screen.texture }));
    } else mat = keep(new THREE.MeshLambertMaterial({ color: 0x0b0e14, emissive: 0x1a2a44 }));
    const b = new THREE.Mesh(keep(new THREE.BoxGeometry(24, 9, 1.2)), mat);
    b.position.set(Math.sin(a) * (topR - 4), topH + 6, Math.cos(a) * (topR - 4));
    b.lookAt(0, topH * 0.4, 0);
    group.add(b);
  }
  // floodlight towers
  {
    const n = g.tow.a.length;
    const poles = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.5, 0.9, 1, 6)), keep(new THREE.MeshLambertMaterial({ color: 0x8a909c })), n);
    const lamps = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 1, 0.6)), keep(new THREE.MeshBasicMaterial({ color: g.tod === "DAY" ? 0xcfd4dc : 0xfffbe6 })), n);
    const o = new THREE.Object3D();
    const heads: { x: number; y: number; z: number }[] = [];
    g.tow.a.forEach((a, i) => {
      const r = Math.max(topR + 3, R + g.tow.r);
      const h = Math.max(g.tow.h, topH + 12);
      o.position.set(Math.sin(a) * r, h / 2, Math.cos(a) * r);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, h, 1);
      o.updateMatrix();
      poles.setMatrixAt(i, o.matrix);
      o.position.set(Math.sin(a) * (r - 0.6), h + g.tow.ph / 2, Math.cos(a) * (r - 0.6));
      o.rotation.set(0.25, a + Math.PI, 0, "YXZ");
      o.scale.set(g.tow.pw * 1.8, g.tow.ph * 1.5, 1);
      o.updateMatrix();
      lamps.setMatrixAt(i, o.matrix);
      heads.push({ x: Math.sin(a) * (r - 1.2), y: h + g.tow.ph / 2, z: Math.cos(a) * (r - 1.2) });
    });
    group.add(poles, lamps);
    if (fx.floodGlow && tod !== "DAY") {
      const glow = new FloodGlow(heads, g.tow.pw * 9, tod === "NIGHT" ? 0.95 : 0.55);
      group.add(glow.group);
      animated.push(glow);
    }
  }

  // sky and crowd dressing, switched on by the graphics level
  if (fx.clouds > 0) {
    const clouds = new Clouds(fx.clouds, tod, g.cap);
    group.add(clouds.group);
    animated.push(clouds);
  }
  if (fx.bokeh > 0 && tod !== "DAY") {
    const bokeh = new Bokeh(fx.bokeh, topR, topH + 6, g.crowd, g.cap + 3);
    group.add(bokeh.points);
    animated.push(bokeh);
  }
  if (fx.flags > 0) {
    const firstTier = g.tiers[0];
    const flags = new Flags(fx.flags, base + (firstTier?.r1 ?? 14), firstTier?.h1 ?? 8, g.crowd);
    group.add(flags.mesh);
    animated.push(flags);
  }

  // footmarks and bounce marks build up through the match
  const MARKS = 96;
  const marks = new THREE.InstancedMesh(keep(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: 0x4a3a24, transparent: true, opacity: 0.32, depthWrite: false })), MARKS);
  marks.count = 0;
  marks.frustumCulled = false;
  marks.renderOrder = 1;
  group.add(marks);
  let nMarks = 0;
  const mm = new THREE.Matrix4();

  return {
    group,
    sun,
    update(dt, time) {
      for (const a of animated) a.update(dt, time);
      crowdWave?.update(dt, 0.6);
    },
    wave(strength) {
      crowdWave?.kick(strength);
    },
    setScoreboard(lines) {
      screen?.set(lines);
    },
    addMark(x, z, radius, dark) {
      const i = nMarks % MARKS;
      nMarks++;
      mm.makeScale(radius, 1, radius * (1.2 + dark)).setPosition(x, 0.037 + (i % 7) * 0.0004, z);
      marks.setMatrixAt(i, mm);
      marks.count = Math.min(MARKS, nMarks);
      marks.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      animated.forEach((a) => a.dispose());
      screen?.dispose();
      disposables.forEach((d) => d.dispose());
      group.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
    },
  };
}
export { BOWLER_STUMPS_Z };
