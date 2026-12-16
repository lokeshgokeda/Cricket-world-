import type { Difficulty } from "./timing";

/** Cricket League career rules. Pure data and functions: no three, React or DOM imports. */

export type TierId = "BRONZE" | "SILVER" | "GOLD" | "LEGEND";
export interface Tier {
  id: TierId;
  name: string;
  /** strength of the AI sides in this tier */
  difficulty: Difficulty;
  /** exactly eight team names that exist in teams.ts */
  teams: string[];
  /** ground ids used for this league's matches, in order (see data/leagueGrounds.json) */
  grounds: string[];
  winCoins: number;
  lossCoins: number;
  championCoins: number;
  winXp: number;
  lossXp: number;
  championXp: number;
}

const IPL = ["Mumbai Indians", "Chennai Super Kings", "Royal Challengers Bengaluru", "Kolkata Knight Riders", "Delhi Capitals", "Rajasthan Royals", "Sunrisers Hyderabad", "Punjab Kings"];
const INTL = ["India", "Australia", "England", "South Africa", "New Zealand", "Pakistan", "Sri Lanka", "West Indies"];

export const TIERS: Tier[] = [
  { id: "BRONZE", grounds: ["harbour", "dunes"], name: "Bronze League", difficulty: "EASY", teams: IPL, winCoins: 100, lossCoins: 30, championCoins: 400, winXp: 40, lossXp: 15, championXp: 150 },
  { id: "SILVER", grounds: ["silverline", "harbour"], name: "Silver League", difficulty: "MEDIUM", teams: INTL, winCoins: 160, lossCoins: 50, championCoins: 700, winXp: 60, lossXp: 20, championXp: 250 },
  { id: "GOLD", grounds: ["goldcrescent", "silverline"], name: "Gold League", difficulty: "MEDIUM", teams: ["Mumbai Indians", "Chennai Super Kings", "India", "Australia", "England", "Royal Challengers Bengaluru", "South Africa", "Kolkata Knight Riders"], winCoins: 240, lossCoins: 70, championCoins: 1100, winXp: 90, lossXp: 30, championXp: 400 },
  { id: "LEGEND", grounds: ["legends", "goldcrescent", "wankhede"], name: "Legend League", difficulty: "HARD", teams: ["India", "Australia", "England", "South Africa", "Pakistan", "New Zealand", "Mumbai Indians", "Chennai Super Kings"], winCoins: 360, lossCoins: 100, championCoins: 1800, winXp: 130, lossXp: 45, championXp: 700 },
];

/** Matches rotate through the league's grounds so each round looks different. */
export function groundForMatch(tier: Tier, round: number): string {
  return tier.grounds[Math.max(0, round) % tier.grounds.length]!;
}
/** The user bowls first in every second match of a season, so each season has both roles. */
export function bowlsFirst(round: number): boolean {
  return round % 2 === 1;
}

export const OVER_OPTIONS = [2, 5, 10] as const;
export type LeagueOvers = (typeof OVER_OPTIONS)[number];

export type UpgradeId = "bat" | "kit" | "power" | "timing" | "pace" | "spin";
export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  blurb: string;
  baseCost: number;
}
export const MAX_UPGRADE_LEVEL = 5;
export const UPGRADES: UpgradeDef[] = [
  { id: "bat", name: "Bat", blurb: "A bigger sweet spot and fewer mishits.", baseCost: 200 },
  { id: "kit", name: "Kit", blurb: "Unlocks a new team kit design each level.", baseCost: 150 },
  { id: "power", name: "Power", blurb: "More distance on every shot.", baseCost: 250 },
  { id: "timing", name: "Timing", blurb: "A wider PERFECT and GOOD window.", baseCost: 250 },
  { id: "pace", name: "Pace", blurb: "Faster, more accurate deliveries when you bowl.", baseCost: 250 },
  { id: "spin", name: "Spin", blurb: "More swing, turn and drift when you bowl.", baseCost: 250 },
];

/** Indexes into SKIN_TONES / HAIR_COLORS. Purely cosmetic. */
export interface Look {
  skin: number;
  hair: number;
  beard: boolean;
}
export const SKIN_TONES = [0xf1c9a5, 0xe0b48f, 0xc58c63, 0xa8704a, 0x8a5a3b, 0x5e3b27] as const;
export const HAIR_COLORS = [0x171719, 0x3a2418, 0x6b4527, 0x9a9aa0, 0xb9772e] as const;

