import { describe, expect, it } from "vitest";
import { GROUNDS, PITCHES, PITCH_ORDER, HOME_ADVANTAGE, HOME_CAP, naturalPitch, groundById } from "@/game/sim/data";
import { TIMING_WINDOWS, gradeTiming } from "@/game/sim/timing";
import { chooseDelivery, makeDeliverySpec, type ChooseCtx, type DeliveryType } from "@/game/sim/delivery";
import { simulateDelivery } from "@/game/sim/ballFlight";
import { resolveContact, swipeToShot } from "@/game/sim/shot";
import { simulateHit } from "@/game/sim/hitFlight";
import { catchProbability } from "@/game/sim/fielding";
import { Benchmark, Governor } from "@/game/sim/quality";
import { Session } from "@/game/sim/session";
import { IN_LINE, PAD_Z, crossingAtZ, lbwDecision, lineOf, padImpact } from "@/game/sim/lbw";
import type { DeliveryPath } from "@/game/sim/ballFlight";
import { makeRng } from "@/game/sim/rng";
import { CONTACT_Z, STRIKER_STUMPS_Z } from "@/game/sim/dimensions";

describe("V75 data", () => {
  it("keeps 15 grounds and 7 pitches", () => {
    expect(GROUNDS).toHaveLength(15);
    expect(PITCH_ORDER).toHaveLength(7);
    expect(groundById("wankhede").rope).toBe(58);
    expect(groundById("mcg").rope).toBe(72);
    expect(naturalPitch(groundById("chepauk"))).toBe("TURNER");
    expect(PITCHES.TURNER.k.turn).toBe(1.65);
  });
  it("keeps home advantage small and capped", () => {
    for (const lv of Object.values(HOME_ADVANTAGE)) {
      expect(lv.sr).toBeLessThanOrEqual(HOME_CAP.sr);
      expect(lv.tim).toBeLessThanOrEqual(HOME_CAP.tim);
      expect(lv.cat).toBeLessThanOrEqual(HOME_CAP.cat);
    }
    expect(HOME_ADVANTAGE.NORMAL.sr).toBe(0.06);
  });
});

describe("timing grades", () => {
  it("uses the V75 windows", () => {
    expect(TIMING_WINDOWS).toEqual({ EASY: { perfect: 44, good: 75 }, MEDIUM: { perfect: 35, good: 60 }, HARD: { perfect: 28, good: 48 } });
  });
  it("grades by milliseconds", () => {
    expect(gradeTiming(44, "EASY")).toBe("PERFECT");
    expect(gradeTiming(-45, "EASY")).toBe("GOOD");
    expect(gradeTiming(35, "MEDIUM")).toBe("PERFECT");
    expect(gradeTiming(36, "MEDIUM")).toBe("GOOD");
    expect(gradeTiming(60, "MEDIUM")).toBe("GOOD");
    expect(gradeTiming(61, "MEDIUM")).toBe("LATE");
    expect(gradeTiming(-61, "MEDIUM")).toBe("EARLY");
    expect(gradeTiming(28, "HARD")).toBe("PERFECT");
    expect(gradeTiming(-48, "HARD")).toBe("GOOD");
    expect(gradeTiming(-49, "HARD")).toBe("EARLY");
  });
});

