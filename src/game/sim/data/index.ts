import groundsJson from "./grounds.json";
import leagueGroundsJson from "./leagueGrounds.json";
import pitchesJson from "./pitches.json";

export type PitchKey = "ROAD" | "DRY" | "GREEN" | "BOUNCY" | "SLOW" | "TURNER" | "WORN";
export type PitchChoice = PitchKey | "AUTO";
export interface PitchK {
  swing: number;
  seam: number;
  turn: number;
  crack: number;
  bounce: number;
  pace: number;
  wr: number;
}
export interface PitchProfile {
  n: string;
  ic: string;
  base: string;
  real: string;
  /** starting wear 0..1 */
  w0: number;
  k: PitchK;
  wk: number;
  carry: number;
  par: number;
  rep: { bo: number; pa: number; tu: number; sw: number };
  helps: string;
  blurb: string;
}
export interface Tier {
  r0: number;
  h0: number;
  r1: number;
  h1: number;
  rows: number;
}
export interface Ground {
  id: string;
  name: string;
  gen: string;
  city: string;
  cap: number;
  /** boundary radius in metres */
  rope: number;
  bnd: "SHORT" | "MEDIUM" | "BIG";
  pitch: "FLAT" | "GREEN" | "BOUNCY" | "SLOW" | "DUSTY";
  tod: "DAY" | "DUSK" | "NIGHT";
  wx: "CLEAR" | "CLOUDY" | "HAZE" | "RAIN" | "DEW";
  crowd: string[];
  grass: number[];
  stripe: string;
  ipl?: string;
  hs: number;
  tiers: Tier[];
  seat: number[][];
  roof: number[];
  rf: "full" | "arc" | "none";
  ra?: number[];
  fas: string[];
  spons: string[];
  tx: string[];
  tow: { a: number[]; h: number; r: number; pw: number; ph: number };
  scr: { k: string; a: number };
  bk: string;
  sig: string[];
  fl: number;
  desc: string;
}

/** The 15 V75 grounds, numbers unchanged. */
export const GROUNDS = groundsJson as unknown as Ground[];
/** Five original Cricket League stadiums, one for each step of the league ladder. Kept apart from the V75 grounds so those numbers stay untouched. */
export const LEAGUE_GROUNDS = leagueGroundsJson as unknown as Ground[];
/** Every ground the game can play on. */
export const ALL_GROUNDS: Ground[] = [...GROUNDS, ...LEAGUE_GROUNDS];
/** The 7 V75 pitch profiles, numbers unchanged. */
export const PITCHES = pitchesJson as unknown as Record<PitchKey, PitchProfile>;
export const PITCH_ORDER: PitchKey[] = ["ROAD", "DRY", "GREEN", "BOUNCY", "SLOW", "TURNER", "WORN"];

export function groundById(id: string): Ground {
  const g = ALL_GROUNDS.find((x) => x.id === id) ?? GROUNDS[0];
  if (!g) throw new Error("no grounds");
  return g;
}
/** V72 rule: the pitch a ground produces when AUTO is chosen. */
export function naturalPitch(g: Ground): PitchKey {
  const b = g.pitch;
  if (b === "FLAT") return "ROAD";
  if (b === "GREEN") return "GREEN";
  if (b === "BOUNCY") return "BOUNCY";
  if (b === "SLOW") return "SLOW";
  return g.id === "chepauk" ? "TURNER" : "DRY";
}
export function resolvePitch(g: Ground, choice: PitchChoice): PitchKey {
  return choice === "AUTO" ? naturalPitch(g) : choice;
}

export type HomeLevel = "OFF" | "LOW" | "NORMAL" | "HIGH";
/** V72 home advantage: small and hard-capped. */
export const HOME_ADVANTAGE: Record<HomeLevel, { sr: number; tim: number; bnd: number; mis: number; acc: number; wk: number; pit: number; cat: number; grd: number }> = {
  OFF: { sr: 0, tim: 0, bnd: 0, mis: 0, acc: 0, wk: 0, pit: 0, cat: 0, grd: 0 },
  LOW: { sr: 0.03, tim: 0.015, bnd: 0.02, mis: 0.2, acc: 0.05, wk: 0.02, pit: 0.05, cat: 0.02, grd: 0.015 },
  NORMAL: { sr: 0.06, tim: 0.03, bnd: 0.04, mis: 0.4, acc: 0.1, wk: 0.04, pit: 0.1, cat: 0.04, grd: 0.03 },
  HIGH: { sr: 0.078, tim: 0.045, bnd: 0.06, mis: 0.6, acc: 0.14, wk: 0.06, pit: 0.15, cat: 0.06, grd: 0.045 },
};
export const HOME_CAP = { sr: 0.08, tim: 0.045, bnd: 0.06, acc: 0.14, wk: 0.06, pit: 0.15, cat: 0.06, grd: 0.045 };