export type KitPattern = "plain" | "stripe" | "hoops" | "sash";
export interface KitDef {
  id: string;
  name: string;
  /** level of the Kit upgrade that unlocks this design */
  unlock: number;
  /** jersey colour; null keeps the team colour */
  primary: string | null;
  trim: string;
  pattern: KitPattern;
}
export const KITS: KitDef[] = [
  { id: "classic", name: "Classic", unlock: 0, primary: null, trim: "#ffffff", pattern: "plain" },
  { id: "midnight", name: "Midnight", unlock: 1, primary: "#101a3a", trim: "#ffd35a", pattern: "stripe" },
  { id: "crimson", name: "Crimson", unlock: 2, primary: "#a4161a", trim: "#ffffff", pattern: "hoops" },
  { id: "emerald", name: "Emerald", unlock: 3, primary: "#0f7a4a", trim: "#f2f2f2", pattern: "sash" },
  { id: "gold", name: "Gold Rush", unlock: 4, primary: "#e9b620", trim: "#1a1a1a", pattern: "stripe" },
  { id: "legend", name: "Legend", unlock: 5, primary: "#15151a", trim: "#ff8a1f", pattern: "hoops" },
];
export function unlockedKits(p: Pick<Profile, "upgrades">): KitDef[] {
  return KITS.filter((k) => k.unlock <= p.upgrades.kit);
}
/** The kit the player is wearing, falling back to Classic if the saved one is not unlocked. */
export function activeKit(p: Pick<Profile, "upgrades" | "kit">): KitDef {
  const k = KITS[p.kit];
  return k && k.unlock <= p.upgrades.kit ? k : KITS[0]!;
}

export interface Profile {
  name: string;
  /** team name used in your seasons */
  team: string;
  coins: number;
  xp: number;
  /** highest tier index you may play (0 = Bronze only) */
  unlockedTier: number;
  /** season titles won per tier index */
  titles: number[];
  upgrades: Record<UpgradeId, number>;
  overs: LeagueOvers;
  /** index into KITS */
  kit: number;
  look: Look;
}

export function newProfile(): Profile {
  return { name: "Player", team: "India", coins: 0, xp: 0, unlockedTier: 0, titles: TIERS.map(() => 0), upgrades: { bat: 0, kit: 0, power: 0, timing: 0, pace: 0, spin: 0 }, overs: 5, kit: 0, look: { skin: 2, hair: 0, beard: false } };
}

const num = (v: unknown, fallback: number, min = 0): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.floor(v)) : fallback);

/** Reads saved data defensively so a damaged save falls back to a fresh profile instead of crashing. */
export function parseProfile(raw: unknown): Profile {
  const base = newProfile();
  if (typeof raw !== "object" || raw === null) return base;
  const r = raw as Record<string, unknown>;
  const up = typeof r["upgrades"] === "object" && r["upgrades"] !== null ? (r["upgrades"] as Record<string, unknown>) : {};
  const titles = Array.isArray(r["titles"]) ? (r["titles"] as unknown[]) : [];
  const lk = typeof r["look"] === "object" && r["look"] !== null ? (r["look"] as Record<string, unknown>) : {};
  const name = r["name"];
  const team = r["team"];
  const upgrades = Object.fromEntries(UPGRADES.map((u) => [u.id, Math.min(MAX_UPGRADE_LEVEL, num(up[u.id], 0))])) as Record<UpgradeId, number>;
  const kit = Math.min(KITS.length - 1, num(r["kit"], 0));
  return {
    name: typeof name === "string" && name.trim() ? name.trim().slice(0, 16) : base.name,
    team: typeof team === "string" ? team : base.team,
    coins: num(r["coins"], 0),
    xp: num(r["xp"], 0),
    unlockedTier: Math.min(TIERS.length - 1, num(r["unlockedTier"], 0)),
    titles: TIERS.map((_, i) => num(titles[i], 0)),
    upgrades,
    overs: (OVER_OPTIONS as readonly number[]).includes(r["overs"] as number) ? (r["overs"] as LeagueOvers) : base.overs,
    kit: (KITS[kit]?.unlock ?? 0) <= upgrades.kit ? kit : 0,
    look: { skin: Math.min(SKIN_TONES.length - 1, num(lk["skin"], base.look.skin)), hair: Math.min(HAIR_COLORS.length - 1, num(lk["hair"], base.look.hair)), beard: lk["beard"] === true },
  };
}

/** Player level from total XP: 100 XP for level 2, then 100 more per level. */
export function levelInfo(xp: number): { level: number; into: number; needed: number } {
  const level = Math.floor(xp / 100) + 1;
  return { level, into: xp % 100, needed: 100 };
}

/** The eight sides of a season, you first and your opening opponent second. */
export function seasonPool(tier: Tier, team: string): string[] {
  const others = tier.teams.filter((t) => t !== team);
  return [team, ...others.slice(0, 7)];
}