describe("bowling variety", () => {
  it("never bowls more than 3 identical balls in a row", () => {
    const rnd = makeRng(7);
    for (const kind of ["pace", "spinOff", "spinLeg"] as const) {
      const seq: DeliveryType[] = [];
      for (let i = 0; i < 3000; i++) {
        const c: ChooseCtx = { phase: i % 120 < 36 ? "PP" : i % 120 > 96 ? "DEATH" : "MID", pitch: "FLAT", kind, rrr: null, ballsLeft: 60, lastBoundary: false, setBatter: false, batSeq: seq.slice(-6), seq };
        seq.push(chooseDelivery(c, rnd));
      }
      for (let i = 3; i < seq.length; i++) {
        expect(seq[i] === seq[i - 1] && seq[i] === seq[i - 2] && seq[i] === seq[i - 3]).toBe(false);
      }
      expect(new Set(seq).size).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("ball flight", () => {
  const env = (key: keyof typeof PITCHES, seed = 3) => ({ k: PITCHES[key].k, wear: 0, dew: 0, rnd: makeRng(seed) });
  it("pitches on the chosen spot and reaches the batter", () => {
    const rnd = makeRng(11);
    for (const type of ["PACE", "SWING", "OFFSPIN", "LEGSPIN", "YORKER", "BOUNCER", "SLOWER", "WIDEYORK"] as DeliveryType[]) {
      const spec = makeDeliverySpec(type, PITCHES.ROAD.k, 0, 0, 1, rnd);
      const p = simulateDelivery(spec, env("ROAD"));
      expect(p.bounce.z).toBeCloseTo(STRIKER_STUMPS_Z - spec.lengthM, 0);
      if (!spec.isSpin && type !== "SWING") expect(Math.abs(p.atStumps.x - spec.lineX)).toBeLessThan(0.2);
      expect(p.tContact).toBeGreaterThan(0.25);
      expect(p.tContact).toBeLessThan(1.2);
      expect(p.contact.z).toBeCloseTo(CONTACT_Z, 5);
    }
  });
  it("bouncers arrive high and yorkers low", () => {
    const rnd = makeRng(5);
    const b = simulateDelivery(makeDeliverySpec("BOUNCER", PITCHES.BOUNCY.k, 0, 0, 1, rnd), env("BOUNCY"));
    const y = simulateDelivery(makeDeliverySpec("YORKER", PITCHES.ROAD.k, 0, 0, 1, rnd), env("ROAD"));
    expect(b.contact.y).toBeGreaterThan(1.2);
    expect(b.contact.y).toBeLessThan(2.2);
    expect(y.contact.y).toBeLessThan(0.3);
  });
  it("turns more on a Turner than on a Road, and bounces higher on Bouncy than Slow", () => {
    const turn = (key: keyof typeof PITCHES) => {
      let s = 0;
      for (let i = 0; i < 40; i++) {
        const r = makeRng(100 + i);
        const spec = makeDeliverySpec("LEGSPIN", PITCHES[key].k, 0, 0, 1, r);
        const p = simulateDelivery(spec, { k: PITCHES[key].k, wear: 0, dew: 0, rnd: r });
        s += Math.abs(p.atStumps.x - p.bounce.x);
      }
      return s;
    };
    expect(turn("TURNER")).toBeGreaterThan(turn("DRY"));
    expect(turn("DRY")).toBeGreaterThan(turn("ROAD"));
    const height = (key: keyof typeof PITCHES) => {
      const r = makeRng(9);
      const spec = makeDeliverySpec("PACE", PITCHES.ROAD.k, 0, 0, 1, r);
      spec.speed = 38;
      return simulateDelivery(spec, { k: PITCHES[key].k, wear: 0, dew: 0, rnd: r }).contact.y;
    };
    expect(height("BOUNCY")).toBeGreaterThan(height("SLOW"));
  });
  it("skids on faster with dew", () => {
    const mk = (dew: number) => {
      const r = makeRng(21);
      const spec = makeDeliverySpec("PACE", PITCHES.ROAD.k, 0, 0, 1, r);
      return simulateDelivery(spec, { k: PITCHES.ROAD.k, wear: 0, dew, rnd: r }).speedAtContact;
    };
    expect(mk(1)).toBeGreaterThan(mk(0));
  });
});

describe("swipe batting", () => {
  const sw = (dx: number, dy: number, ms = 120) => swipeToShot({ dx, dy, durationMs: ms, minDim: 400 }, false, 1);
  it("maps swipe direction to the shot", () => {
    expect(sw(0, 0).shot).toBe("DEFEND");
    expect(sw(0, -60, 200).shot).toBe("STRAIGHT_DRIVE");
    expect(sw(60, -60, 200).shot).toBe("COVER_DRIVE");
    expect(sw(80, 0, 200).shot).toBe("CUT");
    expect(sw(70, 50, 200).shot).toBe("LATE_CUT");
    expect(sw(-60, -60, 200).shot).toBe("FLICK");
    expect(sw(-80, 0, 200).shot).toBe("SWEEP");
    expect(swipeToShot({ dx: -80, dy: 0, durationMs: 200, minDim: 400 }, true, 1).shot).toBe("PULL");
    expect(sw(0, 80, 200).shot).toBe("DEFEND");
    expect(sw(0, -200, 100).shot).toBe("LOFT");
    expect(sw(0, -200, 100).lofted).toBe(true);
  });
  it("mirrors for a left-hander", () => {
    expect(swipeToShot({ dx: -60, dy: -60, durationMs: 200, minDim: 400 }, false, -1).shot).toBe("COVER_DRIVE");
  });
  it("gives more power to a faster swipe", () => {
    expect(sw(0, -100, 80).power).toBeGreaterThan(sw(0, -100, 300).power);
  });
  it("never gets the batter out on PERFECT or GOOD timing", () => {
    const rnd = makeRng(99);
    const shots = [sw(0, -60, 200), sw(60, -60, 150), sw(80, 0, 150), sw(-60, -60, 150), sw(0, -200, 100), sw(0, 0)];
    for (let i = 0; i < 6000; i++) {
      const intent = shots[i % shots.length]!;
      const r = resolveContact({ intent, errMs: (rnd() - 0.5) * 2 * 60, diff: "MEDIUM", ballX: (rnd() - 0.5) * 1.2, ballY: rnd() * 1.6, ballSpeed: 36, stumpsBound: true, batterX: -0.32, side: 1, rnd });
      if (r.kind === "hit") expect(r.wicket).toBeNull();
    }
  });
  it("can get the batter out on EARLY or LATE swings", () => {
    const rnd = makeRng(4);
    let outs = 0;
    for (let i = 0; i < 2000; i++) {
      const r = resolveContact({ intent: sw(0, -60, 200), errMs: i % 2 ? 120 : -120, diff: "MEDIUM", ballX: 0, ballY: 0.5, ballSpeed: 36, stumpsBound: true, batterX: -0.32, side: 1, rnd });
      if (r.kind === "hit" && r.wicket) outs++;
    }
    expect(outs).toBeGreaterThan(50);
    expect(outs).toBeLessThan(1200);
  });
  it("misses when the swing is far too early or late", () => {
    const r = resolveContact({ intent: sw(0, -60, 200), errMs: 260, diff: "EASY", ballX: 0, ballY: 0.5, ballSpeed: 36, stumpsBound: false, batterX: -0.32, side: 1, rnd: makeRng(1) });
    expect(r.kind).toBe("miss");
  });
});

describe("ball after the bat", () => {
  const base = { start: { x: 0, y: 0.6, z: 9 }, side: 1 as const, rope: 60, dew: 0, carry: 0 };
  it("a big lofted hit clears the rope for six", () => {
    const p = simulateHit({ ...base, speed: 33, elevDeg: 32, angleDeg: 0 });
    expect(p.boundary).toBe(6);
    expect(p.carryM).toBeGreaterThan(69);
  });
  it("a firm ground shot runs away for four", () => {
    const p = simulateHit({ ...base, speed: 30, elevDeg: 4, angleDeg: 60 });
    expect(p.boundary).toBe(4);
  });
  it("a defensive push stays close", () => {
    const p = simulateHit({ ...base, speed: 4, elevDeg: 1, angleDeg: 0 });
    expect(p.boundary).toBe(0);
    expect(p.totalM).toBeLessThan(8);
  });
  it("rolls further on a dewy outfield", () => {
    const dry = simulateHit({ ...base, speed: 16, elevDeg: 3, angleDeg: 90 });
    const wet = simulateHit({ ...base, speed: 16, elevDeg: 3, angleDeg: 90, dew: 1 });
    expect(wet.totalM).toBeGreaterThan(dry.totalM);
  });
});

describe("catch odds", () => {
  it("falls with distance and ball speed, rises with skill, stays in 35-99%", () => {
    expect(catchProbability(0, 15, 0.85)).toBe(0.99);
    expect(catchProbability(8, 20, 0.85)).toBeCloseTo(0.71, 2);
    expect(catchProbability(8, 30, 0.85)).toBeCloseTo(0.61, 2);
    expect(catchProbability(8, 20, 0.95)).toBeGreaterThan(catchProbability(8, 20, 0.75));
    expect(catchProbability(40, 40, 0.7)).toBe(0.35);
  });
});

describe("graphics level rules", () => {
  const run = (b: Benchmark, fps: number, seconds: number) => {
    const dt = 1 / fps;
    for (let t = 0; t < seconds; t += dt) {
      const a = b.feed(dt);
      if (a.type !== "none") return a;
    }
    return { type: "none" } as const;
  };
  it("starts on LOW and stays there on a slow device", () => {
    const b = new Benchmark();
    expect(b.level).toBe(0);
    expect(run(b, 32, 5)).toEqual({ type: "done", level: "LOW", failed: null });
  });
  it("climbs one level at a time while above 50 fps and stops at the highest that holds", () => {
    const b = new Benchmark();
    expect(run(b, 60, 5)).toEqual({ type: "step", to: "MEDIUM" });
    expect(run(b, 58, 5)).toEqual({ type: "step", to: "HIGH" });
    expect(run(b, 41, 5)).toEqual({ type: "done", level: "MEDIUM", failed: "HIGH" });
  });
  it("reaches ULTRA on a fast device", () => {
    const b = new Benchmark();
    run(b, 60, 5); run(b, 60, 5); run(b, 60, 5);
    expect(run(b, 60, 5)).toEqual({ type: "done", level: "ULTRA", failed: null });
  });
  it("drops after 4 s under 24 fps and rises after 20 s above 55 fps", () => {
    const g = new Governor();
    for (let t = 0; t < 3.4; t += 1 / 20) g.feed(1 / 20, 2, 3);
    expect(g.pending).toBe(0);
    for (let t = 0; t < 1.2; t += 1 / 20) g.feed(1 / 20, 2, 3);
    expect(g.pending).toBe(-1);
    expect(g.consume(2)).toBe(1);
    for (let t = 0; t < 19; t += 1 / 60) g.feed(1 / 60, 0, 3);
    expect(g.pending).toBe(0);
    for (let t = 0; t < 2; t += 1 / 60) g.feed(1 / 60, 0, 3);
    expect(g.pending).toBe(1);
    expect(g.consume(0)).toBe(1);
  });
  it("does not climb straight back to a level that just proved too slow", () => {
    const g = new Governor();
    for (let t = 0; t < 5; t += 1 / 20) g.feed(1 / 20, 2, 3);
    expect(g.consume(2)).toBe(1);
    for (let t = 0; t < 30; t += 1 / 60) g.feed(1 / 60, 1, 3);
    expect(g.pending).toBe(0);
  });
});

describe("session", () => {
  it("waits 0.6 s for the next ball and 1.0 s after a wicket", () => {
    const s = new Session();
    expect(s.nextDelay(false)).toBe(0.6);
    expect(s.nextDelay(true)).toBe(1.0);
  });
  it("counts overs", () => {
    const s = new Session();
    for (let i = 0; i < 7; i++) s.record({ runs: 1, boundary: 0, wicket: null });
    expect(s.oversText).toBe("1.1");
    expect(s.over).toEqual(["1"]);
    expect(s.runs).toBe(7);
  });
});

describe("LBW", () => {
  // a straight, full delivery from the real flight maths, then edited to set up each case
  const base = (): DeliveryPath => {
    const r = makeRng(31);
    const spec = makeDeliverySpec("PACE", PITCHES.ROAD.k, 0, 0, 1, r);
    spec.lengthM = 4.5;
    spec.lineX = 0;
    spec.speed = 38;
    return simulateDelivery(spec, { k: PITCHES.ROAD.k, wear: 0, dew: 0, rnd: r });
  };
  const withCase = (pitchX: number, hits: boolean) => {
    const p = base();
    p.bounce.x = pitchX;
    p.hitsStumps = hits;
    return p;
  };
  it("names the line relative to the batter", () => {
    expect(lineOf(0.05, 1)).toBe("IN LINE");
    expect(lineOf(IN_LINE + 0.01, 1)).toBe("OUTSIDE OFF");
    expect(lineOf(-0.3, 1)).toBe("OUTSIDE LEG");
    expect(lineOf(-0.3, -1)).toBe("OUTSIDE OFF");
  });
  it("is out when pitching in line, impact in line and hitting", () => {
    const c = lbwDecision(withCase(0, true), { x: 0.02, t: 0.5 }, 1, true);
    expect(c).toEqual({ pitching: "IN LINE", impact: "IN LINE", wickets: "HITTING", out: true });
  });
  it("is not out when the ball pitched outside leg", () => {
    expect(lbwDecision(withCase(-0.4, true), { x: 0, t: 0.5 }, 1, true).out).toBe(false);
  });
  it("is not out when the ball is missing the stumps", () => {
    expect(lbwDecision(withCase(0, false), { x: 0, t: 0.5 }, 1, true).out).toBe(false);
  });
  it("impact outside off is out only when no shot was offered", () => {
    expect(lbwDecision(withCase(0.3, true), { x: 0.3, t: 0.5 }, 1, true).out).toBe(false);
    expect(lbwDecision(withCase(0.3, true), { x: 0.3, t: 0.5 }, 1, false).out).toBe(true);
  });
  it("a full toss counts as pitching in line", () => {
    const c = lbwDecision(withCase(0, true), { x: 0, t: 0.01 }, 1, true);
    expect(c.pitching).toBe("FULL TOSS");
    expect(c.out).toBe(true);
  });
  it("the ball only hits the pad when it is low and on the batter", () => {
    const p = base();
    const at = { x: 0, y: 0, z: 0 };
    expect(crossingAtZ(p, PAD_Z, at)).toBeGreaterThan(0);
    const never = () => 0.99;
    expect(padImpact(p, at.x, 1, false, never)).not.toBeNull(); // batter standing right on the line
    expect(padImpact(p, at.x - 1.2, 1, true, never)).toBeNull(); // batter well away from the line
    const high = base();
    for (let i = 0; i < high.n; i++) high.pos[i * 3 + 1]! += 1.2;
    expect(padImpact(high, at.x, 1, false, never)).toBeNull(); // too high: body, not pad
  });
});

describe("tracking records", () => {
  it("keeps the pitch map for the current over only and the wagon wheel for the innings", () => {
    const s = new Session();
    for (let i = 0; i < 7; i++) {
      s.track({ x: 0, z: 3, type: "PACE" }, { fromX: 0, fromZ: 9, x: 10 + i, z: -20, runs: 1 });
      s.record({ runs: 1, boundary: 0, wicket: null });
    }
    expect(s.overPitches).toHaveLength(1);
    expect(s.wagon).toHaveLength(7);
  });
});

import { holdReleaseToShot } from "@/game/sim/shot";
import { planFielding, fieldPositions } from "@/game/sim/fielding";
describe("hold and release batting", () => {
  const base = { errMs: 0, ballX: 0, ballShort: false, side: 1 as const, minDim: 400 };
  it("a quick tap defends", () => expect(holdReleaseToShot({ ...base, heldMs: 60 }).shot).toBe("DEFEND"));
  it("holding longer hits harder, a full hold lofts", () => {
    const short = holdReleaseToShot({ ...base, heldMs: 200 });
    const full = holdReleaseToShot({ ...base, heldMs: 1000 });
    expect(full.power).toBeGreaterThan(short.power);
    expect(short.lofted).toBe(false);
    expect(full.lofted).toBe(true);
  });
  it("early release goes leg side, late goes off side", () => {
    expect(holdReleaseToShot({ ...base, heldMs: 400, errMs: -50 }).angleDeg).toBeLessThan(0);
    expect(holdReleaseToShot({ ...base, heldMs: 400, errMs: 50 }).angleDeg).toBeGreaterThan(0);
  });
  it("a drag while holding aims the shot", () => {
    expect(holdReleaseToShot({ ...base, heldMs: 400, errMs: 50, dx: -120, dy: 0 }).angleDeg).toBeLessThan(0);
  });
});
describe("fielding decides ground shots", () => {
  it("a soft push straight to cover is stopped before the rope", () => {
    const hit = simulateHit({ start: { x: 0, y: 0.5, z: CONTACT_Z }, speed: 14, elevDeg: 2, angleDeg: 55, side: 1, rope: 65, dew: 0, carry: 0 });
    const plan = planFielding(hit, fieldPositions(65, 1), true, makeRng(3));
    expect(plan.boundary).toBe(0);
    expect(plan.slot).toBeGreaterThanOrEqual(0);
  });
});

describe("drag up lofts the shot", () => {
  const base = { heldMs: 300, errMs: 0, ballX: 0, ballShort: false, side: 1 as const, minDim: 400 };
  it("a long upward drag is lofted, a short or sideways one is not", () => {
    expect(holdReleaseToShot({ ...base, dx: 0, dy: -120 }).lofted).toBe(true);
    expect(holdReleaseToShot({ ...base, dx: 0, dy: -30 }).lofted).toBe(false);
    expect(holdReleaseToShot({ ...base, dx: 120, dy: 0 }).lofted).toBe(false);
  });
});

