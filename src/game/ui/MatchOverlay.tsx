import { RotateCcw, Settings2, Trophy } from "lucide-react";
import type { Standing } from "../sim/competition";
import type { Game } from "../view/Game";
import type { HudState } from "./store";

export interface RewardSummary {
  coins: number;
  xp: number;
  /** the part earned by playing well (boundaries, wickets, perfect timing), already included in coins and xp */
  bonus?: { coins: number; xp: number };
}
const CONFETTI_COLORS = ["#ff8a1f", "#34d399", "#60a5fa", "#f472b6", "#fbbf24"];
/** Fixed layout (no randomness while rendering): 54 pieces falling at different speeds. */
const CONFETTI = Array.from({ length: 54 }, (_, i) => ({ left: (i * 37) % 100, delay: (i % 9) * 0.18, dur: 2.8 + (i % 5) * 0.4, color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!, size: 6 + (i % 3) * 3, spin: 180 + ((i * 53) % 540) }));
function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden" aria-hidden="true" data-testid="confetti">
      {CONFETTI.map((c, i) => <span key={i} className="confetti-piece" style={{ left: `${c.left}%`, width: c.size, height: c.size * 1.6, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, ["--spin" as string]: `${c.spin}deg` }} />)}
    </div>
  );
}
export interface CompetitionSummary {
  done: boolean;
  champion: string | null;
  /** the player's team */
  player: string;
  /** coins and XP earned by the match just played (Cricket League) */
  reward: RewardSummary | null;
  /** the player's team won the season */
  trophy: boolean;
  label: string;
  seriesScore: string;
  table: Standing[];
  history: { label: string; opponent: string; won: boolean }[];
}

interface Props {
  hud: HudState;
  game: Game;
  competition: CompetitionSummary | null;
  onReplay: () => void;
  onChangeMode: () => void;
  onNextMatch: () => void;
}

