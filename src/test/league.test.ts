import { describe, expect, it } from "vitest";
import { Competition } from "@/game/sim/competition";
import { MAX_UPGRADE_LEVEL, TIERS, UPGRADES, applyReward, buyUpgrade, canBuy, levelInfo, matchReward, newProfile, parseProfile, seasonPool, seasonReward, upgradeCost, winSeason } from "@/game/sim/league";
import { LEAGUE_WICKETS, MODE_INFO, Match, type MatchConfig } from "@/game/sim/match";
import { makeRng } from "@/game/sim/rng";
import { TEAMS } from "@/game/sim/teams";

describe("cricket league seasons", () => {
  it("every tier has eight real, distinct teams", () => {
    const names = new Set(TEAMS.map((t) => t.name));
    for (const tier of TIERS) {
      expect(tier.teams).toHaveLength(8);
      expect(new Set(tier.teams).size).toBe(8);
      for (const t of tier.teams) expect(names.has(t)).toBe(true);
    }
  });
  it("puts the player first, keeps eight sides and plays the chosen opponent first", () => {
    for (const tier of TIERS) {
      for (const team of ["India", "Punjab Kings", "West Indies"]) {
        const pool = seasonPool(tier, team);
        expect(pool).toHaveLength(8);
        expect(pool[0]).toBe(team);
        expect(new Set(pool).size).toBe(8);
        const c = new Competition("LEAGUE", team, pool, makeRng(7));
        expect(c.opponent).toBe(pool[1]);
      }
    }
  });
  it("plays seven league rounds, a semi-final and a final", () => {
    const pool = seasonPool(TIERS[0]!, "Mumbai Indians");
    const c = new Competition("LEAGUE", "Mumbai Indians", pool, makeRng(4));
    for (let i = 0; i < 7; i++) {
      expect(c.label).toBe(`LEAGUE MATCH ${i + 1} OF 7`);
      c.recordResult(true);
    }
    expect(c.label).toBe("SEMI-FINAL");
    c.recordResult(true);
    expect(c.label).toBe("FINAL");
    c.recordResult(true);
    expect(c.done).toBe(true);
    expect(c.champion).toBe("Mumbai Indians");
  });
});

describe("cricket league match length", () => {
  const cfg = (overs: number): MatchConfig => ({ mode: "LEAGUE", teams: ["India", "Australia"], pitch: "ROAD", difficulty: "MEDIUM", home: "NORMAL", seed: 1, overs });
  it("honours 2, 5 and 10 overs and scales wickets with them", () => {
    for (const overs of [2, 5, 10]) {
      const m = new Match(cfg(overs), makeRng(1));
      expect(m.maxBalls).toBe(overs * 6);
      expect(m.info.wickets).toBe(LEAGUE_WICKETS[overs]);
    }
  });
  it("does not change other modes", () => {
    expect(MODE_INFO.T20.overs).toBe(20);
    const t20 = { ...cfg(20), mode: "T20" as const };
    delete t20.overs;
    expect(new Match(t20, makeRng(1)).maxBalls).toBe(120);
  });
});

describe("cricket league profile", () => {
  it("awards coins and xp and levels up every 100 xp", () => {
    const tier = TIERS[1]!;
    let p = applyReward(newProfile(), matchReward(tier, true));
    expect(p.coins).toBe(tier.winCoins);
    expect(p.xp).toBe(tier.winXp);
    p = applyReward(p, seasonReward(tier));
    expect(levelInfo(p.xp).level).toBe(Math.floor(p.xp / 100) + 1);
    expect(matchReward(tier, false).coins).toBeLessThan(matchReward(tier, true).coins);
  });
  it("unlocks the next tier only after a title and never past Legend", () => {
    let p = newProfile();
    expect(p.unlockedTier).toBe(0);
    p = winSeason(p, 0);
    expect(p.unlockedTier).toBe(1);
    expect(p.titles[0]).toBe(1);
    p = winSeason(winSeason(winSeason(p, 1), 2), 3);
    expect(p.unlockedTier).toBe(TIERS.length - 1);
  });
  it("sells upgrades only when affordable and caps them at the maximum level", () => {
    let p = newProfile();
    expect(canBuy(p, "power")).toBe(false);
    expect(buyUpgrade(p, "power")).toBe(p);
    p = { ...p, coins: 100000 };
    for (let i = 0; i < 10; i++) p = buyUpgrade(p, "power");
    expect(p.upgrades.power).toBe(MAX_UPGRADE_LEVEL);
    let spent = 0;
    for (let l = 0; l < MAX_UPGRADE_LEVEL; l++) spent += upgradeCost("power", l);
    expect(p.coins).toBe(100000 - spent);
    expect(UPGRADES.map((u) => u.id)).toEqual(["bat", "kit", "power", "timing", "pace", "spin"]);
  });
  it("survives damaged saved data", () => {
    expect(parseProfile(null)).toEqual(newProfile());
    expect(parseProfile("junk")).toEqual(newProfile());
    const p = parseProfile({ coins: -5, xp: "x", unlockedTier: 99, overs: 7, upgrades: { power: 99 }, name: "   " });
    expect(p.coins).toBe(0);
    expect(p.xp).toBe(0);
    expect(p.unlockedTier).toBe(TIERS.length - 1);
    expect(p.overs).toBe(5);
    expect(p.upgrades.power).toBe(MAX_UPGRADE_LEVEL);
    expect(p.name).toBe("Player");
  });
});
