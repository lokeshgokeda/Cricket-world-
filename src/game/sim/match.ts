import { HOME_ADVANTAGE, PITCHES, type HomeLevel, type PitchKey } from "./data";
import { clamp, type Rnd } from "./rng";
import { Session, type BallRecord } from "./session";
import type { Difficulty } from "./timing";

export const MODES = ["QUICK", "PVP", "PRACTICE", "SUPER_OVER", "CHASE", "T20", "ODI", "TEST", "TOURNAMENT", "SERIES", "IPL", "LEAGUE"] as const;
export type ModeId = (typeof MODES)[number];
export interface ModeInfo {
  name: string;
  short: string;
  overs: number | null;
  inningsPerSide: 1 | 2;
  wickets: number;
  description: string;
}
export const MODE_INFO: Record<ModeId, ModeInfo> = {
  QUICK: { name: "Quick Match", short: "QUICK", overs: 2, inningsPerSide: 1, wickets: 10, description: "Two overs each. Fast, complete and straight to a result." },
  PVP: { name: "2 Players", short: "PVP", overs: 2, inningsPerSide: 1, wickets: 10, description: "Two players share this device, one innings each." },
  PRACTICE: { name: "Practice", short: "PRACTICE", overs: null, inningsPerSide: 1, wickets: 10, description: "An open net with no end of innings and every tracking tool." },
  SUPER_OVER: { name: "Super Over", short: "SUPER OVER", overs: 1, inningsPerSide: 1, wickets: 2, description: "Six balls, two wickets, highest score wins." },
  CHASE: { name: "Chase", short: "CHASE", overs: 20, inningsPerSide: 1, wickets: 10, description: "A T20 target is on the board. Pace the chase and win." },
  T20: { name: "T20", short: "T20", overs: 20, inningsPerSide: 1, wickets: 10, description: "Twenty overs each with powerplay and death bowling." },
  ODI: { name: "ODI", short: "ODI", overs: 50, inningsPerSide: 1, wickets: 10, description: "The full fifty-over one-day innings battle." },
  TEST: { name: "Test", short: "TEST", overs: null, inningsPerSide: 2, wickets: 10, description: "Two innings per side, no over limit, declarations and an aggregate target." },
  TOURNAMENT: { name: "Tournament", short: "TOURNAMENT", overs: 20, inningsPerSide: 1, wickets: 10, description: "A four-team knockout: win the semi-final and the final." },
  SERIES: { name: "Series", short: "SERIES", overs: 20, inningsPerSide: 1, wickets: 10, description: "A three-match T20 series. First to two wins takes it." },
  IPL: { name: "IPL", short: "IPL", overs: 20, inningsPerSide: 1, wickets: 10, description: "Seven league matches, then the top four enter the playoffs." },
  LEAGUE: { name: "Cricket League", short: "LEAGUE", overs: 5, inningsPerSide: 1, wickets: 5, description: "Climb from Bronze to Legend. Win your season, earn coins and upgrade your team." },
};

/** Cricket League matches shrink the wicket count with the over count so short games stay tense. */
export const LEAGUE_WICKETS: Record<number, number> = { 2: 3, 5: 5, 10: 10 };

export interface MatchConfig {
  mode: ModeId;
  teams: [string, string];
  pitch: PitchKey;
  difficulty: Difficulty;
  home: HomeLevel;
  seed: number;
  /** overrides the mode's over count (Cricket League 2/5/10-over matches) */
  overs?: number;
  /** the user bowls the opposing innings ball by ball instead of it being simulated */
  bowling?: boolean;
  /** the opposing side bats first (the user bowls first) */
  bowlFirst?: boolean;
}
export interface MatchResult {
  winner: 0 | 1 | null;
  title: string;
  reason: string;
  playerWon: boolean | null;
}
interface AiOptions {
  mode: ModeId;
  pitch: PitchKey;
  difficulty: Difficulty;
  home: HomeLevel;
  target: number | null;
  maxBalls: number | null;
  maxWickets: number;
  rnd: Rnd;
}

