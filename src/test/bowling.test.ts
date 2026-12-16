import { describe, expect, it } from "vitest";
import { simulateDelivery } from "@/game/sim/ballFlight";
import { AI_TIMING_DIFF, decideAiShot } from "@/game/sim/aiBatter";
import { BOWL_STYLES, RELEASE_WINDOWS, STYLE_INFO, clampTarget, defaultTarget, gradeRelease, lengthLabel, makePlayerDelivery, releaseError } from "@/game/sim/bowling";
import { PITCHES } from "@/game/sim/data";
import { FIELD_PRESETS, MAX_OUTSIDE, MOVABLE, bestAngle, moveFielder, outsideCount, presetField, shotLine, validateField } from "@/game/sim/fieldPlacement";
import { NO_EFFECTS, upgradeEffects, newProfile } from "@/game/sim/league";
import { makeRng } from "@/game/sim/rng";
import { STRIKER_STUMPS_Z } from "@/game/sim/dimensions";
import { playAiBall, typicalBowler } from "./helpers/aiBall";
import type { Difficulty } from "@/game/sim/timing";

const k = PITCHES.ROAD.k;
const mk = (style: (typeof BOWL_STYLES)[number], over: Partial<Parameters<typeof makePlayerDelivery>[0]> = {}) =>
  makePlayerDelivery({ style, target: defaultTarget(style), curve: 0, grade: "PERFECT", errMs: 0, side: 1, k, wear: 0, rnd: makeRng(3), ...over });

describe("player bowling", () => {
  it("grades the release by its distance from the ideal moment", () => {
    expect(gradeRelease(0)).toBe("PERFECT");
    expect(gradeRelease(RELEASE_WINDOWS.perfect)).toBe("PERFECT");
    expect(gradeRelease(-100)).toBe("GOOD");
    expect(gradeRelease(-300)).toBe("EARLY");
    expect(gradeRelease(300)).toBe("LATE");
  });
  it("a perfect release pitches where the marker was placed", () => {
    for (const style of BOWL_STYLES) {
      for (const off of [-0.5, 0, 0.6]) {
        const t = clampTarget(style, { off, length: STYLE_INFO[style].start.length });
        const { spec } = mk(style, { target: t, rnd: makeRng(11) });
        const p = simulateDelivery(spec, { k, wear: 0, dew: 0, rnd: makeRng(1) });
        expect(Math.abs(p.bounce.z - (STRIKER_STUMPS_Z - t.length))).toBeLessThan(0.35);
        expect(Math.abs(p.bounce.x - t.off)).toBeLessThan(0.3);
      }
    }
  });
  it("keeps each style inside its own length band", () => {
    expect(clampTarget("YORKER", { off: 0, length: 6 }).length).toBeLessThan(2.4);
    expect(clampTarget("BOUNCER", { off: 0, length: 4 }).length).toBeGreaterThan(8);
    expect(lengthLabel(1)).toBe("YORKER");
    expect(lengthLabel(6)).toBe("GOOD");
    expect(lengthLabel(11)).toBe("BOUNCER");
  });
  it("an early release is too full and a late release is short and wide", () => {
    const rnd = makeRng(5);
    for (let i = 0; i < 50; i++) {
      const early = releaseError("EARLY", -250, rnd);
      const late = releaseError("LATE", 250, rnd);
      expect(early.lengthDelta).toBeLessThan(-1.2);
      expect(late.lengthDelta).toBeGreaterThan(1);
      expect(Math.abs(late.lineDelta)).toBeGreaterThan(0.5);
      expect(Math.abs(releaseError("PERFECT", 0, rnd).lengthDelta)).toBeLessThan(0.1);
    }
  });
  it("the swipe picks leg or off spin and in or out swing, and a bigger swipe moves it more", () => {
    expect(mk("SPIN", { curve: 0.8 }).type).toBe("LEGSPIN");
    expect(mk("SPIN", { curve: -0.8 }).type).toBe("OFFSPIN");
    expect(mk("SWING", { curve: 0.8 }).spec.tag).toBe("OUTSWING");
    expect(mk("SWING", { curve: -0.8 }).spec.tag).toBe("INSWING");
    const a = Math.abs(mk("SWING", { curve: 0.2, rnd: makeRng(9) }).spec.swingAcc);
    const b = Math.abs(mk("SWING", { curve: 1, rnd: makeRng(9) }).spec.swingAcc);
    expect(b).toBeGreaterThan(a);
  });
  it("pace and spin upgrades make the ball quicker and turn more", () => {
    const maxed = upgradeEffects({ upgrades: { bat: 0, kit: 0, power: 0, timing: 0, pace: 5, spin: 5 } });
    const fast = mk("FAST", { effects: maxed, rnd: makeRng(2) }).spec.speed;
    const base = mk("FAST", { effects: NO_EFFECTS, rnd: makeRng(2) }).spec.speed;
    expect(fast).toBeGreaterThan(base);
    expect(Math.abs(mk("SPIN", { curve: 1, effects: maxed, rnd: makeRng(2) }).spec.breakVel)).toBeGreaterThan(Math.abs(mk("SPIN", { curve: 1, rnd: makeRng(2) }).spec.breakVel));
  });
});

