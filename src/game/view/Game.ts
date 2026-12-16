import * as THREE from "three";
import { HOME_ADVANTAGE, PITCHES, groundById, resolvePitch, type Ground, type HomeLevel, type PitchChoice, type PitchKey } from "../sim/data";
import { samplePath, simulateDelivery, type DeliveryPath, type Vec3 } from "../sim/ballFlight";
import { chooseDelivery, makeDeliverySpec, pitchKindOf, type DeliverySpec } from "../sim/delivery";
import { lbwDecision, lineOf, padImpact, type LbwCall, type PadImpact } from "../sim/lbw";
import { BALL_RADIUS, STRIKER_CREASE_Z, STRIKER_STUMPS_Z } from "../sim/dimensions";
import { simulateHit, type HitPath } from "../sim/hitFlight";
import { AI_TIMING_DIFF, FOOTWORK_REACH, STANCE_OFFSET, decideAiShot, type AiDecision } from "../sim/aiBatter";
import { STYLE_INFO, clampTarget, defaultTarget, gradeRelease, makePlayerDelivery, type BowlStyle, type BowlTarget } from "../sim/bowling";
import { MOVABLE, moveFielder, presetField, shotLine, suggestPreset, validateField, type FieldPreset } from "../sim/fieldPlacement";
import { planFielding, type FielderSlot, type FieldingPlan } from "../sim/fielding";
import { HAIR_COLORS, NO_EFFECTS, NO_STATS, SKIN_TONES, type KitDef, type Look, type MatchStats, type UpgradeEffects } from "../sim/league";
import { TEAMS } from "../sim/teams";
import { safeRuns } from "../sim/running";
import { byeRuns, isWide, rollNoBall } from "../sim/extras";
import { Match, MODE_INFO, type ModeId } from "../sim/match";
import { pitchWearAt } from "../sim/pitchWear";
import { Benchmark, Governor, QUALITY_LEVELS, levelAt, levelIndex, type QualityLevel, type QualityMode } from "../sim/quality";
import { makeRng, type Rnd } from "../sim/rng";
import { Session, type ExtraType, type WagonShot } from "../sim/session";
import { HOLD_FULL_MS, SHOT_LABEL, dragAim, holdReleaseToShot, resolveContact, swipeToShot, type ContactResult, type ShotId, type ShotIntent, type SwipeInput } from "../sim/shot";
import { DIFFICULTY, MISS_MS, TIMING_WINDOWS, gradeTiming, type Difficulty, type Grade } from "../sim/timing";
import { saveSettings, type Settings } from "../settings";
import { Sfx } from "./audio";
import { HitFlash, SwingTrail, TargetMarker } from "./effects";
import type { AimHud, BowlHud, HudStore, ReviewView } from "../ui/store";
import { CameraRig, type CamCtx, type CamMode } from "./cameras";
import { DELIVERY_COLOR, Tracking } from "./tracking";
import { loadLevelPack, type LevelPack } from "./levels";
import { APPLAUD, BACKLIFT, FIELD_CATCH, FIELD_DIVE, FIELD_PICKUP, FIELD_READY, FIELD_THROW, HELD, HELD_HIGH, KEEPER_CROUCH, KEEPER_TAKE, LEAVE, NON_STRIKER, SHOT_POSES, STANCE, STAND, bowlerPose, celebratePose, keeperDivePose } from "./poses";
import { BallView, Particles, TimingRing, Wickets } from "./props";
import { Figure, PuppetBatch, blendPose, lerpPose, makePose, type FigureLook, type Pose } from "./puppet";
import { buildStadium, type Stadium } from "./stadium";

export const ACCENT = 0xff8a1f;
/** A normal downswing takes this long; the ideal swipe is this far ahead of the ball's arrival. */
export const SWING_LEAD = 0.18;
const ACTION_TIME = 0.5;
const RELEASE_AT = 0.8;
const SURFACE_Y = 0.034;

type Phase = "idle" | "flyin" | "wait" | "bowlAim" | "bowlRun" | "runup" | "flight" | "hit" | "taken" | "pad" | "review" | "replay" | "break";
const FLYIN_SECONDS = 4.5;
interface World {
  stadium: Stadium;
  batch: PuppetBatch;
  batter: Figure;
  nonStriker: Figure;
  bowler: Figure;
  keeper: Figure;
  umpire: Figure;
  wickets: Wickets;
  ball: BallView;
  particles: Particles;
  ring: TimingRing;
  tracking: Tracking;
  /** the nine fielders, in the same order as the field slots */
  fielders: Figure[];
  flash: HitFlash;
  swing: SwingTrail;
  marker: TargetMarker;
}
export interface GameConfig {
  groundId: string;
  pitch: PitchChoice;
  mode?: ModeId;
  teams?: [string, string];
  home?: HomeLevel;
  competitionLabel?: string | null;
  /** Cricket League: 2/5/10 overs */
  overs?: number;
  /** Cricket League: strength of the AI side (the player's own difficulty stays in Settings) */
  opponentDifficulty?: Difficulty;
  seed?: number;
  autoplay?: boolean;
  /** skip the stadium fly-in */
  skipIntro?: boolean;
  /** Cricket League: the user bowls the opposing innings */
  bowling?: boolean;
  /** Cricket League: the opposing side bats first */
  bowlFirst?: boolean;
  /** Cricket League: what the player's upgrades do */
  effects?: UpgradeEffects;
  /** the player's kit and look (Cricket League profile) */
  kit?: KitDef;
  look?: Look;
  playerName?: string;
}

const teamColor = (name: string, fallback = "#2f6df0") => new THREE.Color(TEAMS.find((t) => t.name === name)?.color ?? fallback).getHex();
const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();
/** the angle (radians) a figure must turn to face a point, from its own position */
const faceYaw = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(tx - fx, tz - fz);

const ease = (u: number) => u * u * (3 - 2 * u);
const easeOut = (u: number) => 1 - (1 - u) * (1 - u);

/**
 * The 3D view and match director. It only draws and sequences: every outcome
 * (delivery, timing grade, contact, flight, runs, wicket) comes from src/game/sim.
 */