/** Innings breaks, results and local competition progress. Rendering pauses behind this full-screen panel. */
export function MatchOverlay({ hud, game, competition, onReplay, onChangeMode, onNextMatch }: Props) {
  if (!hud.inningsBreak && !hud.result) return null;
  const result = hud.result;
  const st = hud.stats;
  return (
    <div className="absolute inset-0 z-20 overflow-y-auto bg-background/90 p-4 backdrop-blur-xl" role="dialog" aria-modal="true" aria-label={result ? "Match result" : "Innings break"}>
      {result?.playerWon === true && <Confetti />}
      <div className="mx-auto flex min-h-full w-full max-w-md items-center py-6">
        <div className="w-full rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-2xl">
          {result ? (
            <>
              <div className={`mx-auto grid place-items-center rounded-full bg-primary text-primary-foreground ${competition?.trophy ? "size-20" : "size-14"}`}><Trophy className={competition?.trophy ? "size-10" : "size-7"} /></div>
              {competition?.trophy && <div className="mt-3 text-center font-display text-lg font-bold tracking-widest text-primary" data-testid="season-champions">SEASON CHAMPIONS</div>}
              <h2 className="mt-4 text-center font-display text-4xl leading-none font-bold tracking-wide" data-testid="match-result">{result.title}</h2>
              <p className="mt-2 text-center text-lg text-muted-foreground">{result.reason}</p>
              <div className="mt-4 rounded-xl bg-background/60 p-3 text-center">
                <div className="font-display text-2xl font-bold">{hud.teams[hud.battingTeam]} {hud.runs}/{hud.wickets}</div>
                <div className="text-sm text-muted-foreground">{hud.overs} overs · {hud.extras} extras</div>
              </div>
              {hud.mode === "LEAGUE" && (
                <div className="mt-2 grid grid-cols-4 gap-1 text-center" data-testid="match-stats">
                  {([["FOURS", st.fours], ["SIXES", st.sixes], ["WICKETS", st.wicketsTaken], ["PERFECT", st.perfects]] as const).map(([k, v]) => <div key={k} className="rounded-lg bg-background/60 py-1.5"><div className="font-display text-xl leading-none font-bold">{v}</div><div className="text-[10px] tracking-widest text-muted-foreground">{k}</div></div>)}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="text-xs font-semibold tracking-widest text-primary">{hud.modeName} · innings {hud.inningsNumber}</div>
              <h2 className="mt-2 font-display text-4xl leading-none font-bold tracking-wide">{hud.inningsBreak?.title}</h2>
              <p className="mt-2 text-lg text-muted-foreground">{hud.inningsBreak?.sub}</p>
              {hud.mode === "PVP" && <p className="mt-4 rounded-xl bg-primary/10 p-3 text-sm">Pass the device to Player {hud.battingTeam === 0 ? 2 : 1}. The other player now bats.</p>}
            </>
          )}

          {competition && result && (
            <div className="mt-4 rounded-xl border border-border bg-background/50 p-3" data-testid="competition-progress">
              <div className="flex items-center justify-between font-display text-xl font-bold">
                <span>{hud.mode === "SERIES" ? `SERIES ${competition.seriesScore}` : competition.done ? "COMPETITION COMPLETE" : competition.label}</span>
                {competition.champion && <span className="text-primary">{competition.champion}</span>}
              </div>
              {competition.done && competition.champion && <p className="mt-1 text-sm text-muted-foreground">{competition.champion} {hud.mode === "SERIES" ? "wins the series" : "are champions"}.</p>}
              {(hud.mode === "IPL" || hud.mode === "LEAGUE") && (
                <div className="mt-2 grid gap-1">
                  {competition.table.slice(0, 4).map((s, i) => <div key={s.team} className="flex justify-between text-sm"><span>{i + 1}. {s.team}</span><span>{s.points} pts · {s.played} played</span></div>)}
                </div>
              )}
              {competition.reward && (
                <div className="mt-3 grid grid-cols-2 gap-2 text-center" data-testid="league-reward">
                  <div className="rounded-xl bg-background/60 p-2"><div className="font-display text-2xl font-bold text-primary">+{competition.reward.coins}</div><div className="text-xs text-muted-foreground">COINS{competition.reward.bonus ? ` (${competition.reward.bonus.coins} bonus)` : ""}</div></div>
                  <div className="rounded-xl bg-background/60 p-2"><div className="font-display text-2xl font-bold text-primary">+{competition.reward.xp}</div><div className="text-xs text-muted-foreground">XP{competition.reward.bonus ? ` (${competition.reward.bonus.xp} bonus)` : ""}</div></div>
                </div>
              )}
              <div className="mt-2 text-xs text-muted-foreground">{competition.history.map((g) => `${g.label}: ${g.won ? "Won" : "Lost"} vs ${g.opponent}`).join(" · ")}</div>
            </div>
          )}

          <div className="mt-5 grid gap-2">
            {!result && <button type="button" onClick={() => game.continueMatch()} className="h-12 rounded-xl bg-primary font-display text-xl font-bold tracking-wider text-primary-foreground">{hud.mode === "PVP" ? "START NEXT PLAYER" : "CONTINUE MATCH"}</button>}
            {result && competition && !competition.done && <button type="button" onClick={onNextMatch} className="h-12 rounded-xl bg-primary font-display text-xl font-bold tracking-wider text-primary-foreground">PLAY NEXT MATCH</button>}
            {result && !competition && <button type="button" onClick={onReplay} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary font-display text-xl font-bold tracking-wider text-primary-foreground"><RotateCcw className="size-5" />PLAY AGAIN</button>}
            {result && <button type="button" onClick={onChangeMode} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-border font-display text-lg font-bold tracking-wider"><Settings2 className="size-5" />{hud.mode === "LEAGUE" ? "BACK TO LEAGUE" : competition?.done ? "NEW COMPETITION" : "CHANGE MODE"}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