/** Deterministic opponent innings. Road/Medium is calibrated to the V75 T20 par band. */
export function simulateAiInnings(session: Session, o: AiOptions): Session {
  const pitch = PITCHES[o.pitch];
  const home = HOME_ADVANTAGE[o.home];
  const pitchFactor = pitch.par / PITCHES.ROAD.par;
  const diffFactor = o.difficulty === "EASY" ? 0.92 : o.difficulty === "HARD" ? 1.06 : 1;
  const aggression = clamp(pitchFactor * diffFactor * (1 - home.sr * 0.5), 0.65, 1.2);
  let guard = 0;
  while (session.wickets < o.maxWickets && (o.maxBalls == null || session.balls < o.maxBalls) && (o.target == null || session.runs < o.target) && guard++ < 2400) {
    const r = o.rnd();
    let record: BallRecord;
    if (r < 0.025) record = { runs: 1, boundary: 0, wicket: null, extra: "wide" };
    else if (r < 0.037) record = { runs: 1, boundary: 0, wicket: null, extra: "no-ball" };
    else if (r < 0.092 * pitch.wk / Math.max(0.75, aggression)) record = { runs: 0, boundary: 0, wicket: "BOWLED" };
    else {
      const q = o.rnd();
      const four = 0.115 * aggression;
      const six = 0.05 * aggression;
      const two = 0.09;
      const one = 0.33;
      if (q < six) record = { runs: 6, boundary: 6, wicket: null };
      else if (q < six + four) record = { runs: 4, boundary: 4, wicket: null };
      else if (q < six + four + two) record = { runs: 2, boundary: 0, wicket: null };
      else if (q < six + four + two + one) record = { runs: 1, boundary: 0, wicket: null };
      else record = { runs: 0, boundary: 0, wicket: null };
    }
    session.record(record);
    // An AI Test side declares on a substantial score rather than batting forever.
    if (o.mode === "TEST" && session.balls >= 240 && session.runs >= 320 && o.rnd() < 0.03) {
      session.declared = true;
      break;
    }
  }
  return session;
}

/** Complete match state and progression. The 3D director only supplies ball records and advances innings. */
export class Match {
  readonly info: ModeInfo;
  readonly innings: Session[] = [];
  readonly battingTeams: number[] = [];
  current = 0;
  result: MatchResult | null = null;

  constructor(readonly config: MatchConfig, private rnd: Rnd) {
    const base = MODE_INFO[config.mode];
    this.info = config.overs && base.overs != null ? { ...base, overs: config.overs, wickets: config.mode === "LEAGUE" ? LEAGUE_WICKETS[config.overs] ?? base.wickets : base.wickets } : base;
    this.addInnings();
    this.prepareAi();
  }
  get session(): Session {
    const s = this.innings[this.current];
    if (!s) throw new Error("missing innings");
    return s;
  }
  get battingTeam(): 0 | 1 {
    return (this.battingTeams[this.current] ?? 0) as 0 | 1;
  }
  get userBatting(): boolean {
    return this.battingTeam === 0 || this.config.mode === "PVP";
  }
  /** The opposing innings is being bowled by the user, ball by ball. */
  get userBowling(): boolean {
    return !!this.config.bowling && !this.userBatting && !this.result;
  }
  get maxBalls(): number | null {
    return this.info.overs == null ? null : this.info.overs * 6;
  }
  get ballsLeft(): number | null {
    return this.maxBalls == null ? null : Math.max(0, this.maxBalls - this.session.balls);
  }
  get isFinalInnings(): boolean {
    return this.current === this.info.inningsPerSide * 2 - 1;
  }
  score(team: 0 | 1): number {
    return this.innings.reduce((sum, s, i) => sum + (this.battingTeams[i] === team ? s.runs : 0), 0);
  }
  get target(): number | null {
    if (this.config.mode === "PRACTICE" || !this.isFinalInnings) return null;
    const other = (1 - this.battingTeam) as 0 | 1;
    // Runs needed from this innings stay fixed as the current score grows.
    // In a Test, subtract only the batting side's earlier innings, not this one.
    const earlierRuns = this.score(this.battingTeam) - this.session.runs;
    return Math.max(1, this.score(other) - earlierRuns + 1);
  }
  get requiredRate(): number | null {
    const left = this.ballsLeft;
    if (this.target == null || left == null || left <= 0) return null;
    return Math.max(0, (this.target - this.session.runs) * 6) / left;
  }
  get inningsOver(): boolean {
    if (this.result || this.config.mode === "PRACTICE") return !!this.result;
    if (this.target != null && this.session.runs >= this.target) return true;
    return this.session.declared || this.session.wickets >= this.info.wickets || (this.maxBalls != null && this.session.balls >= this.maxBalls);
  }
  get legalBallsOverall(): number {
    return this.innings.reduce((n, s) => n + s.balls, 0);
  }