export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(46, 1, 0.1, 2000);
  private world: World | null = null;
  private pack: LevelPack | null = null;
  private ground: Ground;
  private pitchKey: PitchKey;
  private rnd: Rnd;
  private match: Match;
  private session: Session;
  private raf = 0;
  private running = false;
  private paused = false;
  private disposed = false;
  private lastNow = 0;
  private time = 0;
  private resizeObs: ResizeObserver;
  private width = 1;
  private height = 1;

  // quality
  private levelIdx = 0;
  private bench: Benchmark | null = null;
  private gov = new Governor();
  private switching = false;
  private requested: number | null = null;
  private fpsT = 0;
  private fpsN = 0;
  private fps = 0;

  // ball state
  private phase: Phase = "idle";
  private started = false;
  private nextAt = 0;
  private spec: DeliverySpec | null = null;
  private path: DeliveryPath | null = null;
  private hit: HitPath | null = null;
  private pathBuf = new Float32Array(720 * 3);
  private hitBuf = new Float32Array(900 * 3);
  private tRunup = 0;
  private tRelease = 0;
  private tHit = 0;
  private deadAt = 0;
  private bounced = false;
  private contactDone = false;
  private swingIn: { intent: ShotIntent; errMs: number; t0: number; dur: number } | null = null;
  private swingFrom: Pose = makePose();
  private pending: { runs: number; boundary: 0 | 4 | 6; wicket: string | null; banner: string; sub: string; shown: boolean; extra?: ExtraType } | null = null;
  private take: { t0: number; from: THREE.Vector3; wicket: string | null } | null = null;
  private bowled = false;
  private noBall = false;
  private ballPos = new THREE.Vector3();
  private tmp: Vec3 = { x: 0, y: 0, z: 0 };
  private footwork = 0;
  private bowlerRun = 0;
  private bowlerPoseBuf: Pose = makePose();
  private keeperBlend = 0;
  private keeperPose: Pose = makePose();
  private rig = new CameraRig(this.camera);
  private hitDir = new THREE.Vector3(0, 0, -1);
  private camCtx: CamCtx = { ball: this.ballPos, bowler: new THREE.Vector3(), side: 1, portrait: true, aspect: 0.5, rope: 60, track: false, hitDir: this.hitDir, fly: 0 };
  private camCutAt = 0;
  private camCutMode: "follow" | "chase" | null = null;
  private runupCam = false;
  /** short slow motion on wickets and sixes: wall-clock seconds left and the speed */
  private slowLeft = 0;
  private slowScale = 1;
  private flyT = 0;
  private pad: PadImpact | null = null;
  private padAt = 0;
  /** flight time at which the ball met bat or pad, for Hawk-Eye; -1 if it met neither */
  private impactT = -1;
  private wagonShot: WagonShot | null = null;
  private review: { view: ReviewView; auto: boolean; until: number; call: LbwCall | null } | null = null;
  private reviewAsked = false;
  private v = new THREE.Vector3();
  private key = 1;
  private pointer: { id: number; x: number; y: number; t: number; cx: number; cy: number } | null = null;
  private readyFlag = false;

  // Cricket League: upgrades, sound, the field, the bowling controls and match stats
  private effects: UpgradeEffects = NO_EFFECTS;
  private sfx = new Sfx();
  private fieldSlots: FielderSlot[] = [];
  private fieldPreset: FieldPreset = "STANDARD";
  private fieldMsg = "";
  /** what the computer batter decided for the ball in flight */
  private ai: AiDecision | null = null;
  private aiSwung = false;
  private bowlUi = { style: "FAST" as BowlStyle, target: defaultTarget("FAST"), curve: 0 };
  /** the release timing meter: ideal = when the ball should be let go, tap = when the player tapped */
  private meter: { t0: number; ideal: number; tap: number | null } | null = null;
  private stats: MatchStats = { ...NO_STATS };
  private fieldPlan: FieldingPlan | null = null;
  private fielderPos: { x: number; z: number; run: number }[] = [];
  private fielderBuf: Pose = makePose();
  private celeb: { until: number; kind: "wicket" | "six" | "four" } | null = null;
  private replayPlan: { t0: number; kind: "boundary" | "wicket"; resume: () => void; dur: number } | null = null;
  private hudTick = 0;
  private tod: "DAY" | "DUSK" | "NIGHT";
  private todDirty = false;
  private bowlFrom = -21.25;
  private bowlRelease = { x: 0.62, z: -8.75 };
  private camBatAt = 0;
  private meterHud: BowlHud["meter"] = null;
  private lastRelease: { grade: Grade; note: string } | null = null;
  private roared = false;

  constructor(private host: HTMLElement, private hud: HudStore, private settings: Settings, private cfg: GameConfig) {
    this.ground = groundById(cfg.groundId);
    this.pitchKey = resolvePitch(this.ground, cfg.pitch);
    const seed = cfg.seed ?? (Date.now() & 0xffffff);
    this.rnd = makeRng(seed);
    this.match = new Match({ mode: cfg.mode ?? "PRACTICE", teams: cfg.teams ?? ["India", "Australia"], pitch: this.pitchKey, difficulty: cfg.opponentDifficulty ?? settings.difficulty, home: cfg.home ?? "NORMAL", seed, ...(cfg.overs != null ? { overs: cfg.overs } : {}), ...(cfg.bowling ? { bowling: true } : {}), ...(cfg.bowlFirst ? { bowlFirst: true } : {}) }, makeRng(seed ^ 0x51f15e));
    this.effects = cfg.effects ?? NO_EFFECTS;
    this.tod = settings.tod === "AUTO" ? this.ground.tod : settings.tod;
    this.sfx.setMuted(!settings.sound);
    this.session = this.match.session;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", alpha: false, stencil: false });
    this.renderer.setClearColor(0x0a0f16);
    const el = this.renderer.domElement;
    el.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;user-select:none;-webkit-user-select:none";
    host.appendChild(el);
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);
    el.addEventListener("pointerdown", this.onDown);
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("pointerup", this.onUp);
    el.addEventListener("pointercancel", this.onCancel);
    window.addEventListener("keydown", this.onKey);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.hud.set({ sound: settings.sound, tod: settings.tod, ground: this.ground.name, pitch: PITCHES[this.pitchKey].n, lefty: settings.lefty, difficulty: settings.difficulty, mode: this.match.config.mode, modeName: MODE_INFO[this.match.config.mode].name, competitionLabel: cfg.competitionLabel ?? null, teams: this.match.config.teams, home: this.match.config.home });
    this.pushMatch();
  }

  // ---------- lifecycle ----------
  async init() {
    const s = this.settings;
    const first = s.quality === "AUTO" && !s.benchDone;
    const startLevel: QualityLevel = s.quality === "AUTO" ? (s.benchDone ? s.autoLevel : "LOW") : s.quality;
    await this.applyLevel(levelIndex(startLevel));
    if (this.disposed) return;
    if (first) this.bench = new Benchmark();
    this.pushQuality();
    this.resume();
  }
  private get side(): 1 | -1 {
    return this.settings.lefty ? -1 : 1;
  }
  private async applyLevel(idx: number) {
    this.switching = true;
    this.pushQuality();
    const pack = await loadLevelPack(levelAt(idx));
    if (this.disposed) return;
    this.disposeWorld();
    this.pack = pack;
    this.levelIdx = idx;
    this.renderer.shadowMap.enabled = pack.shadow !== "blob";
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.buildWorld(pack);
    this.resize();
    this.switching = false;
    this.gov.reset();
    this.pushQuality();
  }
  private buildWorld(pack: LevelPack) {
    const g = this.ground;
    const home = g.crowd;
    const wear = PITCHES[this.pitchKey].w0;
    const stadium = buildStadium(g, this.pitchKey, wear, home, pack, this.tod);
    this.scene.add(stadium.group);
    const shadows = pack.shadow !== "blob";
    const batch = new PuppetBatch(16, pack.figureDetail, shadows, !shadows);
    batch.addTo(this.scene);
    const homeKit = new THREE.Color(home[0] ?? "#2f6df0").getHex();
    const awayKit = 0xf2c230;
    const look = this.cfg.look ?? { skin: 2, hair: 0, beard: false };
    const kitDef = this.cfg.kit;
    const trim = new THREE.Color(kitDef?.trim ?? "#ffffff").getHex();
    const pattern = kitDef?.pattern ?? "plain";
    const skin = SKIN_TONES[look.skin] ?? 0xc58c63;
    const hair = HAIR_COLORS[look.hair] ?? 0x171719;
    const mk = (l: FigureLook) => new Figure(batch, l);
    const batter = mk({ kit: homeKit, trousers: homeKit, skin, pads: true, head: 0x1b2a55, bat: true, twoHanded: true, gloves: 0xf4f4f4, height: 0.99, build: 1.05, hair, beard: look.beard, name: this.cfg.playerName ?? "PLAYER", number: 18, trim, pattern });
    const nonStriker = mk({ kit: homeKit, trousers: homeKit, skin: 0x9a6a48, pads: true, head: 0x1b2a55, bat: true, gloves: 0xf4f4f4, height: 0.97, hair: 0x3a2418, trim, pattern });
    const bowler = mk({ kit: awayKit, trousers: awayKit, skin: 0x8a5a3b, head: awayKit, cap: true, height: 1.06, build: 0.96, hair: 0x171719, beard: false, name: "BOWLER", number: 7, trim, pattern });
    const keeper = mk({ kit: awayKit, trousers: awayKit, skin: 0xc58c63, pads: true, head: 0x30343c, gloves: 0xd9482b, height: 0.95, name: "KEEPER", number: 1, trim, pattern });
    const umpire = mk({ kit: 0xe9edf2, trousers: 0x1a1d24, skin: 0xd9a77e, head: 0xf5f5f0, cap: true, height: 0.98, build: 1.1 });
    const fielders: Figure[] = [];
    for (let i = 0; i < MOVABLE; i++) {
      fielders.push(mk({ kit: awayKit, trousers: awayKit, skin: SKIN_TONES[(i * 2 + 1) % SKIN_TONES.length] ?? skin, head: awayKit, cap: true, height: 0.93 + 0.035 * (i % 4), build: 0.94 + 0.05 * (i % 3), hair: HAIR_COLORS[i % HAIR_COLORS.length] ?? hair, beard: i % 3 === 0, trim, pattern }));
    }
    const y = SURFACE_Y;
    nonStriker.position.set(-1.3, y, -STRIKER_CREASE_Z + 0.1);
    nonStriker.pose.set(NON_STRIKER);
    umpire.position.set(0, y, -STRIKER_STUMPS_Z - 1.9);
    umpire.pose.set(STAND);
    keeper.yaw = Math.PI;
    keeper.pose.set(KEEPER_CROUCH);
    batter.pose.set(STANCE);
    bowler.pose.set(STAND);
    fielders.forEach((f) => f.pose.set(FIELD_READY));
    const wickets = new Wickets(pack.figureDetail === 0 ? 6 : 10);
    this.scene.add(wickets.stumps, wickets.bails);
    wickets.stumps.castShadow = shadows;
    wickets.stumps.position.y = wickets.bails.position.y = y;
    const ball = new BallView(pack.ballSegments, !shadows, shadows);
    this.scene.add(ball.group, ball.shadow);
    const particles = new Particles(pack.particles);
    this.scene.add(particles.points);
    const ring = new TimingRing(ACCENT);
    this.scene.add(ring.group);
    const tracking = new Tracking(pack.trail, SURFACE_Y);
    this.scene.add(tracking.group);
    const flash = new HitFlash();
    const swing = new SwingTrail();
    const marker = new TargetMarker(ACCENT);
    this.scene.add(flash.sprite, swing.mesh, marker.group);
    this.world = { stadium, batch, batter, nonStriker, bowler, keeper, umpire, wickets, ball, particles, ring, tracking, fielders, flash, swing, marker };
    this.fielderPos = fielders.map(() => ({ x: 0, z: 0, run: 0 }));
    this.applyRoles();
    this.rebuildField(this.fieldPreset);
    this.placeStatic();
    if (this.bowled) wickets.reset();
    this.bowled = false;
    this.pushScoreboard();
    if (this.phase === "bowlAim" || this.phase === "bowlRun") {
      marker.group.visible = true;
      this.placeMarker();
    }
  }
  /** Kits, skin and names follow who is batting: the player's own team and look always show on the player's figures. */
  private applyRoles() {
    const w = this.world;
    if (!w) return;
    const m = this.match;
    const names = m.config.teams;
    const mine = this.cfg.kit?.primary ? new THREE.Color(this.cfg.kit.primary).getHex() : teamColor(names[0]);
    let theirs = teamColor(names[1]);
    if (theirs === mine) theirs = mine === 0xf2c230 ? 0xffffff : 0xf2c230;
    const userBat = m.battingTeam === 0 || m.config.mode === "PVP";
    const batHex = userBat ? mine : theirs;
    const fieldHex = userBat ? theirs : mine;
    const trimMine = new THREE.Color(this.cfg.kit?.trim ?? "#ffffff").getHex();
    const trimOf = (isMine: boolean) => (isMine ? trimMine : 0xffffff);
    w.batter.setKit(batHex, batHex, shade(batHex, 0.55), trimOf(userBat));
    w.nonStriker.setKit(batHex, batHex, shade(batHex, 0.55), trimOf(userBat));
    w.bowler.setKit(fieldHex, fieldHex, fieldHex, trimOf(!userBat));
    w.keeper.setKit(fieldHex, fieldHex, undefined, trimOf(!userBat));
    w.fielders.forEach((f) => f.setKit(fieldHex, fieldHex, fieldHex, trimOf(!userBat)));
    const look = this.cfg.look ?? { skin: 2, hair: 0, beard: false };
    const seed = this.cfg.seed ?? 75;
    const mineLook = { skin: SKIN_TONES[look.skin] ?? 0xc58c63, hair: HAIR_COLORS[look.hair] ?? 0x171719, beard: look.beard };
    const theirLook = { skin: SKIN_TONES[seed % SKIN_TONES.length] ?? 0x8a5a3b, hair: HAIR_COLORS[(seed >> 3) % HAIR_COLORS.length] ?? 0x171719, beard: ((seed >> 5) & 1) === 1 };
    const b = userBat ? mineLook : theirLook;
    const o = userBat ? theirLook : mineLook;
    w.batter.setLook(b.skin, b.hair, b.beard);
    w.bowler.setLook(o.skin, o.hair, o.beard);
    const short = (n: string) => TEAMS.find((t) => t.name === n)?.short ?? n.slice(0, 3);
    const me = this.cfg.playerName ?? "PLAYER";
    w.batter.setPlate(userBat ? me : short(names[m.battingTeam]), userBat ? 18 : 7, trimOf(userBat));
    w.bowler.setPlate(userBat ? short(names[m.battingTeam === 0 ? 1 : 0]) : me, userBat ? 11 : 18, trimOf(!userBat));
    w.keeper.setPlate(short(names[m.battingTeam === 0 ? 1 : 0]), 1, trimOf(!userBat));
  }
  /** Reset the field to a preset (the player's own field in the bowling innings, the AI's when batting). */
  private rebuildField(preset: FieldPreset) {
    this.fieldPreset = preset;
    this.fieldSlots = presetField(preset, this.ground.rope, this.side);
    this.fieldMsg = validateField(this.fieldSlots).message;
    this.placeFielders();
    this.pushBowlHud();
  }
  private placeFielders() {
    const w = this.world;
    if (!w) return;
    for (let i = 0; i < w.fielders.length; i++) {
      const slot = this.fieldSlots[i];
      const f = w.fielders[i]!;
      if (!slot) continue;
      this.fielderPos[i] = { x: slot.x, z: slot.z, run: 0 };
      f.position.set(slot.x, SURFACE_Y, slot.z);
      f.yaw = faceYaw(slot.x, slot.z, 0, STRIKER_CREASE_Z);
    }
  }
  private disposeWorld() {
    const w = this.world;
    if (!w) return;
    w.stadium.dispose();
    w.batch.dispose();
    w.wickets.dispose();
    w.ball.dispose();
    w.particles.dispose();
    w.ring.dispose();
    w.tracking.dispose();
    w.flash.dispose();
    w.swing.dispose();
    w.marker.dispose();
    this.world = null;
    this.renderer.renderLists.dispose();
  }
  /** Stop drawing: used when the tab is hidden or a full-screen menu is open. */
  setPaused(p: boolean) {
    this.paused = p;
    if (p) this.stop();
    else this.resume();
  }
  private resume() {
    if (this.running || this.paused || this.disposed || document.hidden) return;
    this.running = true;
    this.lastNow = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  private stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
  private onVisibility = () => {
    if (document.hidden) this.stop();
    else this.resume();
  };
  /** Leaving the match: free everything. */
  dispose() {
    this.disposed = true;
    this.stop();
    this.resizeObs.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this.onDown);
    el.removeEventListener("pointermove", this.onMove);
    el.removeEventListener("pointerup", this.onUp);
    el.removeEventListener("pointercancel", this.onCancel);
    window.removeEventListener("keydown", this.onKey);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.sfx.dispose();
    this.disposeWorld();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    el.remove();
  }
  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.width = w;
    this.height = h;
    const pr = Math.min(window.devicePixelRatio || 1, this.pack?.pixelRatio ?? 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    const portrait = h > w;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.camCtx.portrait = portrait;
    this.camCtx.aspect = w / h;
    this.camCtx.rope = this.ground.rope;
    this.camCtx.side = this.side;
  }

  // ---------- options ----------
  start() {
    if (this.started) return;
    this.started = true;
    if (this.bench && !this.bench.done) this.finishBench(this.bench.finishEarly());
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (this.cfg.skipIntro || still) {
      this.phase = "wait";
      this.nextAt = this.time + 0.7;
      this.hud.set({ started: true });
    } else {
      // stadium fly-in; a tap or key skips it
      this.phase = "flyin";
      this.flyT = 0;
      this.rig.cut("flyin");
      this.hud.set({ started: true, flyin: true });
    }
  }
  skipFlyin() {
    if (this.phase !== "flyin") return;
    this.phase = "wait";
    this.nextAt = this.time + 0.4;
    this.rig.cut("batting");
    this.hud.set({ flyin: false });
  }

  // ---------- ball tracking review: Hawk-Eye, pitch map, wagon wheel ----------
  /** Open the review now if between balls, otherwise as soon as this ball is over. Closes it if open. */
  toggleReview() {
    if (this.review) return this.closeReview();
    if (!this.path || !this.started) return;
    if (this.phase === "wait") this.openReview("hawk", false, null);
    else this.reviewAsked = true;
  }
  setReviewView(view: ReviewView) {
    if (!this.review || this.review.call) return;
    this.review.view = view;
    this.applyReview();
  }
  private openReview(view: ReviewView, auto: boolean, call: LbwCall | null) {
    this.phase = "review";
    this.review = { view, auto, until: this.time + 2.8, call };
    this.applyReview();
  }
  private applyReview() {
    const w = this.world;
    const r = this.review;
    const path = this.path;
    const spec = this.spec;
    if (!w || !r || !path || !spec) return;
    w.tracking.hideReview();
    const rows: { label: string; value: string; ok: boolean }[] = [];
    if (r.view === "hawk") {
      w.tracking.showHawk(path, this.impactT, DELIVERY_COLOR[spec.type]);
      this.rig.go("side");
      if (r.call) {
        rows.push({ label: "PITCHING", value: r.call.pitching, ok: r.call.pitching === "OUTSIDE LEG" });
        rows.push({ label: "IMPACT", value: r.call.impact, ok: r.call.impact !== "IN LINE" });
        rows.push({ label: "WICKETS", value: r.call.wickets, ok: r.call.wickets === "MISSING" });
      } else {
        const pitched = path.tBounce >= 0 && (this.impactT < 0 || path.tBounce < this.impactT);
        rows.push({ label: "PITCHING", value: pitched ? lineOf(path.bounce.x, this.side) : "FULL TOSS", ok: true });
        rows.push({ label: "LENGTH", value: `${spec.lengthM.toFixed(1)} m from the stumps`, ok: true });
        rows.push({ label: "WICKETS", value: path.hitsStumps ? "HITTING" : "MISSING", ok: !path.hitsStumps });
      }
    } else if (r.view === "pitch") {
      w.tracking.showPitchMap(this.session.overPitches);
      this.rig.go("pitchmap");
      this.session.overPitches.forEach((m, i) => rows.push({ label: `BALL ${i + 1}`, value: m.type === "WIDEYORK" ? "WIDE YORKER" : m.type === "OFFSPIN" ? "OFF SPIN" : m.type === "LEGSPIN" ? "LEG SPIN" : m.type, ok: true }));
    } else {
      w.tracking.showWagon(this.session.wagon, ACCENT);
      this.rig.go("spider");
      const sh = this.session.wagon;
      rows.push({ label: "SHOTS", value: String(sh.length), ok: true });
      rows.push({ label: "FOURS", value: String(sh.filter((x) => x.runs === 4).length), ok: true });
      rows.push({ label: "SIXES", value: String(sh.filter((x) => x.runs === 6).length), ok: true });
    }
    this.hud.set({ review: { view: r.view, lbw: !!r.call, verdict: r.call ? (r.call.out ? "OUT" : "NOT OUT") : null, rows, tag: spec.tag } });
  }
  closeReview() {
    const r = this.review;
    if (!r) return;
    this.review = null;
    this.world?.tracking.hideReview();
    this.hud.set({ review: null });
    this.rig.cut("batting");
    if (r.call) {
      this.banner(r.call.out ? "LBW" : "NOT OUT", r.call.out ? "Pitching, impact and wickets all against the batter" : r.call.wickets === "MISSING" ? "Missing the stumps" : r.call.pitching === "OUTSIDE LEG" ? "Pitched outside leg" : "Impact outside the line", r.call.out ? "bad" : "plain");
      if (r.call.out) this.finishBall(0, 0, "LBW");
      else this.finishBall(1, 0, null, "leg-bye");
    } else {
      this.phase = "wait";
      this.nextAt = this.time + 0.35;
    }
  }
  setFootwork(v: number) {
    this.footwork = Math.max(-1, Math.min(1, v));
    this.hud.set({ footwork: this.footwork });
  }
  setLefty(lefty: boolean) {
    this.settings.lefty = lefty;
    saveSettings(this.settings);
    this.hud.set({ lefty });
    this.rebuildField(this.fieldPreset);
    this.placeStatic();
    this.resize();
    this.rig.cut(this.rig.mode);
  }
  setDifficulty(d: Settings["difficulty"]) {
    this.settings.difficulty = d;
    saveSettings(this.settings);
    this.hud.set({ difficulty: d });
  }
  /** Pick a level or AUTO. Applied at once between balls, otherwise before the next ball. */
  setQuality(mode: QualityMode) {
    this.settings.quality = mode;
    saveSettings(this.settings);
    this.bench = null;
    const target = mode === "AUTO" ? levelIndex(this.settings.autoLevel) : levelIndex(mode);
    if (target !== this.levelIdx) {
      if (this.phase === "idle" || this.phase === "wait") void this.applyLevel(target);
      else this.requested = target;
    }
    this.pushQuality();
  }
  private pushQuality() {
    const s = this.settings;
    this.hud.set({ quality: { mode: s.quality, level: levelAt(this.levelIdx), fps: Math.round(this.fps), testing: !!this.bench && !this.bench.done, tested: s.benchDone, benchMax: s.benchMax, switching: this.switching } });
  }
  private finishBench(a: ReturnType<Benchmark["feed"]>) {
    if (a.type !== "done") return;
    const s = this.settings;
    s.benchDone = true;
    s.autoLevel = a.level;
    s.benchMax = a.level;
    saveSettings(s);
    this.bench = null;
    if (levelIndex(a.level) !== this.levelIdx) void this.applyLevel(levelIndex(a.level));
    this.pushQuality();
  }

  // ---------- input ----------
  private onDown = (e: PointerEvent) => {
    this.sfx.unlock();
    if (this.match.userBowling) return;
    this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, cx: e.clientX, cy: e.clientY };
  };
  private onMove = (e: PointerEvent) => {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    p.cx = e.clientX;
    p.cy = e.clientY;
  };
  private onCancel = () => {
    this.pointer = null;
    this.clearAim();
  };
  private onUp = (e: PointerEvent) => {
    const p = this.pointer;
    this.pointer = null;
    this.clearAim();
    if (this.phase === "replay") return this.endReplay();
    if (!p || p.id !== e.pointerId) return;
    if (this.phase === "flyin") return this.skipFlyin();
    this.release(e.timeStamp - p.t, e.clientX - p.x, e.clientY - p.y, e.timeStamp);
  };
  private clearAim() {
    if (this.hud.get().aim || this.hud.get().hold) this.hud.set({ aim: null, hold: null });
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.repeat && e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    this.sfx.unlock();
    const k = e.key.toLowerCase();
    if (this.phase === "replay") return this.endReplay();
    if (this.match.userBowling && (this.phase === "bowlAim" || this.phase === "bowlRun")) return this.bowlKey(e, k);
    if (this.match.userBowling) return;
    if (this.phase === "flyin" && (k === " " || k === "enter" || k === "escape")) return this.skipFlyin();
    if (k === "arrowleft") return this.setFootwork(this.footwork - 0.12);
    if (k === "arrowright") return this.setFootwork(this.footwork + 0.12);
    // keys act as swipes: direction by key, Shift for a lofted shot
    const dirs: Record<string, [number, number]> = { w: [0, -1], e: [0.7, -0.7], d: [1, 0], c: [0.8, 0.6], q: [-0.7, -0.7], a: [-1, 0], s: [0, 1], " ": [0, 0] };
    const d = dirs[k];
    if (!d) return;
    e.preventDefault();
    const m = Math.min(this.width, this.height);
    const len = e.shiftKey ? 0.45 : 0.2;
    this.swipe({ dx: d[0] * len * m, dy: d[1] * len * m, durationMs: e.shiftKey ? 150 : 130, minDim: m }, e.timeStamp);
  };
  /** The bat was held for heldMs and let go now: swing, judged at the release. */
  release(heldMs: number, dx = 0, dy = 0, timeStamp?: number) {
    if (this.phase !== "flight" || this.swingIn || this.contactDone || !this.path || !this.spec) return;
    const lag = timeStamp == null ? 0 : Math.max(-0.05, Math.min(0.05, (timeStamp - this.lastNow) / 1000));
    const tf = this.time + lag - this.tRelease;
    const errMs = (tf - (this.path.tContact - SWING_LEAD)) * 1000;
    const intent = holdReleaseToShot({ heldMs, errMs, ballX: this.path.contact.x, ballShort: this.spec.lengthM > 7.5, side: this.side, dx, dy, minDim: Math.min(this.width, this.height) });
    this.playShot(intent, errMs);
  }
  /** True while a finger (or mouse button) holds the bat up. */
  get holding() { return this.pointer != null; }
  /** A finished swipe or tap. timeStamp lets the timing be judged between frames. */
  swipe(sw: SwipeInput, timeStamp?: number) {
    if (this.phase !== "flight" || this.swingIn || this.contactDone || !this.path || !this.spec) return;
    const lag = timeStamp == null ? 0 : Math.max(-0.05, Math.min(0.05, (timeStamp - this.lastNow) / 1000));
    const tf = this.time + lag - this.tRelease;
    const intent = swipeToShot(sw, this.spec.lengthM > 7.5, this.side);
    this.playShot(intent, (tf - (this.path.tContact - SWING_LEAD)) * 1000);
  }
  private playShot(intent: ShotIntent, errMs: number, ai = false) {
    const w = this.world;
    if (!w || !this.path) return;
    const tf = this.time - this.tRelease;
    const hittable = Math.abs(errMs) <= MISS_MS;
    // an early bat waits for the ball, a late bat hurries: contact is always where the ball really is
    const dur = hittable ? Math.max(0.04, Math.min(0.4, this.path.tContact - tf)) : SWING_LEAD;
    this.swingIn = { intent, errMs, t0: this.time, dur };
    this.swingFrom.set(w.batter.pose);
    this.hud.set({ shot: SHOT_LABEL[intent.shot] + (intent.lofted && intent.shot !== "LOFT" ? " (lofted)" : "") });
    w.ring.group.visible = false;
    w.swing.begin();
    if (!ai) {
      const grade = gradeTiming(errMs, this.settings.difficulty, HOME_ADVANTAGE[this.match.config.home].tim + this.effects.timingWindow);
      this.showGrade(grade);
      this.sfx.chime(grade === "PERFECT");
      if (grade === "PERFECT") this.stats = { ...this.stats, perfects: this.stats.perfects + 1 };
    }
  }
  private showGrade(text: string) {
    const w = this.world;
    if (!w) return;
    this.v.copy(w.batter.headWorld).project(this.camera);
    const x = (this.v.x * 0.5 + 0.5) * this.width - this.side * Math.min(110, this.width * 0.24);
    const y = (1 - (this.v.y * 0.5 + 0.5)) * this.height;
    this.hud.set({ grade: { text, x: Math.max(52, Math.min(this.width - 52, x)), y, key: this.key++ } });
  }

  // ---------- ball sequence ----------
  private batterX() {
    return -STANCE_OFFSET * this.side + this.footwork * FOOTWORK_REACH;
  }
  private placeStatic() {
    const w = this.world;
    if (!w) return;
    w.batter.mirror = this.settings.lefty;
    w.batter.yaw = (this.side * Math.PI) / 2;
    w.keeper.position.set(0.25 * this.side, SURFACE_Y, STRIKER_STUMPS_Z + 7.5);
    w.bowler.position.set(0.84, SURFACE_Y, -21);
  }
  private pushMatch() {
    const m = this.match;
    const s = this.session;
    this.hud.set({
      runs: s.runs, wickets: s.wickets, overs: s.oversText, over: [...s.over], extras: s.extrasTotal,
      battingTeam: m.battingTeam, inningsNumber: m.current + 1, target: m.target, ballsLeft: m.ballsLeft,
      requiredRate: m.requiredRate, result: m.result, wear: pitchWearAt(this.pitchKey, m.legalBallsOverall),
      role: m.userBowling ? "bowl" : "bat", stats: this.stats,
    });
    this.pushScoreboard();
  }
  private pushScoreboard() {
    const m = this.match;
    const s = this.session;
    const t = m.config.teams[m.battingTeam];
    this.world?.stadium.setScoreboard([t, `${s.runs}/${s.wickets}`, `${s.oversText} OVERS`, m.target != null ? `TARGET ${m.target}` : ""]);
  }
  private showInningsBreak() {
    const m = this.match;
    this.phase = "break";
    this.hud.set({ inningsBreak: { title: m.config.mode === "PVP" ? `PLAYER ${m.battingTeam + 1} FINISHED` : "INNINGS BREAK", sub: `${m.config.teams[m.battingTeam]} ${m.session.runs}/${m.session.wickets} · ${m.session.oversText} overs` }, canReview: false });
  }
  continueMatch() {
    if (this.match.result) return;
    this.match.advance();
    this.session = this.match.session;
    this.path = null;
    this.hit = null;
    this.spec = null;
    this.review = null;
    this.reviewAsked = false;
    this.world?.tracking.hideReview();
    this.world?.tracking.hideBall();
    this.hud.set({ inningsBreak: null, review: null, canReview: false, banner: null, bowler: null });
    this.applyRoles();
    this.celeb = null;
    this.rebuildField(this.match.userBowling ? "ATTACKING" : "STANDARD");
    this.pushMatch();
    if (this.match.result) {
      this.phase = "break";
      return;
    }
    this.phase = "wait";
    this.nextAt = this.time + 0.8;
    if (this.match.target != null) this.banner(`TARGET ${this.match.target}`, `${this.match.ballsLeft ?? "—"} balls available`, "plain");
  }
  declareInnings() {
    if (!this.match.declare()) return;
    this.pushMatch();
    this.showInningsBreak();
  }
  private beginBall() {
    const w = this.world;
    if (!w) return;
    if (this.match.userBowling) return this.beginBowlAim();
    const s = this.session;
    const prof = PITCHES[this.pitchKey];
    const wear = pitchWearAt(this.pitchKey, this.match.legalBallsOverall);
    const over = Math.floor(s.balls / 6);
    // one fast bowler and one spinner share the overs
    const kind = over % 3 === 2 ? (over % 2 ? "spinOff" : "spinLeg") : "pace";
    const left = this.match.ballsLeft ?? 120;
    const phase = left <= 30 ? "DEATH" : s.balls < (this.match.info.overs === 50 ? 60 : 36) ? "PP" : "MID";
    const type = chooseDelivery({ phase, pitch: pitchKindOf(this.pitchKey), kind, rrr: this.match.requiredRate, ballsLeft: left, lastBoundary: s.lastBoundary, setBatter: s.balls % 6 === 0, batSeq: s.seq.slice(-6), seq: s.seq }, this.rnd);
    s.pushDelivery(type);
    if (this.fieldPreset !== suggestPreset(phase)) this.rebuildField(suggestPreset(phase));
    this.fieldPlan = null;
    this.ai = null;
    this.aiSwung = false;
    this.roared = false;
    this.sfx.ambient(true, this.tension());
    const home = HOME_ADVANTAGE[this.match.config.home];
    const spec = makeDeliverySpec(type, prof.k, wear, DIFFICULTY[this.settings.difficulty].acc * (1 - home.acc), this.side, this.rnd);
    const dew = this.ground.wx === "DEW" ? 0.6 : 0;
    this.spec = spec;
    this.noBall = rollNoBall(this.rnd);
    this.path = simulateDelivery(spec, { k: prof.k, wear, dew, rnd: this.rnd }, this.pathBuf);
    this.hit = null;
    this.swingIn = null;
    this.pending = null;
    this.take = null;
    this.contactDone = false;
    this.bounced = false;
    this.pad = null;
    this.impactT = -1;
    this.wagonShot = null;
    this.camCutMode = null;
    w.tracking.hideBall();
    w.tracking.trail.color = DELIVERY_COLOR[type];
    // bowler run-up camera for the first ball of a fast bowler's over, then back behind the batter
    this.runupCam = s.balls % 6 === 0 && !spec.isSpin;
    this.rig.cut(this.runupCam ? "runup" : "batting");
    if (this.bowled) w.wickets.reset();
    this.bowled = false;
    const runup = spec.isSpin ? 1.15 : 1.9;
    this.tRunup = this.time;
    this.tRelease = this.time + runup;
    this.bowlerRun = 0;
    w.bowler.position.set(spec.releaseX + 0.22, SURFACE_Y, spec.releaseZ - (spec.isSpin ? 4.2 : 12.5));
    w.keeper.position.set(0.25 * this.side, SURFACE_Y, STRIKER_STUMPS_Z + (spec.isSpin ? 1.5 : 7.5));
    w.ball.revs = spec.revs;
    if (spec.isSpin) w.ball.setSpinAxis(0.25, 0.3, spec.type === "OFFSPIN" ? 1 : -1);
    else w.ball.setSpinAxis(-1, 0.12, 0);
    w.ring.group.position.set(this.path.contact.x, Math.max(0.28, this.path.contact.y + SURFACE_Y), this.path.contact.z);
    this.keeperBlend = 0;
    this.phase = "runup";
    this.hud.set({ bowler: null, shot: "" });
  }
  private finishBall(runs: number, boundary: 0 | 4 | 6, wicket: string | null, extra?: ExtraType) {
    const path = this.path;
    const spec = this.spec;
    this.session.track(path && spec && path.tBounce >= 0 ? { x: path.bounce.x, z: path.bounce.z, type: spec.type } : null, this.wagonShot);
    this.wagonShot = null;
    this.camCutMode = null;
    // cut back to the batter; a bowled wicket holds the stump camera until the next ball
    if (wicket !== "BOWLED") this.rig.cut("batting");
    const userBat = this.match.userBatting;
    if (userBat) this.stats = { ...this.stats, fours: this.stats.fours + (boundary === 4 ? 1 : 0), sixes: this.stats.sixes + (boundary === 6 ? 1 : 0) };
    else if (wicket) this.stats = { ...this.stats, wicketsTaken: this.stats.wicketsTaken + 1 };
    this.match.recordBall({ runs, boundary, wicket, ...(extra ? { extra } : {}) });
    // the crowd answers the shot: bigger shot, louder and longer
    const level = wicket ? 0.85 : boundary === 6 ? 1 : boundary === 4 ? 0.6 : runs >= 2 ? 0.3 : runs === 1 ? 0.18 : 0.06;
    if (!this.roared) this.sfx.roar(level);
    if (wicket) {
      this.world?.stadium.wave(0.5);
      this.celeb = { until: this.time + 2.4, kind: "wicket" };
    }
    this.pushMatch();
    this.hud.set({ canReview: !this.match.inningsOver });
    if (wicket && "vibrate" in navigator) navigator.vibrate?.([60, 40, 90]);
    if (this.world) this.world.ring.group.visible = false;
    const after = () => {
      if (this.match.result) {
        this.phase = "break";
        this.hud.set({ inningsBreak: null });
      } else if (this.match.inningsOver) {
        this.showInningsBreak();
      } else {
        this.phase = "wait";
        this.nextAt = this.time + this.session.nextDelay(!!wicket);
      }
    };
    // boundaries and catches are replayed in slow motion from the side
    const m = this.match;
    const kind = !m.result && !m.inningsOver && this.hit ? (boundary && this.hit.boundary ? "boundary" : wicket === "CAUGHT" ? "wicket" : null) : null;
    if (kind && this.startReplay(kind, after)) return;
    after();
  }
  private banner(text: string, sub: string, tone: "good" | "bad" | "plain") {
    // good and bad are from the batter's side; when the player bowls they swap
    if (this.match.userBowling && tone !== "plain") tone = tone === "good" ? "bad" : "good";
    this.hud.set({ banner: { text, sub, tone, key: this.key++ } });
  }
  private startHit(r: Extract<ContactResult, { kind: "hit" }>) {
    const w = this.world;
    if (!w) return;
    // the strike: a flash, the crack of the bat, and slow motion when the timing was perfect
    const sw0 = this.swingIn;
    const gdiff = this.ai ? AI_TIMING_DIFF[this.match.config.difficulty] : this.settings.difficulty;
    const perfect = !!sw0 && gradeTiming(sw0.errMs, gdiff, this.ai ? 0 : HOME_ADVANTAGE[this.match.config.home].tim + this.effects.timingWindow) === "PERFECT";
    const power = Math.min(1, r.speed / 34);
    w.flash.fire(this.ballPos.x, this.ballPos.y, this.ballPos.z, power);
    this.sfx.batHit(power, perfect);
    if (perfect && !this.ai && !r.wicket) {
      this.slowLeft = 0.32;
      this.slowScale = 0.35;
    }
    if (r.wicket === "BOWLED" && !this.noBall) {
      this.sfx.stumps();
      // played on: an inside edge onto the stumps
      w.wickets.breakStriker(this.ballPos.x, 0, 14);
      w.particles.burst(0, 0.4, STRIKER_STUMPS_Z, 10, 0xffe9a8, 2.5, 2);
      this.bowled = true;
      this.rig.cut("stump");
      this.slowLeft = 0.6;
      this.slowScale = 0.3;
      this.banner("BOWLED", "Played on", "bad");
      this.take = { t0: this.time, from: this.ballPos.clone(), wicket: "BOWLED" };
      this.phase = "taken";
      return;
    }
    if (r.wicket === "CAUGHT BEHIND" && !this.noBall) {
      this.slowLeft = 0.45;
      this.slowScale = 0.35;
      this.take = { t0: this.time, from: this.ballPos.clone(), wicket: "CAUGHT BEHIND" };
      this.phase = "taken";
      return;
    }
    const prof = PITCHES[this.pitchKey];
    const hit = simulateHit({ start: { x: this.ballPos.x, y: this.ballPos.y, z: this.ballPos.z }, speed: r.speed, elevDeg: r.elevDeg, angleDeg: r.angleDeg, side: this.side, rope: this.ground.rope, dew: this.ground.wx === "DEW" ? 0.6 : 0, carry: prof.carry }, this.hitBuf);
    this.hit = hit;
    this.tHit = this.time;
    this.phase = "hit";
    const field = planFielding(hit, this.fieldSlots, !this.noBall, this.rnd);
    this.fieldPlan = field;
    const caught = field.caught && !hit.boundary;
    const boundary = caught ? 0 : field.boundary;
    const batRuns = caught ? 0 : boundary || safeRuns(field.returnAt);
    const runs = batRuns + (this.noBall ? 1 : 0);
    const sub = (this.noBall ? "NO BALL · " : "") + (hit.boundary === 6 ? `${Math.round(hit.carryM)} m` : r.zone === "middle" || r.zone === "good" ? SHOT_LABEL[this.swingIn?.intent.shot ?? "DEFEND"] : r.zone.toUpperCase());
    const fielder = this.fieldSlots[field.slot]?.name ?? "the field";
    this.pending = { runs, boundary, wicket: caught ? "CAUGHT" : null, banner: caught ? "CAUGHT" : boundary === 6 ? "SIX" : boundary === 4 ? "FOUR" : this.noBall ? "NO BALL" : "", sub: caught ? `by ${fielder}` : field.dropped && !boundary ? `Dropped by ${fielder}` : sub, shown: false, ...(this.noBall ? { extra: "no-ball" as const } : {}) };
    this.deadAt = caught ? field.at + 0.6 : boundary === 4 ? hit.tRope + 0.7 : boundary === 6 ? hit.tEnd + 0.5 : Math.min(Math.max(hit.tEnd, field.returnAt) + 0.15, 4.5);
    w.ball.revs = 9;
    w.ball.setSpinAxis(Math.cos((r.angleDeg * Math.PI) / 180), 0, Math.sin((r.angleDeg * Math.PI) / 180) * this.side);
    if (r.speed > 24) this.rig.shake = Math.min(0.09, (r.speed - 20) * 0.006);
    // tracking: trail colour, landing ring with arc and distance on lofted hits, wagon wheel record
    w.tracking.trail.reset();
    w.tracking.trail.color = hit.boundary ? ACCENT : 0xffffff;
    this.hitDir.set(hit.stop.x - this.ballPos.x, 0, hit.stop.z - this.ballPos.z);
    if (this.hitDir.lengthSq() < 1e-6) this.hitDir.set(0, 0, -1);
    this.hitDir.normalize();
    const lofted = hit.apex > 4 && hit.carryM > 25;
    if (lofted) w.tracking.showLanding(hit, hit.tFirstBounce, hit.landing.x, hit.landing.y, hit.landing.z, hit.carryM, hit.boundary === 6 ? ACCENT : 0xffffff);
    this.wagonShot = { fromX: this.ballPos.x, fromZ: this.ballPos.z, x: hit.stop.x, z: hit.stop.z, runs: batRuns };
    // cameras: ball-follow for big hits, chase for balls racing to the rope; the strike itself is seen from behind the batter
    this.camCutMode = hit.boundary === 6 || (lofted && hit.carryM > 40) ? "follow" : hit.boundary === 4 || hit.totalM > 45 ? "chase" : null;
    this.camCutAt = this.time + 0.14;
    if (hit.boundary === 6) {
      this.slowLeft = 0.45;
      this.slowScale = 0.3;
    }
  }

  // ---------- bowling: the player's controls ----------
  /** True while the player is bowling the current innings. */
  get bowling(): boolean {
    return this.match.userBowling;
  }
  private tension(): number {
    const m = this.match;
    if (m.requiredRate != null && m.ballsLeft != null) return Math.min(1, Math.max(0.2, m.requiredRate / 14));
    return 0.3;
  }
  private pushBowlHud() {
    if (!this.match.userBowling) {
      if (this.hud.get().bowl) this.hud.set({ bowl: null });
      return;
    }
    const stage = this.phase === "bowlRun" ? "runup" : this.phase === "bowlAim" ? "aim" : "flight";
    this.hud.set({
      bowl: {
        stage, style: this.bowlUi.style, target: { ...this.bowlUi.target }, curve: this.bowlUi.curve, preset: this.fieldPreset, slots: this.fieldSlots, rope: this.ground.rope, fieldMsg: this.fieldMsg,
        meter: stage === "runup" ? this.meterHud : null, last: this.lastRelease, overBalls: this.session.balls % 6,
      },
    });
  }
  private placeMarker() {
    const w = this.world;
    if (!w) return;
    const t = this.bowlUi.target;
    w.marker.place(t.off * this.side, STRIKER_STUMPS_Z - t.length, SURFACE_Y);
  }
  private positionBowlerStart() {
    const w = this.world;
    if (!w) return;
    const spin = STYLE_INFO[this.bowlUi.style].isSpin;
    this.bowlFrom = this.bowlRelease.z - (spin ? 4.2 : 12.5);
    this.bowlRelease.x = spin ? 0.5 : 0.62;
    w.bowler.position.set(this.bowlRelease.x + 0.22, SURFACE_Y, this.bowlFrom);
    w.keeper.position.set(0.25 * this.side, SURFACE_Y, STRIKER_STUMPS_Z + (spin ? 1.5 : 7.5));
  }
  setBowlStyle(style: BowlStyle) {
    if (this.phase !== "bowlAim") return;
    this.bowlUi = { style, target: defaultTarget(style), curve: 0 };
    this.positionBowlerStart();
    this.placeMarker();
    this.sfx.tick();
    this.pushBowlHud();
  }
  setBowlTarget(target: BowlTarget) {
    if (this.phase !== "bowlAim") return;
    this.bowlUi.target = clampTarget(this.bowlUi.style, target);
    this.placeMarker();
    this.pushBowlHud();
  }
  setBowlCurve(curve: number) {
    if (this.phase !== "bowlAim") return;
    this.bowlUi.curve = Math.max(-1, Math.min(1, curve));
    this.pushBowlHud();
  }
  setFieldPreset(preset: FieldPreset) {
    if (this.phase !== "bowlAim" && this.phase !== "wait") return;
    this.sfx.tick();
    this.rebuildField(preset);
  }
  /** Drag a fielder to a spot (world metres). The rules (five outside the circle, none on the pitch) are applied here. */
  moveFielder(index: number, x: number, z: number) {
    if (this.phase !== "bowlAim") return;
    this.fieldSlots = moveFielder(this.fieldSlots, index, x, z, this.ground.rope);
    this.fieldMsg = validateField(this.fieldSlots).message;
    this.placeFielders();
    this.pushBowlHud();
  }
  /** Start the run-up: the release meter starts running. */
  startBowl() {
    if (this.phase !== "bowlAim" || !this.world) return;
    const spin = STYLE_INFO[this.bowlUi.style].isSpin;
    const run = spin ? 1.15 : 1.9;
    this.tRunup = this.time;
    this.tRelease = this.time + run;
    this.bowlerRun = 0;
    this.meter = { t0: this.time, ideal: this.tRelease, tap: null };
    this.meterHud = { startedAt: performance.now(), seconds: run + 0.25, idealAt: run };
    this.lastRelease = null;
    this.world.marker.group.visible = true;
    this.phase = "bowlRun";
    this.sfx.tick(true);
    this.pushBowlHud();
  }
  /** Tap on the release meter. */
  tapRelease() {
    const m = this.meter;
    if (this.phase !== "bowlRun" || !m || m.tap != null) return;
    m.tap = this.time;
    this.sfx.tick(true);
  }
  private bowlKey(e: KeyboardEvent, k: string) {
    if (k === " " || k === "enter") {
      e.preventDefault();
      if (this.phase === "bowlAim") this.startBowl();
      else this.tapRelease();
      return;
    }
    if (this.phase !== "bowlAim") return;
    const styles: BowlStyle[] = ["FAST", "SWING", "SPIN", "YORKER", "BOUNCER", "SLOWER"];
    const n = Number(k);
    if (n >= 1 && n <= 6) {
      e.preventDefault();
      return this.setBowlStyle(styles[n - 1]!);
    }
    const t = this.bowlUi.target;
    if (k === "arrowleft") this.setBowlTarget({ ...t, off: t.off - 0.1 });
    else if (k === "arrowright") this.setBowlTarget({ ...t, off: t.off + 0.1 });
    else if (k === "arrowup") this.setBowlTarget({ ...t, length: t.length + 0.4 });
    else if (k === "arrowdown") this.setBowlTarget({ ...t, length: t.length - 0.4 });
    else if (k === "q") this.setBowlCurve(this.bowlUi.curve - 0.2);
    else if (k === "e") this.setBowlCurve(this.bowlUi.curve + 0.2);
    else return;
    e.preventDefault();
  }
  private beginBowlAim() {
    const w = this.world;
    if (!w) return;
    this.camBatAt = 0;
    this.bowlUi.target = clampTarget(this.bowlUi.style, this.bowlUi.target);
    this.hit = null;
    this.swingIn = null;
    this.pending = null;
    this.take = null;
    this.contactDone = false;
    this.bounced = false;
    this.pad = null;
    this.impactT = -1;
    this.wagonShot = null;
    this.camCutMode = null;
    this.ai = null;
    this.aiSwung = false;
    this.fieldPlan = null;
    this.roared = false;
    this.footwork = 0;
    this.meter = null;
    w.tracking.hideBall();
    if (this.bowled) w.wickets.reset();
    this.bowled = false;
    w.ring.group.visible = false;
    this.positionBowlerStart();
    w.marker.group.visible = true;
    this.placeMarker();
    this.rig.cut("runup");
    this.phase = "bowlAim";
    this.hud.set({ bowler: null, shot: "" });
    this.sfx.ambient(true, this.tension());
    this.pushBowlHud();
  }
  /** The ball is let go: grade the release, build the delivery from what the player chose, and let the computer batter decide. */
  private launchBowl() {
    const w = this.world;
    const m = this.meter;
    if (!w || !m) return;
    const t = this.time;
    const errMs = m.tap == null ? 320 : (m.tap - m.ideal) * 1000;
    const grade = gradeRelease(errMs);
    const prof = PITCHES[this.pitchKey];
    const wear = pitchWearAt(this.pitchKey, this.match.legalBallsOverall);
    const { spec, error } = makePlayerDelivery({ style: this.bowlUi.style, target: this.bowlUi.target, curve: this.bowlUi.curve, grade, errMs, side: this.side, k: prof.k, wear, effects: this.effects, rnd: this.rnd });
    this.session.pushDelivery(spec.type);
    this.spec = spec;
    this.noBall = rollNoBall(this.rnd);
    const dew = this.ground.wx === "DEW" ? 0.6 : 0;
    const path = simulateDelivery(spec, { k: prof.k, wear, dew, rnd: this.rnd }, this.pathBuf);
    this.path = path;
    const mt = this.match;
    this.ai = decideAiShot(path, spec, { difficulty: mt.config.difficulty, side: this.side, rnd: this.rnd, field: this.fieldSlots, rope: this.ground.rope, ballsLeft: mt.ballsLeft, rrr: mt.requiredRate, wicketsLeft: mt.info.wickets - this.session.wickets });
    this.aiSwung = false;
    this.footwork = this.ai.footwork;
    this.hit = null;
    this.swingIn = null;
    this.pending = null;
    this.take = null;
    this.contactDone = false;
    this.bounced = false;
    this.pad = null;
    this.impactT = -1;
    this.wagonShot = null;
    this.camCutMode = null;
    this.fieldPlan = null;
    this.roared = false;
    w.tracking.hideBall();
    w.tracking.trail.color = DELIVERY_COLOR[spec.type];
    w.ball.revs = spec.revs;
    if (spec.isSpin) w.ball.setSpinAxis(0.25, 0.3, spec.type === "OFFSPIN" ? 1 : -1);
    else w.ball.setSpinAxis(-1, 0.12, 0);
    w.marker.group.visible = false;
    if (path.tBounce >= 0) w.tracking.showBounce(path.bounce.x, path.bounce.z, DELIVERY_COLOR[spec.type]);
    this.keeperBlend = 0;
    this.tRelease = t;
    this.camBatAt = t + 0.4;
    this.phase = "flight";
    if (grade === "PERFECT") this.stats = { ...this.stats, perfects: this.stats.perfects + 1 };
    this.lastRelease = { grade, note: error.note };
    this.meter = null;
    this.sfx.whoosh(spec.speed / 36);
    this.sfx.chime(grade === "PERFECT");
    this.hud.set({ bowler: { tag: spec.tag, kph: Math.round(spec.speed * 3.6) }, grade: { text: grade, x: this.width / 2, y: this.height * 0.3, key: this.key++ }, stats: this.stats });
    this.pushBowlHud();
  }

  // ---------- time of day and sound ----------
  setTimeOfDay(tod: Settings["tod"]) {
    this.settings.tod = tod;
    saveSettings(this.settings);
    this.tod = tod === "AUTO" ? this.ground.tod : tod;
    this.todDirty = true;
    this.hud.set({ tod });
    if (this.phase === "idle" || this.phase === "wait" || this.phase === "bowlAim") {
      this.todDirty = false;
      void this.applyLevel(this.levelIdx);
    }
  }
  setSound(on: boolean) {
    this.settings.sound = on;
    saveSettings(this.settings);
    this.sfx.setMuted(!on);
    if (on) this.sfx.unlock();
    this.hud.set({ sound: on });
  }

  // ---------- replay ----------
  /** A slow-motion replay of the last boundary or catch from a side-on camera. Returns false if there is nothing to show. */
  private startReplay(kind: "boundary" | "wicket", resume: () => void): boolean {
    const w = this.world;
    const hit = this.hit;
    if (!w || !hit) return false;
    const end = kind === "boundary" ? hit.tRope + 0.5 : (this.fieldPlan?.at ?? hit.tEnd) + 0.5;
    const dur = Math.max(1.6, Math.min(3.6, end / 0.5));
    this.replayPlan = { t0: this.time, kind, resume, dur };
    this.phase = "replay";
    this.slowLeft = 0;
    this.hud.set({ replay: true, banner: null });
    w.tracking.trail.reset();
    w.tracking.hideReview();
    this.rig.cut("replay");
    return true;
  }
  private endReplay() {
    const r = this.replayPlan;
    if (!r) return;
    this.replayPlan = null;
    this.hud.set({ replay: false });
    this.world?.tracking.trail.reset();
    this.rig.cut("batting");
    r.resume();
  }

  // ---------- batting: the aim arrow and the power ring ----------
  private updateAim() {
    const w = this.world;
    const p = this.pointer;
    if (!w || !p || this.phase !== "flight" || this.swingIn || this.match.userBowling) return;
    if ((this.hudTick++ & 1) !== 0) return;
    const held = Math.max(0, this.lastNow - p.t);
    this.v.set(w.batter.position.x, 1.0, w.batter.position.z).project(this.camera);
    const x = (this.v.x * 0.5 + 0.5) * this.width;
    const y = (1 - (this.v.y * 0.5 + 0.5)) * this.height;
    const dx = p.cx - p.x;
    const dy = p.cy - p.y;
    const a = dragAim(dx, dy, this.side, Math.min(this.width, this.height));
    const lofted = a.lofted || held >= 900;
    let aim: AimHud | null = null;
    if (a.aiming) {
      const line = shotLine(this.fieldSlots, this.side, a.angleDeg, lofted, this.ground.rope);
      aim = { x, y, dx, dy, angleDeg: a.angleDeg, lofted, grade: line.grade, blocker: line.blocker };
    }
    this.hud.set({ aim, hold: { x, y, p: Math.min(1, held / HOLD_FULL_MS) } });
  }

  // ---------- the fielders ----------
  private updateFielders(dt: number) {
    const w = this.world;
    if (!w) return;
    const t = this.time;
    const th = this.phase === "hit" ? t - this.tHit : -1;
    const plan = this.fieldPlan;
    const wicketCeleb = !!this.celeb && this.celeb.kind === "wicket" && t < this.celeb.until;
    for (let i = 0; i < w.fielders.length; i++) {
      const slot = this.fieldSlots[i];
      const f = w.fielders[i]!;
      const fp = this.fielderPos[i];
      if (!slot || !fp) continue;
      let state: "ready" | "run" | "dive" | "pickup" | "catch" | "throw" = "ready";
      let faceX = 0;
      let faceZ = STRIKER_CREASE_Z;
      if (plan && plan.slot === i && th >= 0) {
        const tgtX = plan.caught ? plan.x : plan.collectX;
        const tgtZ = plan.caught ? plan.z : plan.collectZ;
        const tArr = plan.caught ? plan.at : plan.collectAt;
        const u = Math.max(0, Math.min(1, (th - 0.3) / Math.max(0.15, tArr - 0.3)));
        fp.x = slot.x + (tgtX - slot.x) * u;
        fp.z = slot.z + (tgtZ - slot.z) * u;
        faceX = tgtX;
        faceZ = tgtZ;
        if (th < 0.3) state = "ready";
        else if (u < 1) state = plan.dive && u > 0.8 ? "dive" : "run";
        else if (plan.caught) state = "catch";
        else if (th < tArr + 0.28) state = plan.dive ? "dive" : "pickup";
        else if (th < tArr + 0.7) {
          state = "throw";
          faceX = 0;
          faceZ = STRIKER_STUMPS_Z;
        } else state = "ready";
      } else {
        const k = 1 - Math.exp(-3 * dt);
        fp.x += (slot.x - fp.x) * k;
        fp.z += (slot.z - fp.z) * k;
        if (th >= 0) {
          faceX = this.ballPos.x;
          faceZ = this.ballPos.z;
        }
      }
      f.position.set(fp.x, SURFACE_Y, fp.z);
      const want = faceYaw(fp.x, fp.z, faceX, faceZ);
      let d = want - f.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      f.yaw += d * (1 - Math.exp(-9 * dt));
      if (wicketCeleb) {
        celebratePose(this.fielderBuf, t, i % 3 === 0 ? 0 : 1, i * 0.7);
        blendPose(f.pose, this.fielderBuf, 12, dt);
      } else if (state === "run") {
        fp.run += dt * 11;
        bowlerPose(this.fielderBuf, fp.run, 0, false);
        blendPose(f.pose, this.fielderBuf, 14, dt);
      } else {
        const target = state === "dive" ? FIELD_DIVE : state === "pickup" ? FIELD_PICKUP : state === "catch" ? FIELD_CATCH : state === "throw" ? FIELD_THROW : FIELD_READY;
        blendPose(f.pose, target, state === "dive" ? 16 : 9, dt);
      }
      f.update();
    }
  }

  private update(dt: number) {
    const w = this.world;
    if (!w) return;
    const t = this.time;
    const path = this.path;
    const spec = this.spec;
    // --- sequence ---
    if (this.phase === "flyin") {
      this.flyT += dt / FLYIN_SECONDS;
      if (this.flyT >= 1) this.skipFlyin();
    }
    if (this.phase === "review" && this.review) {
      if (this.review.view === "hawk") w.tracking.updateHawk(this.camera.position);
      if (this.review.auto && t >= this.review.until) this.closeReview();
    }
    if (this.phase === "wait" && t >= this.nextAt && this.reviewAsked && path) {
      this.reviewAsked = false;
      this.openReview("hawk", false, null);
      return;
    }
    if (this.phase === "wait" && t >= this.nextAt && !this.switching) {
      // graphics level only ever changes here, between balls
      let target = this.requested;
      this.requested = null;
      if (target == null && this.settings.quality === "AUTO" && this.settings.benchDone) {
        const n = this.gov.consume(this.levelIdx);
        if (n !== this.levelIdx) {
          target = n;
          this.settings.autoLevel = levelAt(n);
          saveSettings(this.settings);
        }
      }
      const forced = this.todDirty;
      this.todDirty = false;
      if (target == null && forced) target = this.levelIdx;
      if (target != null && (target !== this.levelIdx || forced)) void this.applyLevel(target).then(() => this.beginBall());
      else this.beginBall();
      return;
    }
    if (this.phase === "bowlRun" && this.meter) {
      // the player's own run-up: the meter is running and the ball is let go at the ideal moment or when they tap
      const spin = STYLE_INFO[this.bowlUi.style].isSpin;
      const total = this.meter.ideal - this.tRunup;
      const u = (t - this.tRunup) / total;
      const actionStart = this.meter.ideal - ACTION_TIME * RELEASE_AT;
      const action = t < actionStart ? 0 : (t - actionStart) / ACTION_TIME;
      this.bowlerRun += dt * (spin ? 8 : 12.5);
      w.bowler.position.z = this.bowlFrom + (this.bowlRelease.z - 0.1 - this.bowlFrom) * Math.min(1, u);
      bowlerPose(this.bowlerPoseBuf, this.bowlerRun, action, spin);
      w.bowler.pose.set(this.bowlerPoseBuf);
      if (t >= this.meter.ideal && (this.meter.tap != null || t >= this.meter.ideal + 0.25)) this.launchBowl();
    } else if (this.phase === "runup" && path && spec) {
      const total = this.tRelease - this.tRunup;
      const u = (t - this.tRunup) / total;
      const actionStart = this.tRelease - ACTION_TIME * RELEASE_AT;
      const action = t < actionStart ? 0 : (t - actionStart) / ACTION_TIME;
      this.bowlerRun += dt * (spec.isSpin ? 8 : 12.5);
      const from = spec.releaseZ - (spec.isSpin ? 4.2 : 12.5);
      w.bowler.position.z = from + (spec.releaseZ - 0.1 - from) * Math.min(1, u);
      bowlerPose(this.bowlerPoseBuf, this.bowlerRun, action, spec.isSpin);
      w.bowler.pose.set(this.bowlerPoseBuf);
      if (this.runupCam && t >= this.tRelease - 1.0) {
        this.runupCam = false;
        this.rig.cut("batting");
      }
      if (t >= this.tRelease) {
        this.phase = "flight";
        w.ring.group.visible = true;
        if (path.tBounce >= 0) w.tracking.showBounce(path.bounce.x, path.bounce.z, DELIVERY_COLOR[spec.type]);
        this.hud.set({ bowler: { tag: spec.tag, kph: Math.round(spec.speed * 3.6) } });
      }
    } else if (spec && (this.phase === "flight" || this.phase === "hit" || this.phase === "taken" || this.phase === "pad")) {
      // follow-through, then stand
      const action = RELEASE_AT + (t - this.tRelease) / ACTION_TIME;
      if (action < 1.6) {
        this.bowlerRun += dt * 9 * Math.max(0, 1.6 - action);
        w.bowler.position.z += dt * 5 * Math.max(0, 1.5 - action);
        bowlerPose(this.bowlerPoseBuf, this.bowlerRun, Math.min(1, action), spec.isSpin);
        w.bowler.pose.set(this.bowlerPoseBuf);
      } else lerpPose(w.bowler.pose, w.bowler.pose, STAND, 1 - Math.exp(-6 * dt));
    } else {
      lerpPose(w.bowler.pose, w.bowler.pose, STAND, 1 - Math.exp(-6 * dt));
    }

    // --- ball ---
    if (this.phase === "idle" || this.phase === "wait") {
      if (!this.started || this.phase === "idle") this.ballPos.copy(w.bowler.handRWorld);
    } else if (this.phase === "runup" || this.phase === "bowlRun" || this.phase === "bowlAim") {
      this.ballPos.copy(w.bowler.handRWorld);
    } else if (this.phase === "flight" && path && spec) {
      const tf = t - this.tRelease;
      const tp = this.bowled ? path.tStumps + (tf - path.tStumps) * 0.3 : tf;
      samplePath(path, tp, this.tmp);
      this.ballPos.set(this.tmp.x, this.tmp.y + SURFACE_Y, this.tmp.z);
      if (!this.bounced && path.tBounce > 0 && tf >= path.tBounce) {
        this.bounced = true;
        const dusty = /TURNER|DRY|WORN/.test(this.pitchKey);
        w.particles.burst(path.bounce.x, SURFACE_Y + 0.03, path.bounce.z, dusty ? 9 : 5, dusty ? 0xcdb48a : 0xb9b39a, 1.3, 1.2);
        w.stadium.addMark(path.bounce.x, path.bounce.z, 0.05, dusty ? 0.4 : 0);
        this.sfx.thud(0.15);
      }
      if (path.tBounce >= 0) w.tracking.updateBounce(tf / path.tBounce);
      const ideal = path.tContact - SWING_LEAD;
      const ai = this.ai;
      if (ai && !this.aiSwung && ai.kind === "play" && ai.intent && !this.swingIn && tf >= ideal + ai.errMs / 1000) {
        this.aiSwung = true;
        this.playShot(ai.intent, ai.errMs, true);
      }
      if (this.camBatAt > 0 && t >= this.camBatAt) {
        this.camBatAt = 0;
        this.rig.cut("batting");
      }
      const autoplay = this.cfg.autoplay && !ai;
      if (autoplay && !this.swingIn && tf >= ideal) this.autoSwing();
      if (!this.swingIn && !this.ai) w.ring.update(this.camera, ideal - tf, ideal, TIMING_WINDOWS[this.settings.difficulty].good / 1000, ACCENT);
      if (!this.contactDone && tf >= path.tContact) {
        this.contactDone = true;
        w.ring.group.visible = false;
        const sw = this.swingIn;
        if (sw && Math.abs(sw.errMs) <= MISS_MS) {
          const home = HOME_ADVANTAGE[this.match.config.home];
          const fx = this.effects;
          // the computer batter is judged on its own windows; the player's upgrades only help the player
          const r = resolveContact({ intent: sw.intent, errMs: sw.errMs, diff: this.ai ? AI_TIMING_DIFF[this.match.config.difficulty] : this.settings.difficulty, ballX: path.contact.x, ballY: path.contact.y, ballSpeed: path.speedAtContact, stumpsBound: path.hitsStumps, batterX: this.batterX(), side: this.side, rnd: this.rnd, ...(this.ai ? {} : { homeTim: home.tim + fx.timingWindow, homeMis: Math.min(0.9, home.mis + fx.mishitCut), sweet: fx.sweetSpot, powerMul: fx.hitPower }) });
          if (r.kind === "hit") {
            this.impactT = path.tContact;
            this.startHit(r);
          }
        }
        // past the bat: it may strike the pad; a no-ball cannot produce LBW
        if (this.phase === "flight" && !this.noBall) this.pad = padImpact(path, this.batterX(), this.side, !!sw, this.rnd);
      }
      if (this.phase === "flight" && this.pad && tf >= this.pad.t) {
        this.impactT = this.pad.t;
        this.padAt = t;
        this.ballPos.set(this.pad.x, this.pad.y + SURFACE_Y, this.pad.z);
        w.particles.burst(this.pad.x, this.pad.y, this.pad.z, 4, 0xffffff, 1.2, 0.8);
        this.sfx.thud(0.7);
        this.phase = "pad";
      }
      if (this.phase === "flight") {
        if (!this.bowled && !this.noBall && path.hitsStumps && tf >= path.tStumps) {
          this.bowled = true;
          this.sfx.stumps();
          w.wickets.breakStriker(path.atStumps.x, path.vxAtContact, path.speedAtContact);
          w.particles.burst(path.atStumps.x, 0.5, STRIKER_STUMPS_Z, 12, 0xffe9a8, 3, 2.4);
          this.rig.shake = 0.05;
          this.rig.cut("stump");
          this.slowLeft = 0.7;
          this.slowScale = 0.3;
          this.banner("BOWLED", spec.tag, "bad");
          this.deadAt = t + 0.5;
        }
        if (this.bowled) {
          if (t >= this.deadAt) this.finishBall(0, 0, "BOWLED");
        } else if (this.ballPos.z >= w.keeper.position.z - 0.4 || tf >= path.tEnd) {
          // through to the keeper: illegal deliveries and byes are team extras
          this.sfx.thud(0.4);
          if (this.noBall) {
            this.banner("NO BALL", "One-run penalty · the ball is re-bowled", "plain");
            this.finishBall(1, 0, null, "no-ball");
          } else if (isWide(path, this.side, false)) {
            this.banner("WIDE", "One-run penalty · the ball is re-bowled", "plain");
            this.finishBall(1, 0, null, "wide");
          } else {
            const byes = byeRuns(path, this.rnd);
            if (byes) this.banner(byes === 4 ? "FOUR BYES" : "BYE", "Bat and keeper beaten", "plain");
            this.finishBall(byes, byes === 4 ? 4 : 0, null, byes ? "bye" : undefined);
          }
        }
      }
    } else if (this.phase === "hit" && this.hit) {
      const th = t - this.tHit;
      samplePath(this.hit, th, this.tmp);
      this.ballPos.set(this.tmp.x, this.tmp.y + (Math.hypot(this.tmp.x, this.tmp.z) < 12 ? SURFACE_Y : 0), this.tmp.z);
      const p = this.pending;
      if (p && !p.shown && p.wicket && th >= this.deadAt - 0.6) {
        p.shown = true;
        this.banner(p.banner, p.sub, "bad");
      }
      if (p && !p.shown && p.boundary && th >= this.hit.tRope) {
        p.shown = true;
        this.banner(p.banner, p.sub, "good");
        w.particles.burst(this.ballPos.x, 0.3, this.ballPos.z, 14, ACCENT, 3.5, 3);
        w.stadium.wave(p.boundary === 6 ? 1 : 0.55);
        this.sfx.roar(p.boundary === 6 ? 1 : 0.6);
        this.roared = true;
        this.celeb = { until: t + 2.2, kind: p.boundary === 6 ? "six" : "four" };
        if ("vibrate" in navigator) navigator.vibrate?.(p.boundary === 6 ? [40, 30, 80] : 50);
      }
      if (p && th >= this.deadAt) {
        if (!p.boundary && !p.wicket) this.banner(p.runs === 0 ? "NO RUN" : `${p.runs} RUN${p.runs > 1 ? "S" : ""}`, p.sub, "plain");
        this.finishBall(p.runs, p.boundary, p.wicket, p.extra);
      }
      if (this.camCutMode && t >= this.camCutAt) {
        if (this.camCutMode === "follow") this.rig.followFrom(this.hitDir.z > 0.25);
        else this.rig.cut("chase");
        this.camCutMode = null;
      }
      if (this.hit.tFirstBounce > 0) w.tracking.updateLanding(th / this.hit.tFirstBounce, this.camera.position);
    } else if (this.phase === "replay" && this.replayPlan && this.hit) {
      // slow-motion replay of the last boundary or catch: the same flight, at half speed
      const rp = this.replayPlan;
      samplePath(this.hit, Math.min((t - rp.t0) * 0.5, this.hit.tEnd), this.tmp);
      this.ballPos.set(this.tmp.x, this.tmp.y + (Math.hypot(this.tmp.x, this.tmp.z) < 12 ? SURFACE_Y : 0), this.tmp.z);
      w.tracking.trail.push(this.ballPos, this.camera.position);
      if (t - rp.t0 >= rp.dur) this.endReplay();
    } else if (this.phase === "pad" && this.pad && path) {
      // dead off the pad: it drops at the batter's feet, then Hawk-Eye decides
      const u = Math.min(1, (t - this.padAt) / 0.35);
      this.ballPos.set(this.pad.x + 0.25 * u * this.side, SURFACE_Y + BALL_RADIUS + (this.pad.y - BALL_RADIUS) * (1 - u) ** 2, this.pad.z - 0.5 * u);
      if (u >= 1) this.openReview("hawk", true, lbwDecision(path, this.pad, this.side, !!this.swingIn));
    } else if (this.phase === "taken" && this.take) {
      const u = Math.min(1, (t - this.take.t0) / 0.24);
      if (this.take.wicket === "CAUGHT BEHIND") {
        this.v.copy(w.keeper.position).setY(0.85);
        this.v.z -= 0.35;
        this.ballPos.lerpVectors(this.take.from, this.v, u);
        if (u >= 1) {
          this.banner("CAUGHT BEHIND", "Outside edge", "bad");
          this.finishBall(0, 0, "CAUGHT BEHIND");
        }
      } else {
        this.v.set(this.take.from.x * 0.3, 0.3, STRIKER_STUMPS_Z + 0.3);
        this.ballPos.lerpVectors(this.take.from, this.v, u);
        if (t - this.take.t0 > 0.5) this.finishBall(0, 0, "BOWLED");
      }
    }
    if (this.phase === "flight" || this.phase === "hit") w.tracking.trail.push(this.ballPos, this.camera.position);
    const inAir = this.ballPos.y > 0.2;
    w.ball.update(dt, this.ballPos.x, this.ballPos.y, this.ballPos.z, Math.hypot(this.ballPos.x, this.ballPos.z) < 12 ? SURFACE_Y : 0);
    w.ball.shadow.visible = this.pack?.shadow === "blob" && (inAir || this.phase !== "runup");

    // --- batter ---
    if (this.phase !== "flight" && (this.hud.get().aim || this.hud.get().hold)) this.clearAim();
    this.updateAim();
    w.batter.position.set(this.batterX(), SURFACE_Y, STRIKER_CREASE_Z + 0.26);
    const sw = this.swingIn;
    if (sw) {
      const poses = SHOT_POSES[sw.intent.shot];
      const u = (t - sw.t0) / sw.dur;
      if (u < 1) lerpPose(w.batter.pose, this.swingFrom, poses.contact, ease(Math.max(0, u)));
      else lerpPose(w.batter.pose, poses.contact, poses.follow, easeOut(Math.min(1, (t - sw.t0 - sw.dur) / 0.22)));
      if (this.phase === "wait" && t - sw.t0 > sw.dur + 0.45) this.swingIn = null;
    } else if (this.phase === "flight" && !this.contactDone) {
      // the bat holder: while the finger is down the bat is lifted high and held, ready to come down on release
      const target = this.ai ? (this.ai.kind === "leave" ? LEAVE : BACKLIFT) : this.pointer ? (this.lastNow - this.pointer.t > 650 ? HELD_HIGH : HELD) : BACKLIFT;
      blendPose(w.batter.pose, target, 14, dt);
    } else {
      lerpPose(w.batter.pose, w.batter.pose, STANCE, 1 - Math.exp(-7 * dt));
    }

    // --- keeper ---
    const past = this.phase === "flight" && this.ballPos.z > STRIKER_CREASE_Z;
    const taking = past || (this.phase === "taken" && this.take?.wicket === "CAUGHT BEHIND");
    this.keeperBlend += ((taking ? 1 : 0) - this.keeperBlend) * (1 - Math.exp(-10 * dt));
    if (taking) w.keeper.position.x += (this.ballPos.x - w.keeper.position.x) * (1 - Math.exp(-8 * dt));
    lerpPose(this.keeperPose, KEEPER_CROUCH, KEEPER_TAKE, this.keeperBlend);
    w.keeper.pose.set(this.keeperPose);
    if (this.phase === "taken" && this.take?.wicket === "CAUGHT BEHIND") {
      // a wide snick: the keeper dives (local x is flipped by his half turn)
      const dx = this.take.from.x - 0.25 * this.side;
      if (Math.abs(dx) > 0.7) {
        keeperDivePose(this.keeperPose, dx > 0 ? -1 : 1, (t - this.take.t0) / 0.24);
        w.keeper.pose.set(this.keeperPose);
      }
    }
    if (taking && this.phase === "flight") {
      // gloves go to the ball
      const y = Math.max(0.3, Math.min(1.9, this.ballPos.y)) / 0.95;
      w.keeper.pose[13] = y;
      w.keeper.pose[16] = y;
    }

    // --- celebrations ---
    const cel = this.celeb && t < this.celeb.until ? this.celeb : null;
    if (cel && cel.kind === "wicket") {
      celebratePose(this.fielderBuf, t, 0, 0.3);
      blendPose(w.bowler.pose, this.fielderBuf, 12, dt);
      celebratePose(this.fielderBuf, t, 1, 1.1);
      blendPose(w.keeper.pose, this.fielderBuf, 12, dt);
    }
    if (cel && cel.kind !== "wicket" && (this.phase === "wait" || this.phase === "bowlAim")) {
      celebratePose(this.fielderBuf, t, cel.kind === "six" ? 2 : 1);
      blendPose(w.batter.pose, this.fielderBuf, 8, dt);
      blendPose(w.nonStriker.pose, APPLAUD, 8, dt);
    } else blendPose(w.nonStriker.pose, NON_STRIKER, 6, dt);

    w.batter.update();
    w.nonStriker.update();
    w.bowler.update();
    w.keeper.update();
    w.umpire.update();
    this.updateFielders(dt);
    w.batch.commit();
    // bat swing trail, hit flash, crowd and the target ring
    const swn = this.swingIn;
    const live = !!swn && t - swn.t0 < swn.dur + 0.1;
    if (live) w.swing.push(w.batter.batTipWorld);
    w.swing.update(dt, this.camera.position, live);
    w.flash.update(dt);
    w.marker.update(t);
    w.stadium.update(dt, t);
    w.wickets.update(dt);
    w.particles.update(dt);

    // --- cameras ---
    this.camCtx.bowler.copy(w.bowler.position);
    this.camCtx.track = this.phase === "hit";
    this.camCtx.fly = this.flyT;
    this.camCtx.side = this.side;
    this.rig.update(dt, this.camCtx);
  }
  private autoSwing() {
    const r = this.rnd;
    const dirs: [number, number][] = [[0, -1], [0.7, -0.7], [1, 0], [-0.7, -0.7], [-1, 0], [0, -1]];
    const d = dirs[Math.floor(r() * dirs.length)] ?? [0, -1];
    const loft = r() < 0.35;
    const m = Math.min(this.width, this.height);
    const len = loft ? 0.45 : 0.2;
    const intent = swipeToShot({ dx: d[0] * len * m, dy: d[1] * len * m, durationMs: 120, minDim: m }, (this.spec?.lengthM ?? 0) > 7.5, this.side);
    this.playShot(intent, (r() - 0.5) * 150);
  }

  private frame = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const wall = (now - this.lastNow) / 1000;
    this.lastNow = now;
    if (wall <= 0 || wall > 0.5) return; // came back from a pause
    let dt = Math.min(wall, 0.05);
    if (this.slowLeft > 0) {
      this.slowLeft -= wall;
      dt *= this.slowScale;
    }
    if (this.switching || !this.world) return;
    this.time += dt;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    if (!this.readyFlag) {
      this.readyFlag = true;
      this.host.dataset["sceneReady"] = "1";
      this.hud.set({ ready: true });
    }
    // frame rate: speed test on first launch, then the in-play governor
    this.fpsT += wall;
    this.fpsN++;
    if (this.fpsT >= 0.5) {
      this.fps = this.fpsN / this.fpsT;
      this.fpsT = 0;
      this.fpsN = 0;
      this.pushQuality();
    }
    if (this.bench) {
      const a = this.bench.feed(wall);
      if (a.type === "step") void this.applyLevel(levelIndex(a.to));
      else if (a.type === "done") this.finishBench(a);
    } else if (this.started && this.settings.quality === "AUTO") {
      this.gov.feed(wall, this.levelIdx, QUALITY_LEVELS.length - 1);
    }
  };

  /** Dev and test hooks. */
  debug() {
    return {
      state: () => ({ phase: this.phase, contact: this.path ? { x: +this.path.contact.x.toFixed(2), y: +this.path.contact.y.toFixed(2), hits: this.path.hitsStumps } : null, slow: this.slowLeft > 0, banner: this.hud.get().banner?.text ?? null, cam: this.rig.mode, review: this.review?.view ?? null, time: this.time, level: levelAt(this.levelIdx), fps: this.fps, runs: this.session.runs, wickets: this.session.wickets, balls: this.session.balls, extras: this.session.extrasTotal, mode: this.match.config.mode, innings: this.match.current + 1, target: this.match.target, result: this.match.result, noBall: this.noBall, delivery: this.spec?.tag ?? null, calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, ball: this.ballPos.toArray().map((n) => +n.toFixed(2)), untilIdeal: this.path && this.phase === "flight" ? this.path.tContact - SWING_LEAD - (this.time - this.tRelease) : null, holding: this.holding }),
      /** advance the game without waiting for real frames */
      sim: (seconds: number) => {
        for (let t = 0; t < seconds; t += 1 / 60) {
          this.time += 1 / 60;
          if (!this.switching && this.world) this.update(1 / 60);
        }
        if (this.world) this.renderer.render(this.scene, this.camera);
      },
      shot: (shot: ShotId, errMs = 0, power = 0.8, lofted = false, angleDeg = 0) => {
        if (this.phase !== "flight" || this.swingIn) return false;
        this.playShot({ shot, power, lofted, angleDeg }, errMs);
        return true;
      },
      setLevel: (l: QualityLevel) => this.applyLevel(levelIndex(l)),
      camera: (x: number, y: number, z: number, lx = 0, ly = 0.9, lz = STRIKER_CREASE_Z) => this.rig.fix(x, y, z, lx, ly, lz),
      cam: (mode: CamMode) => this.rig.cut(mode),
      footwork: (v: number) => this.setFootwork(v),
      review: (view: ReviewView) => {
        if (!this.review) this.toggleReview();
        this.setReviewView(view);
      },
      closeReview: () => this.closeReview(),
      bowl: {
        style: (st: BowlStyle) => this.setBowlStyle(st),
        target: (off: number, length: number) => this.setBowlTarget({ off, length }),
        curve: (c: number) => this.setBowlCurve(c),
        start: () => this.startBowl(),
        tap: () => this.tapRelease(),
        field: (p: FieldPreset) => this.setFieldPreset(p),
      },
      next: () => this.continueMatch(),
      declare: () => this.declareInnings(),
      info: () => this.renderer.info,
    };
  }
}