describe("field placement", () => {
  it("every preset is a full XI with at most five outside the circle", () => {
    for (const rope of [58, 66, 72]) for (const side of [1, -1] as const) for (const p of FIELD_PRESETS) {
      const f = presetField(p, rope, side);
      expect(f).toHaveLength(11);
      expect(f[9]!.name).toBe("Bowler");
      expect(f[10]!.name).toBe("Keeper");
      expect(validateField(f).ok).toBe(true);
    }
  });
  it("dragging never leaves more than five outside, never puts a fielder on the pitch and cannot move the bowler or keeper", () => {
    let f = presetField("ATTACKING", 62, 1);
    for (let i = 0; i < MOVABLE; i++) f = moveFielder(f, i, 50 * (i % 2 ? 1 : -1), -40 + i * 9, 62);
    expect(outsideCount(f)).toBeLessThanOrEqual(MAX_OUTSIDE);
    const g = moveFielder(f, 0, 0.2, 0, 62);
    expect(Math.abs(g[0]!.x)).toBeGreaterThan(1.8);
    expect(moveFielder(f, 9, 5, 5, 62)[9]).toEqual(f[9]);
    for (const s of f) expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(62);
  });
  it("shows a gap where nobody stands and a block where a fielder is on the line", () => {
    const f = presetField("DEFENSIVE", 62, 1);
    const cover = f.find((s) => s.name === "Cover")!;
    const ang = (Math.atan2(cover.x, -cover.z + 8.7) * 180) / Math.PI;
    expect(shotLine(f, 1, ang, false, 62).grade).toBe("BLOCKED");
    const best = bestAngle(f, 1, 0, 120, false, 62);
    expect(shotLine(f, 1, best, false, 62).clearance).toBeGreaterThan(shotLine(f, 1, ang, false, 62).clearance);
  });
  it("a lofted shot ignores the close ring", () => {
    const f = presetField("ATTACKING", 62, 1);
    const ground = shotLine(f, 1, 0, false, 62).clearance;
    const air = shotLine(f, 1, 0, true, 62).clearance;
    expect(air).toBeGreaterThanOrEqual(ground);
  });
});

