import { describe, expect, it } from "vitest";
import { Match, MODE_INFO, simulateAiInnings, type MatchConfig } from "@/game/sim/match";
import { Session, isLegalBall } from "@/game/sim/session";
import { pitchWearAt, FULL_WEAR_BALLS } from "@/game/sim/pitchWear";
import { makeRng } from "@/game/sim/rng";

const cfg = (mode: MatchConfig["mode"]): MatchConfig => ({ mode, teams: ["India", "Australia"], pitch: "ROAD", difficulty: "MEDIUM", home: "OFF", seed: 75 });

describe("legal balls and extras", () => {
  it("counts six legal balls as an over but wides and no-balls do not use up a ball", () => {
    const s = new Session();
    for (let i = 0; i < 5; i++) s.record({ runs: 0, boundary: 0, wicket: null });
    s.record({ runs: 1, boundary: 0, wicket: null, extra: "wide" });
    s.record({ runs: 1, boundary: 0, wicket: null, extra: "no-ball" });
    expect(s.oversText).toBe("0.5");
    expect(s.runs).toBe(2);
    s.record({ runs: 1, boundary: 0, wicket: null });
    expect(s.oversText).toBe("1.0");
    expect(s.overLegal).toBe(6);
  });
  it("adds wides and no-ball penalties to the score and keeps byes legal", () => {
    const s = new Session();
    s.record({ runs: 2, boundary: 0, wicket: null, extra: "wide" });
    s.record({ runs: 3, boundary: 0, wicket: null, extra: "no-ball" });
    s.record({ runs: 1, boundary: 0, wicket: null, extra: "bye" });
    s.record({ runs: 2, boundary: 0, wicket: null, extra: "leg-bye" });
    expect(s.runs).toBe(8);
    expect(s.extrasTotal).toBe(8);
    expect(s.balls).toBe(2);
    expect(isLegalBall({ extra: "wide" })).toBe(false);
    expect(isLegalBall({ extra: "bye" })).toBe(true);
  });
});

describe("match formats and results", () => {
  it("ends a Super Over after two wickets even when balls remain", () => {
    const m = new Match(cfg("SUPER_OVER"), makeRng(1));
    m.recordBall({ runs: 0, boundary: 0, wicket: "BOWLED" });
    m.recordBall({ runs: 0, boundary: 0, wicket: "CAUGHT BEHIND" });
    expect(m.inningsOver).toBe(true);
    expect(m.session.balls).toBe(2);
    m.advance();
    expect(m.result).not.toBeNull();
  });
  it("ends a chase as soon as the target is passed", () => {
    const m = new Match(cfg("PVP"), makeRng(2));
    m.recordBall({ runs: 4, boundary: 4, wicket: null });
    for (let i = 1; i < 12; i++) m.recordBall({ runs: 0, boundary: 0, wicket: null });
    m.advance();
    expect(m.target).toBe(5);
    m.recordBall({ runs: 4, boundary: 4, wicket: null });
    m.recordBall({ runs: 2, boundary: 0, wicket: null });
    expect(m.result?.winner).toBe(1);
    expect(m.session.runs).toBe(6);
  });
  it("gives the chasing side the correct target", () => {
    const m = new Match(cfg("CHASE"), makeRng(3));
    expect(m.current).toBe(1);
    expect(m.battingTeam).toBe(0);
    expect(m.target).toBe(m.innings[0]!.runs + 1);
  });
  it("supports two players on one device without simulating either innings", () => {
    const m = new Match(cfg("PVP"), makeRng(4));
    expect(m.userBatting).toBe(true);
    for (let i = 0; i < 12; i++) m.recordBall({ runs: 1, boundary: 0, wicket: null });
    m.advance();
    expect(m.current).toBe(1);
    expect(m.userBatting).toBe(true);
    expect(m.battingTeam).toBe(1);
  });
  it("uses two innings per side and an aggregate target in a Test", () => {
    const m = new Match(cfg("TEST"), makeRng(5));
    expect(m.info.inningsPerSide).toBe(2);
    for (let i = 0; i < 10; i++) m.recordBall({ runs: 10, boundary: 0, wicket: null });
    m.declare();
    m.advance();
    expect(m.current).toBe(2);
    expect(m.battingTeam).toBe(0);
    m.recordBall({ runs: 50, boundary: 0, wicket: null });
    m.declare();
    m.advance();
    expect(m.current).toBe(3);
    expect(m.target).toBe(Math.max(1, m.score(0) - m.score(1) + 1));
  });
  it("Practice remains open after ten wickets and 120 balls", () => {
    const m = new Match(cfg("PRACTICE"), makeRng(6));
    for (let i = 0; i < 120; i++) m.recordBall({ runs: 0, boundary: 0, wicket: i < 10 ? "BOWLED" : null });
    expect(m.inningsOver).toBe(false);
    expect(m.session.balls).toBe(120);
    expect(m.session.wickets).toBe(10);
  });
  it("uses the requested over limits", () => {
    expect(MODE_INFO.QUICK.overs).toBe(2);
    expect(MODE_INFO.T20.overs).toBe(20);
    expect(MODE_INFO.ODI.overs).toBe(50);
    expect(MODE_INFO.TEST.overs).toBeNull();
  });
});

describe("pitch wear", () => {
  it("grows with legal balls and preserves the pitch's starting wear", () => {
    expect(pitchWearAt("ROAD", 0)).toBe(0);
    expect(pitchWearAt("ROAD", FULL_WEAR_BALLS)).toBeCloseTo(0.6, 5);
    expect(pitchWearAt("TURNER", 120)).toBeCloseTo(0.12 + (120 * 1.4) / FULL_WEAR_BALLS, 5);
    expect(pitchWearAt("TURNER", 0)).toBe(0.12);
  });
  it("never exceeds one", () => {
    expect(pitchWearAt("WORN", 100000)).toBe(1);
  });
});

describe("Medium T20 par score", () => {
  it("stays in the V75 150-170 par band on a Road pitch", () => {
    const rnd = makeRng(75);
    let total = 0;
    const games = 400;
    for (let i = 0; i < games; i++) {
      const s = simulateAiInnings(new Session(), { mode: "T20", pitch: "ROAD", difficulty: "MEDIUM", home: "OFF", target: null, maxBalls: 120, maxWickets: 10, rnd });
      total += s.runs;
    }
    expect(total / games).toBeGreaterThanOrEqual(150);
    expect(total / games).toBeLessThanOrEqual(170);
  });
});
