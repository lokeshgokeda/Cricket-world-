import { describe, expect, it } from "vitest";
import { KITS, MAX_UPGRADE_LEVEL, activeKit, newProfile, parseProfile, performanceBonus, sumRewards, unlockedKits, upgradeEffects } from "@/game/sim/league";
import { Match, type MatchConfig } from "@/game/sim/match";
import { makeRng } from "@/game/sim/rng";
import { resolveContact, type ShotIntent } from "@/game/sim/shot";

const cfg = (over: Partial<MatchConfig> = {}): MatchConfig => ({ mode: "LEAGUE", teams: ["India", "Australia"], pitch: "ROAD", difficulty: "MEDIUM", home: "OFF", seed: 1, overs: 2, ...over });

describe("bowling innings in a match", () => {
  it("without the flag the AI innings is still simulated (unchanged)", () => {
    const m = new Match(cfg(), makeRng(1));
    m.recordBall({ runs: 6, boundary: 6, wicket: null });
    expect(m.userBowling).toBe(false);
    for (let i = 0; i < 11; i++) m.recordBall({ runs: 0, boundary: 0, wicket: null });
    m.advance();
    expect(m.session.balls).toBeGreaterThan(0);
  });
  it("with bowling on, the AI innings waits for the user's balls", () => {
    const m = new Match(cfg({ bowling: true }), makeRng(1));
    m.recordBall({ runs: 4, boundary: 4, wicket: null });
    for (let i = 0; i < 11; i++) m.recordBall({ runs: 0, boundary: 0, wicket: null });
    expect(m.inningsOver).toBe(true);
    m.advance();
    expect(m.battingTeam).toBe(1);
    expect(m.userBowling).toBe(true);
    expect(m.session.balls).toBe(0);
    expect(m.target).toBe(5);
    m.recordBall({ runs: 1, boundary: 0, wicket: null });
    expect(m.session.runs).toBe(1);
  });
  it("the AI reaching the target ends the match in its favour; bowling it out wins for the user", () => {
    const a = new Match(cfg({ bowling: true }), makeRng(1));
    a.recordBall({ runs: 1, boundary: 0, wicket: null });
    for (let i = 0; i < 11; i++) a.recordBall({ runs: 0, boundary: 0, wicket: null });
    a.advance();
    a.recordBall({ runs: 2, boundary: 0, wicket: null });
    expect(a.result?.playerWon).toBe(false);
    const b = new Match(cfg({ bowling: true }), makeRng(1));
    b.recordBall({ runs: 30, boundary: 0, wicket: null });
    for (let i = 0; i < 11; i++) b.recordBall({ runs: 0, boundary: 0, wicket: null });
    b.advance();
    for (let i = 0; i < b.info.wickets; i++) b.recordBall({ runs: 0, boundary: 0, wicket: "BOWLED" });
    expect(b.result?.playerWon).toBe(true);
  });
  it("bowlFirst puts the opponent in first and the user chases", () => {
    const m = new Match(cfg({ bowling: true, bowlFirst: true }), makeRng(1));
    expect(m.battingTeam).toBe(1);
    expect(m.userBowling).toBe(true);
    m.recordBall({ runs: 6, boundary: 6, wicket: null });
    for (let i = 0; i < 11; i++) m.recordBall({ runs: 0, boundary: 0, wicket: null });
    m.advance();
    expect(m.userBatting).toBe(true);
    expect(m.target).toBe(7);
  });
});

describe("kits, looks and bonuses", () => {
  it("kits unlock one per Kit level and an unlocked kit can be worn", () => {
    const p = newProfile();
    expect(unlockedKits(p)).toHaveLength(1);
    const q = { ...p, upgrades: { ...p.upgrades, kit: 3 }, kit: 3 };
    expect(unlockedKits(q)).toHaveLength(4);
    expect(activeKit(q).id).toBe(KITS[3]!.id);
    expect(activeKit({ ...p, kit: 4 }).id).toBe("classic");
  });
  it("saved kit and look are validated", () => {
    const p = parseProfile({ kit: 5, look: { skin: 99, hair: -3, beard: "yes" } });
    expect(p.kit).toBe(0);
    expect(p.look.skin).toBeLessThan(6);
    expect(p.look.beard).toBe(false);
    expect(parseProfile({ kit: 2, upgrades: { kit: 2 } }).kit).toBe(2);
    expect(upgradeEffects(parseProfile({ upgrades: { power: MAX_UPGRADE_LEVEL } })).hitPower).toBeGreaterThan(1);
  });
  it("the performance bonus is capped and adds to the match reward", () => {
    expect(performanceBonus({ fours: 0, sixes: 0, wicketsTaken: 0, perfects: 0 })).toEqual({ coins: 0, xp: 0, label: "Performance bonus" });
    const big = performanceBonus({ fours: 99, sixes: 99, wicketsTaken: 99, perfects: 99 });
    expect(big.coins).toBe(150);
    expect(big.xp).toBe(60);
    expect(sumRewards({ coins: 100, xp: 40, label: "a" }, big).coins).toBe(250);
  });
});

describe("contact upgrades", () => {
  const intent: ShotIntent = { shot: "STRAIGHT_DRIVE", power: 0.8, lofted: false, angleDeg: 0 };
  const base = { intent, errMs: 0, diff: "MEDIUM" as const, ballX: 0.5, ballY: 0.4, ballSpeed: 30, stumpsBound: false, batterX: 0, side: 1 as const, rnd: makeRng(4) };
  it("a power upgrade hits it harder and a bigger sweet spot turns a good hit into a middle", () => {
    const a = resolveContact({ ...base, rnd: makeRng(4) });
    const b = resolveContact({ ...base, rnd: makeRng(4), powerMul: 1.1 });
    if (a.kind === "hit" && b.kind === "hit") expect(b.speed).toBeGreaterThan(a.speed);
    const w = resolveContact({ ...base, ballX: 0.32 + 0.2, rnd: makeRng(4) });
    const w2 = resolveContact({ ...base, ballX: 0.32 + 0.2, rnd: makeRng(4), sweet: 0.5 });
    if (w.kind === "hit" && w2.kind === "hit") {
      expect(w.zone).toBe("good");
      expect(w2.zone).toBe("middle");
    }
  });
});