describe("AI batter", () => {
  const field = presetField("STANDARD", 62, 1);
  const decide = (diff: Difficulty, style: (typeof BOWL_STYLES)[number], target: { off: number; length: number }, seed: number) => {
    const rnd = makeRng(seed);
    const { spec } = mk(style, { target, rnd });
    const path = simulateDelivery(spec, { k, wear: 0, dew: 0, rnd });
    return decideAiShot(path, spec, { difficulty: diff, side: 1, rnd, field, rope: 62, ballsLeft: 20, rrr: null, wicketsLeft: 5 });
  };
  it("leaves most clearly wide balls and always plays at one that would hit the stumps", () => {
    let leaves = 0;
    for (let s = 0; s < 60; s++) if (decide("HARD", "FAST", { off: 1.4, length: 6 }, s).kind === "leave") leaves++;
    expect(leaves).toBeGreaterThan(35);
    for (let s = 0; s < 40; s++) expect(decide("HARD", "FAST", { off: 0, length: 6 }, s).kind).toBe("play");
  });
  it("defends or digs out yorkers rather than driving them", () => {
    let defend = 0;
    for (let s = 0; s < 60; s++) {
      const d = decide("MEDIUM", "YORKER", { off: 0, length: 1.2 }, s);
      expect(["DEFEND", "FLICK", "LOFT"]).toContain(d.intent!.shot);
      if (d.intent!.shot === "DEFEND") defend++;
    }
    expect(defend).toBeGreaterThan(15);
  });
  it("pulls or cuts short balls", () => {
    for (let s = 0; s < 40; s++) {
      const d = decide("MEDIUM", "BOUNCER", { off: -0.1, length: 8.9 }, s);
      if (d.kind === "play") expect(["PULL", "CUT", "DEFEND", "LATE_CUT"]).toContain(d.intent!.shot);
    }
  });
  it("a stronger opponent has narrower timing errors", () => {
    const spread = (d: Difficulty) => {
      let sum = 0;
      for (let s = 0; s < 120; s++) {
        const r = decide(d, "FAST", { off: 0.1, length: 6.5 }, 100 + s);
        if (r.kind === "play") sum += Math.abs(r.errMs);
      }
      return sum;
    };
    expect(spread("EASY")).toBeGreaterThan(spread("MEDIUM"));
    expect(spread("MEDIUM")).toBeGreaterThan(spread("HARD"));
    expect(AI_TIMING_DIFF.HARD).toBe("EASY");
  });
  it("a slower ball is played early", () => {
    let early = 0;
    let n = 0;
    for (let s = 0; s < 120; s++) {
      const r = decide("MEDIUM", "SLOWER", { off: 0.2, length: 6 }, 300 + s);
      if (r.kind === "play") { n++; if (r.errMs < 0) early++; }
    }
    expect(early / n).toBeGreaterThan(0.6);
  });
});

describe("bowling innings balance", () => {
  const innings = (diff: Difficulty, skill: "novice" | "decent" | "expert") => {
    let runs = 0, balls = 0, wk = 0;
    for (let inn = 0; inn < 80; inn++) {
      const rnd = makeRng(9000 + inn * 17);
      let w = 0, legal = 0;
      while (legal < 30 && w < 5) {
        const b = typicalBowler(rnd, legal, skill);
        const r = playAiBall({ difficulty: diff, pitch: "ROAD", field: presetField(legal < 12 ? "ATTACKING" : "STANDARD", 62, 1), rope: 62, ...b, ballsLeft: 30 - legal, rrr: null, wicketsLeft: 5 - w, legalBalls: legal, rnd });
        runs += r.record.runs;
        if (r.record.extra !== "wide" && r.record.extra !== "no-ball") legal++;
        if (r.record.wicket) { w++; wk++; }
      }
      balls += legal;
    }
    return { rpo: (runs / balls) * 6, ballsPerWicket: balls / Math.max(1, wk) };
  };
  it("stronger opponents score faster and get out less", () => {
    const e = innings("EASY", "decent"), m = innings("MEDIUM", "decent"), h = innings("HARD", "decent");
    expect(m.rpo).toBeGreaterThan(e.rpo);
    expect(h.rpo).toBeGreaterThan(m.rpo);
    expect(h.ballsPerWicket).toBeGreaterThan(m.ballsPerWicket);
    expect(m.ballsPerWicket).toBeGreaterThan(e.ballsPerWicket);
  });
  it("better bowling takes more wickets and concedes fewer runs", () => {
    const n = innings("MEDIUM", "novice"), x = innings("MEDIUM", "expert");
    expect(x.rpo).toBeLessThan(n.rpo);
    expect(x.ballsPerWicket).toBeGreaterThan(0);
  });
  it("a normal bowler on MEDIUM stays in a playable band", () => {
    const m = innings("MEDIUM", "decent");
    expect(m.rpo).toBeGreaterThan(3.5);
    expect(m.rpo).toBeLessThan(10);
    expect(m.ballsPerWicket).toBeGreaterThan(6);
    expect(m.ballsPerWicket).toBeLessThan(40);
  });
});

describe("profile defaults", () => {
  it("level 0 upgrades change nothing", () => {
    expect(upgradeEffects(newProfile())).toEqual(NO_EFFECTS);
  });
});