  recordBall(b: BallRecord) {
    if (this.result || this.inningsOver || (!this.userBatting && !this.userBowling)) return;
    this.session.record(b);
    this.checkResult();
  }
  declare() {
    if (this.config.mode !== "TEST" || !this.userBatting || this.inningsOver) return false;
    this.session.declared = true;
    return true;
  }
  /** Move through the break. AI innings are resolved by the pure simulation until the next user innings. */
  advance() {
    if (this.result || !this.inningsOver) return;
    if (this.current + 1 >= this.info.inningsPerSide * 2) {
      this.finishByAggregate();
      return;
    }
    this.current++;
    this.addInnings();
    this.prepareAi();
  }
  private addInnings() {
    this.innings.push(new Session());
    if (this.config.mode === "TEST") {
      // A, B, A, B: two innings each, aggregate score decides.
      this.battingTeams.push(this.current % 2);
    } else {
      this.battingTeams.push(this.config.mode === "CHASE" || this.config.bowlFirst ? 1 - this.current : this.current === 0 ? 0 : 1);
    }
  }
  private prepareAi() {
    let guard = 0;
    while (!this.result && !this.userBatting && !this.config.bowling && guard++ < 4) {
      simulateAiInnings(this.session, { mode: this.config.mode, pitch: this.config.pitch, difficulty: this.config.difficulty, home: this.config.home, target: this.target, maxBalls: this.maxBalls, maxWickets: this.info.wickets, rnd: this.rnd });
      this.checkResult();
      if (this.result) break;
      if (this.current + 1 >= this.info.inningsPerSide * 2) {
        this.finishByAggregate();
        break;
      }
      this.current++;
      this.addInnings();
    }
  }
  private checkResult() {
    if (!this.isFinalInnings) return;
    if (this.target != null && this.session.runs >= this.target) {
      const wickets = Math.max(0, this.info.wickets - this.session.wickets);
      this.setResult(this.battingTeam, `${wickets} wicket${wickets === 1 ? "" : "s"} remaining`);
    } else if (this.inningsOver) this.finishByAggregate();
  }
  private finishByAggregate() {
    const a = this.score(0);
    const b = this.score(1);
    if (a === b) this.result = { winner: null, title: "MATCH TIED", reason: `${a} runs each`, playerWon: null };
    else {
      const winner = a > b ? 0 : 1;
      const loser = (1 - winner) as 0 | 1;
      const margin = this.score(winner) - this.score(loser);
      this.setResult(winner, this.config.mode === "TEST" ? `won by ${margin} runs` : `won by ${margin} runs`);
    }
  }
  private setResult(winner: 0 | 1, reason: string) {
    this.result = { winner, title: `${this.config.teams[winner].toUpperCase()} WON`, reason, playerWon: winner === 0 };
  }
}
