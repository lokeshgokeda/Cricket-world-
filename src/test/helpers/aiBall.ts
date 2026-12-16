import { simulateDelivery } from "@/game/sim/ballFlight";
import { AI_TIMING_DIFF, FOOTWORK_REACH, STANCE_OFFSET, decideAiShot } from "@/game/sim/aiBatter";
import { BOWL_STYLES, defaultTarget, makePlayerDelivery, type BowlStyle, type BowlTarget } from "@/game/sim/bowling";
import { PITCHES, type PitchKey } from "@/game/sim/data";
import { planFielding, type FielderSlot } from "@/game/sim/fielding";
import { simulateHit } from "@/game/sim/hitFlight";
import { byeRuns, isWide, rollNoBall } from "@/game/sim/extras";
import { padImpact, lbwDecision } from "@/game/sim/lbw";
import { pitchWearAt } from "@/game/sim/pitchWear";
import { safeRuns } from "@/game/sim/running";
import type { Rnd } from "@/game/sim/rng";
import { MISS_MS, gradeTiming, type Difficulty, type Grade } from "@/game/sim/timing";
import { resolveContact } from "@/game/sim/shot";
import type { BallRecord } from "@/game/sim/session";

export interface AiBallOptions {
  difficulty: Difficulty;
  pitch: PitchKey;
  field: FielderSlot[];
  rope: number;
  style: BowlStyle;
  target: BowlTarget;
  curve: number;
  grade: Grade;
  errMs: number;
  ballsLeft: number | null;
  rrr: number | null;
  wicketsLeft: number;
  legalBalls: number;
  rnd: Rnd;
  side?: 1 | -1;
}
export interface AiBallResult {
  record: BallRecord;
  shot: string | null;
  zone: string | null;
}

/**
 * The bowling innings' one-ball rules, in the order Game.ts runs them: bowl -> AI decides ->
 * contact -> flight -> fielding -> pad / bowled / wide. Used to check the numbers without 3D.
 */
export function playAiBall(o: AiBallOptions): AiBallResult {
  const side = o.side ?? 1;
  const prof = PITCHES[o.pitch];
  const wear = pitchWearAt(o.pitch, o.legalBalls);
  const { spec } = makePlayerDelivery({ style: o.style, target: o.target, curve: o.curve, grade: o.grade, errMs: o.errMs, side, k: prof.k, wear, rnd: o.rnd });
  const noBall = rollNoBall(o.rnd);
  const path = simulateDelivery(spec, { k: prof.k, wear, dew: 0, rnd: o.rnd });
  const d = decideAiShot(path, spec, { difficulty: o.difficulty, side, rnd: o.rnd, field: o.field, rope: o.rope, ballsLeft: o.ballsLeft, rrr: o.rrr, wicketsLeft: o.wicketsLeft });
  const batterX = -STANCE_OFFSET * side + d.footwork * FOOTWORK_REACH;
  if (d.kind === "play" && d.intent && Math.abs(d.errMs) <= MISS_MS) {
    const r = resolveContact({ intent: d.intent, errMs: d.errMs, diff: AI_TIMING_DIFF[o.difficulty], ballX: path.contact.x, ballY: path.contact.y, ballSpeed: path.speedAtContact, stumpsBound: path.hitsStumps, batterX, side, rnd: o.rnd });
    if (r.kind === "hit") {
      if (r.wicket && !noBall) return { record: { runs: 0, boundary: 0, wicket: r.wicket }, shot: d.intent.shot, zone: r.zone };
      const hit = simulateHit({ start: { x: path.contact.x, y: path.contact.y, z: path.contact.z }, speed: r.speed, elevDeg: r.elevDeg, angleDeg: r.angleDeg, side, rope: o.rope, dew: 0, carry: prof.carry });
      const f = planFielding(hit, o.field, !noBall, o.rnd);
      const caught = f.caught && !hit.boundary;
      const boundary = caught ? 0 : f.boundary;
      const bat = caught ? 0 : boundary || safeRuns(f.returnAt);
      return { record: { runs: bat + (noBall ? 1 : 0), boundary, wicket: caught ? "CAUGHT" : null, ...(noBall ? { extra: "no-ball" as const } : {}) }, shot: d.intent.shot, zone: r.zone };
    }
  }
  // not hit: bowled, pad, wide, byes
  const shotOffered = d.kind === "play";
  if (!noBall) {
    const pad = padImpact(path, batterX, side, shotOffered, o.rnd);
    if (pad) {
      const call = lbwDecision(path, pad, side, shotOffered);
      return call.out ? { record: { runs: 0, boundary: 0, wicket: "LBW" }, shot: d.intent?.shot ?? null, zone: "pad" } : { record: { runs: 1, boundary: 0, wicket: null, extra: "leg-bye" }, shot: d.intent?.shot ?? null, zone: "pad" };
    }
    if (path.hitsStumps) return { record: { runs: 0, boundary: 0, wicket: "BOWLED" }, shot: d.intent?.shot ?? null, zone: "bowled" };
  }
  if (noBall) return { record: { runs: 1, boundary: 0, wicket: null, extra: "no-ball" }, shot: null, zone: null };
  if (isWide(path, side, false)) return { record: { runs: 1, boundary: 0, wicket: null, extra: "wide" }, shot: null, zone: "wide" };
  const byes = byeRuns(path, o.rnd);
  return { record: { runs: byes, boundary: byes === 4 ? 4 : 0, wicket: null, ...(byes ? { extra: "bye" as const } : {}) }, shot: null, zone: "missed" };
}

/** A sensible human bowler: mixes styles and aims at a good line, releasing PERFECT / GOOD most of the time. */
export function typicalBowler(rnd: Rnd, ballIndex: number, skill: "novice" | "decent" | "expert"): { style: BowlStyle; target: BowlTarget; curve: number; grade: Grade; errMs: number } {
  const style = BOWL_STYLES[Math.floor(rnd() * BOWL_STYLES.length)]!;
  const t = defaultTarget(style);
  const jitter = skill === "expert" ? 0.12 : skill === "decent" ? 0.3 : 0.55;
  const target = { off: t.off + (rnd() - 0.5) * jitter * 2, length: t.length + (rnd() - 0.5) * jitter * 3 };
  const p = rnd();
  const perfect = skill === "expert" ? 0.65 : skill === "decent" ? 0.4 : 0.2;
  const good = skill === "expert" ? 0.3 : skill === "decent" ? 0.45 : 0.45;
  const grade: Grade = p < perfect ? "PERFECT" : p < perfect + good ? "GOOD" : rnd() < 0.5 ? "EARLY" : "LATE";
  const errMs = grade === "PERFECT" ? (rnd() - 0.5) * 100 : grade === "GOOD" ? (rnd() < 0.5 ? -1 : 1) * (70 + rnd() * 55) : grade === "EARLY" ? -(140 + rnd() * 200) : 140 + rnd() * 200;
  return { style, target, curve: (rnd() - 0.5) * 1.6, grade, errMs };
}