export interface Reward {
  coins: number;
  xp: number;
  label: string;
}
export function matchReward(tier: Tier, won: boolean): Reward {
  return won ? { coins: tier.winCoins, xp: tier.winXp, label: "Match won" } : { coins: tier.lossCoins, xp: tier.lossXp, label: "Match played" };
}
export function seasonReward(tier: Tier): Reward {
  return { coins: tier.championCoins, xp: tier.championXp, label: `${tier.name} champions` };
}

export function applyReward(p: Profile, r: Reward): Profile {
  return { ...p, coins: p.coins + r.coins, xp: p.xp + r.xp };
}

/** Records a season title and opens the next tier. */
export function winSeason(p: Profile, tierIndex: number): Profile {
  const titles = p.titles.map((n, i) => (i === tierIndex ? n + 1 : n));
  return { ...p, titles, unlockedTier: Math.min(TIERS.length - 1, Math.max(p.unlockedTier, tierIndex + 1)) };
}

export function upgradeCost(id: UpgradeId, level: number): number {
  const def = UPGRADES.find((u) => u.id === id)!;
  return def.baseCost * (level + 1);
}
export function canBuy(p: Profile, id: UpgradeId): boolean {
  const level = p.upgrades[id];
  return level < MAX_UPGRADE_LEVEL && p.coins >= upgradeCost(id, level);
}
export function buyUpgrade(p: Profile, id: UpgradeId): Profile {
  if (!canBuy(p, id)) return p;
  return { ...p, coins: p.coins - upgradeCost(id, p.upgrades[id]), upgrades: { ...p.upgrades, [id]: p.upgrades[id] + 1 } };
}
/** 0..1 strength of an upgrade. */
export function upgradeStrength(p: Pick<Profile, "upgrades">, id: UpgradeId): number {
  return p.upgrades[id] / MAX_UPGRADE_LEVEL;
}

/**
 * What the upgrades do in play. Level 0 changes nothing, so a fresh profile plays exactly like Quick Play.
 * Every number is a small, capped bonus so a maxed profile is better but never unbeatable.
 */
export interface UpgradeEffects {
  /** widens the PERFECT and GOOD timing windows (added to the home-advantage factor) */
  timingWindow: number;
  /** bigger sweet spot: the middle of the bat gets wider */
  sweetSpot: number;
  /** fewer edges and mishits (0..1 share removed) */
  mishitCut: number;
  /** multiplier on the speed given to the ball */
  hitPower: number;
  /** multiplier on bowling speed */
  bowlPace: number;
  /** multiplier on swing, turn and drift when you bowl */
  bowlSpin: number;
  /** bowler accuracy: share taken off the line and length error */
  bowlAccuracy: number;
}
export const NO_EFFECTS: UpgradeEffects = { timingWindow: 0, sweetSpot: 0, mishitCut: 0, hitPower: 1, bowlPace: 1, bowlSpin: 1, bowlAccuracy: 0 };
export function upgradeEffects(p: Pick<Profile, "upgrades">): UpgradeEffects {
  const u = p.upgrades;
  return {
    timingWindow: 0.05 * u.timing,
    sweetSpot: 0.08 * u.bat,
    mishitCut: 0.1 * u.bat,
    hitPower: 1 + 0.025 * u.power,
    bowlPace: 1 + 0.012 * u.pace,
    bowlSpin: 1 + 0.08 * u.spin,
    bowlAccuracy: 0.04 * u.pace + 0.03 * u.spin,
  };
}

/** What happened in the match, for the performance bonus. */
export interface MatchStats {
  fours: number;
  sixes: number;
  wicketsTaken: number;
  /** PERFECT timings while batting and PERFECT releases while bowling */
  perfects: number;
}
export const NO_STATS: MatchStats = { fours: 0, sixes: 0, wicketsTaken: 0, perfects: 0 };
/** Extra coins and XP for playing well, on top of the win or loss reward. Capped so results still matter most. */
export function performanceBonus(s: MatchStats): Reward {
  const coins = Math.min(150, s.fours * 3 + s.sixes * 6 + s.wicketsTaken * 20 + s.perfects * 2);
  const xp = Math.min(60, s.fours + s.sixes * 3 + s.wicketsTaken * 8 + Math.floor(s.perfects / 2));
  return { coins, xp, label: "Performance bonus" };
}
export function sumRewards(...r: Reward[]): Reward {
  return { coins: r.reduce((a, b) => a + b.coins, 0), xp: r.reduce((a, b) => a + b.xp, 0), label: "Total" };
}
