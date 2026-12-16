import type { ModeId } from "./match";
import type { Rnd } from "./rng";

export type CompetitionMode = Extract<ModeId, "TOURNAMENT" | "SERIES" | "IPL" | "LEAGUE">;
export interface CompetitionGame {
  label: string;
  opponent: string;
  won: boolean;
}
export interface Standing {
  team: string;
  played: number;
  won: number;
  lost: number;
  points: number;
}

function leagueFixtures(teams: string[]): [string, string][][] {
  const list = [...teams];
  // The setup screen's first two teams meet in the opening league match.
  if (list.length > 2) {
    const second = list[1]!;
    list[1] = list[list.length - 1]!;
    list[list.length - 1] = second;
  }
  const rounds: [string, string][][] = [];
  for (let r = 0; r < list.length - 1; r++) {
    const games: [string, string][] = [];
    for (let i = 0; i < list.length / 2; i++) games.push([list[i]!, list[list.length - 1 - i]!]);
    rounds.push(games);
    list.splice(1, 0, list.pop()!);
  }
  return rounds;
}

/** Local-only Tournament, three-match Series and eight-team IPL / Cricket League league-and-playoff progression. */
export class Competition {
  round = 0;
  done = false;
  champion: string | null = null;
  readonly history: CompetitionGame[] = [];
  readonly standings = new Map<string, Standing>();
  private playerWins = 0;
  private playerLosses = 0;
  private playoffOpponent: string | null = null;
  private otherFinalist: string | null = null;
  private fixtures: [string, string][][];

  constructor(readonly mode: CompetitionMode, readonly player: string, readonly teams: string[], private rnd: Rnd) {
    if (teams.length < (mode === "IPL" || mode === "LEAGUE" ? 8 : mode === "TOURNAMENT" ? 4 : 2)) throw new Error("not enough teams");
    this.fixtures = leagueFixtures(teams.slice(0, 8));
    for (const team of teams) this.standings.set(team, { team, played: 0, won: 0, lost: 0, points: 0 });
  }
  private get opponentPool(): string[] {
    return this.teams.filter((t) => t !== this.player);
  }
  get opponent(): string {
    if (this.done) return this.history[this.history.length - 1]?.opponent ?? this.opponentPool[0]!;
    if (this.playoffOpponent) return this.playoffOpponent;
    if (this.mode === "SERIES") return this.opponentPool[0]!;
    if (this.mode === "TOURNAMENT") return this.round === 0 ? this.opponentPool[0]! : this.otherFinalist ?? this.opponentPool[1]!;
    const game = this.fixtures[this.round]?.find(([a, b]) => a === this.player || b === this.player);
    return game ? (game[0] === this.player ? game[1] : game[0]) : this.opponentPool[0]!;
  }
  get label(): string {
    if (this.mode === "SERIES") return `MATCH ${Math.min(3, this.round + 1)} OF 3`;
    if (this.mode === "TOURNAMENT") return this.round === 0 ? "SEMI-FINAL" : "FINAL";
    if (this.round < 7) return `LEAGUE MATCH ${this.round + 1} OF 7`;
    return this.round === 7 ? "SEMI-FINAL" : "FINAL";
  }
  get table(): Standing[] {
    return [...this.standings.values()].sort((a, b) => b.points - a.points || b.won - a.won || a.team.localeCompare(b.team));
  }
  get seriesScore(): string {
    return `${this.playerWins}–${this.playerLosses}`;
  }
  recordResult(won: boolean) {
    if (this.done) return;
    const opponent = this.opponent;
    this.history.push({ label: this.label, opponent, won });
    if (this.mode === "SERIES") {
      if (won) this.playerWins++;
      else this.playerLosses++;
      this.round++;
      if (this.playerWins === 2 || this.playerLosses === 2 || this.round === 3) {
        this.done = true;
        this.champion = this.playerWins > this.playerLosses ? this.player : opponent;
      }
      return;
    }
    if (this.mode === "TOURNAMENT") {
      if (!won) {
        this.done = true;
        this.champion = opponent;
      } else if (this.round === 0) {
        this.otherFinalist = this.rnd() < 0.5 ? this.opponentPool[1]! : this.opponentPool[2]!;
        this.round = 1;
      } else {
        this.done = true;
        this.champion = this.player;
      }
      return;
    }
    this.recordLeagueGame(this.player, opponent, won);
    if (this.round < 7) {
      for (const [a, b] of this.fixtures[this.round] ?? []) {
        if (a === this.player || b === this.player) continue;
        this.recordLeagueGame(a, b, this.rnd() < 0.5);
      }
      this.round++;
      if (this.round === 7) this.makeSemiFinal();
      return;
    }
    if (!won) {
      this.done = true;
      this.champion = opponent;
    } else if (this.round === 7) {
      this.playoffOpponent = this.otherFinalist;
      this.round = 8;
    } else {
      this.done = true;
      this.champion = this.player;
    }
  }
  private recordLeagueGame(a: string, b: string, aWon: boolean) {
    const sa = this.standings.get(a)!;
    const sb = this.standings.get(b)!;
    sa.played++;
    sb.played++;
    if (aWon) {
      sa.won++;
      sa.points += 2;
      sb.lost++;
    } else {
      sb.won++;
      sb.points += 2;
      sa.lost++;
    }
  }
  private makeSemiFinal() {
    const top = this.table.slice(0, 4);
    const rank = top.findIndex((s) => s.team === this.player);
    if (rank < 0) {
      this.done = true;
      this.champion = top[0]?.team ?? null;
      return;
    }
    this.playoffOpponent = top[3 - rank]!.team;
    const other = rank === 0 || rank === 3 ? [top[1]!.team, top[2]!.team] : [top[0]!.team, top[3]!.team];
    this.otherFinalist = (this.rnd() < 0.5 ? other[0] : other[1]) ?? null;
  }
}
