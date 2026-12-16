import type { DeliveryType } from "./delivery";

export type ExtraType = "wide" | "no-ball" | "bye" | "leg-bye";
export interface BallRecord {
  /** total runs added to the team, including any extra penalty */
  runs: number;
  boundary: 0 | 4 | 6;
  wicket: string | null;
  extra?: ExtraType;
}
export interface PitchMark {
  x: number;
  z: number;
  type: DeliveryType;
}
export interface WagonShot {
  /** where the shot was played from and where the ball ended */
  fromX: number;
  fromZ: number;
  x: number;
  z: number;
  runs: number;
}
export const WAGON_MAX = 60;
export const NEXT_BALL_DELAY = 0.6;
export const NEXT_BALL_DELAY_WICKET = 1.0;

export function isLegalBall(b: Pick<BallRecord, "extra">): boolean {
  return b.extra !== "wide" && b.extra !== "no-ball";
}

/** Score and tracking records for one innings. Wides and no-balls do not use up a legal ball. */
export class Session {
  runs = 0;
  wickets = 0;
  /** legal balls bowled; overs are always calculated from this */
  balls = 0;
  /** every delivery, including wides and no-balls */
  totalBalls = 0;
  /** symbols of the current over: "0".."6", "W", "WD", "NB" */
  over: string[] = [];
  overLegal = 0;
  seq: DeliveryType[] = [];
  lastBoundary = false;
  extras = { wide: 0, noBall: 0, bye: 0, legBye: 0 };
  declared = false;
  /** where each ball of the current over pitched (pitch map) */
  overPitches: PitchMark[] = [];
  /** where each scoring shot ended up (wagon wheel) */
  wagon: WagonShot[] = [];

  record(b: BallRecord) {
    if (this.overLegal >= 6) {
      this.over = [];
      this.overLegal = 0;
    }
    this.totalBalls++;
    this.runs += b.runs;
    if (b.wicket) this.wickets++;
    if (b.extra === "wide") this.extras.wide += b.runs;
    else if (b.extra === "no-ball") this.extras.noBall += b.runs;
    else if (b.extra === "bye") this.extras.bye += b.runs;
    else if (b.extra === "leg-bye") this.extras.legBye += b.runs;
    const symbol = b.extra === "wide" ? (b.runs > 1 ? `WD${b.runs}` : "WD") : b.extra === "no-ball" ? (b.runs > 1 ? `NB${b.runs}` : "NB") : b.wicket ? "W" : b.extra === "bye" ? `${b.runs}B` : b.extra === "leg-bye" ? `${b.runs}LB` : String(b.runs);
    this.over.push(symbol);
    if (isLegalBall(b)) {
      this.balls++;
      this.overLegal++;
    }
    this.lastBoundary = b.boundary > 0;
  }
  pushDelivery(t: DeliveryType) {
    this.seq.push(t);
    if (this.seq.length > 40) this.seq.shift();
  }
  /** Call before record() for the same ball. */
  track(pitch: PitchMark | null, shot: WagonShot | null) {
    if (this.overLegal >= 6) this.overPitches = [];
    if (pitch) this.overPitches.push(pitch);
    if (shot) {
      this.wagon.push(shot);
      if (this.wagon.length > WAGON_MAX) this.wagon.shift();
    }
  }
  get oversText() {
    return `${Math.floor(this.balls / 6)}.${this.balls % 6}`;
  }
  get extrasTotal() {
    return this.extras.wide + this.extras.noBall + this.extras.bye + this.extras.legBye;
  }
  nextDelay(lastWasWicket: boolean) {
    return lastWasWicket ? NEXT_BALL_DELAY_WICKET : NEXT_BALL_DELAY;
  }
}
