import { describe, expect, it } from "vitest";
import { Competition } from "@/game/sim/competition";
import { makeRng } from "@/game/sim/rng";

const teams = ["India", "Australia", "England", "South Africa", "New Zealand", "Pakistan", "Sri Lanka", "West Indies"];

describe("competition modes", () => {
  it("ends a Series as soon as one side has two wins", () => {
    const c = new Competition("SERIES", "India", teams, makeRng(1));
    c.recordResult(true);
    expect(c.done).toBe(false);
    expect(c.seriesScore).toBe("1–0");
    c.recordResult(true);
    expect(c.done).toBe(true);
    expect(c.champion).toBe("India");
    expect(c.history).toHaveLength(2);
  });
  it("eliminates the player from a Tournament after a semi-final loss", () => {
    const c = new Competition("TOURNAMENT", "India", teams, makeRng(2));
    expect(c.label).toBe("SEMI-FINAL");
    c.recordResult(false);
    expect(c.done).toBe(true);
    expect(c.champion).toBe("Australia");
  });
  it("reaches the Tournament final after a semi-final win", () => {
    const c = new Competition("TOURNAMENT", "India", teams, makeRng(3));
    c.recordResult(true);
    expect(c.label).toBe("FINAL");
    c.recordResult(true);
    expect(c.champion).toBe("India");
  });
  it("plays the selected opponent in the opening IPL league match", () => {
    const c = new Competition("IPL", "India", teams, makeRng(4));
    expect(c.opponent).toBe("Australia");
  });
  it("plays seven IPL league rounds and keeps two points for a win", () => {
    const c = new Competition("IPL", "India", teams, makeRng(4));
    for (let i = 0; i < 7; i++) {
      expect(c.label).toBe(`LEAGUE MATCH ${i + 1} OF 7`);
      c.recordResult(true);
    }
    expect(c.standings.get("India")?.points).toBe(14);
    expect(c.standings.get("India")?.played).toBe(7);
    expect(c.label).toBe("SEMI-FINAL");
    c.recordResult(true);
    expect(c.label).toBe("FINAL");
    c.recordResult(true);
    expect(c.champion).toBe("India");
  });
});
