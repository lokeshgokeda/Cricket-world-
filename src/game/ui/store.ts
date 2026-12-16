import type { BowlStyle, BowlTarget } from "../sim/bowling";
import type { HomeLevel } from "../sim/data";
import type { FieldPreset } from "../sim/fieldPlacement";
import type { FielderSlot } from "../sim/fielding";
import type { MatchStats } from "../sim/league";
import type { Grade } from "../sim/timing";
import type { MatchResult, ModeId } from "../sim/match";
import type { QualityLevel, QualityMode } from "../sim/quality";
import type { Difficulty } from "../sim/timing";

export type ReviewView = "hawk" | "pitch" | "wagon";
export interface ReviewState {
  view: ReviewView;
  /** an LBW decision is being shown */
  lbw: boolean;
  verdict: string | null;
  rows: { label: string; value: string; ok: boolean }[];
  tag: string;
}
/** The bowling screen: what the player has chosen and which step of the delivery they are on. */
export interface BowlHud {
  /** aim = choosing style and target, runup = the timing meter is running, flight = the ball is on its way */
  stage: "aim" | "runup" | "flight";
  style: BowlStyle;
  target: BowlTarget;
  curve: number;
  preset: FieldPreset;
  /** the field as set now, for the draggable field editor */
  slots: FielderSlot[];
  rope: number;
  /** "3 of 5 outside the circle" or the rule that was just applied */
  fieldMsg: string;
  /** meter timings in seconds, measured from when it started */
  meter: { startedAt: number; seconds: number; idealAt: number } | null;
  last: { grade: Grade; note: string } | null;
  /** over number and balls bowled in it, for the over counter */
  overBalls: number;
}
/** The aim arrow shown while the batter holds the screen and drags. Screen pixels. */
export interface AimHud {
  x: number;
  y: number;
  dx: number;
  dy: number;
  angleDeg: number;
  lofted: boolean;
  grade: "GAP" | "TIGHT" | "BLOCKED";
  blocker: string | null;
}
export interface HudState {
  role: "bat" | "bowl";
  bowl: BowlHud | null;
  aim: AimHud | null;
  /** power ring while the screen is held: 0..1 */
  hold: { x: number; y: number; p: number } | null;
  replay: boolean;
  sound: boolean;
  tod: "AUTO" | "DAY" | "DUSK" | "NIGHT";
  stats: MatchStats;
  flyin: boolean;
  canReview: boolean;
  review: ReviewState | null;
  ready: boolean;
  started: boolean;
  ground: string;
  pitch: string;
  mode: ModeId;
  modeName: string;
  competitionLabel: string | null;
  teams: [string, string];
  battingTeam: 0 | 1;
  inningsNumber: number;
  runs: number;
  wickets: number;
  overs: string;
  over: string[];
  extras: number;
  target: number | null;
  ballsLeft: number | null;
  requiredRate: number | null;
  home: HomeLevel;
  wear: number;
  inningsBreak: { title: string; sub: string } | null;
  result: MatchResult | null;
  bowler: { tag: string; kph: number } | null;
  grade: { text: string; x: number; y: number; key: number } | null;
  banner: { text: string; sub: string; tone: "good" | "bad" | "plain"; key: number } | null;
  shot: string;
  footwork: number;
  lefty: boolean;
  difficulty: Difficulty;
  quality: { mode: QualityMode; level: QualityLevel; fps: number; testing: boolean; tested: boolean; benchMax: QualityLevel; switching: boolean };
}
export const initialHud: HudState = {
  role: "bat", bowl: null, aim: null, hold: null, replay: false, sound: true, tod: "AUTO", stats: { fours: 0, sixes: 0, wicketsTaken: 0, perfects: 0 },
  flyin: false, canReview: false, review: null, ready: false, started: false, ground: "", pitch: "", mode: "PRACTICE", modeName: "Practice", competitionLabel: null, teams: ["India", "Australia"], battingTeam: 0, inningsNumber: 1,
  runs: 0, wickets: 0, overs: "0.0", over: [], extras: 0, target: null, ballsLeft: null, requiredRate: null, home: "NORMAL", wear: 0, inningsBreak: null, result: null, bowler: null, grade: null, banner: null, shot: "", footwork: 0, lefty: false, difficulty: "MEDIUM",
  quality: { mode: "AUTO", level: "LOW", fps: 0, testing: false, tested: false, benchMax: "LOW", switching: false },
};

/** Tiny store between the 3D game and the flat HUD. The game writes, React reads. */
export class HudStore {
  private state: HudState = initialHud;
  private subs = new Set<() => void>();
  get = () => this.state;
  set(patch: Partial<HudState>) {
    this.state = { ...this.state, ...patch };
    this.subs.forEach((f) => f());
  }
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => {
      this.subs.delete(f);
    };
  };
}
