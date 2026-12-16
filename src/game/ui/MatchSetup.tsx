import { useState } from "react";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import type { HomeLevel } from "../sim/data";
import { MODES, MODE_INFO, type ModeId } from "../sim/match";
import { teamsForMode } from "../sim/teams";

export interface MatchSelection {
  mode: ModeId;
  teams: [string, string];
  home: HomeLevel;
}

/** Stage 3 match setup. Competition fixtures are handled by GameApp after each result. */
export function MatchSetup({ onStart, onBack }: { onStart: (selection: MatchSelection) => void; onBack?: () => void }) {
  const [mode, setMode] = useState<ModeId>("T20");
  const [player, setPlayer] = useState("india");
  const [opponent, setOpponent] = useState("australia");
  const [home, setHome] = useState<HomeLevel>("NORMAL");
  const teams = teamsForMode(mode);
  const playerTeam = teams.find((t) => t.id === player) ?? teams[0]!;
  const opponentTeam = teams.find((t) => t.id === opponent && t.id !== playerTeam.id) ?? teams.find((t) => t.id !== playerTeam.id)!;
  const pickMode = (m: ModeId) => {
    setMode(m);
    if (m === "IPL") {
      setPlayer("mumbai");
      setOpponent("chennai");
    } else if (player === "mumbai" || opponent === "chennai") {
      setPlayer("india");
      setOpponent("australia");
    }
  };
  return (
    <div className="absolute inset-0 z-30 overflow-y-auto bg-background/95 px-4 py-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xl" role="dialog" aria-modal="true" aria-label="Choose a match">
      <div className="mx-auto w-full max-w-3xl pb-8">
        <div className="flex items-center gap-3">
          {onBack && <button type="button" onClick={onBack} aria-label="Back to menu" className="grid size-11 place-items-center rounded-xl border border-border bg-card active:scale-95"><ChevronLeft className="size-5" /></button>}
          <div className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground"><Trophy className="size-6" /></div>
          <div>
            <h1 className="font-display text-4xl leading-none font-bold tracking-wide">WORLD OF CRICKET</h1>
            <p className="mt-1 text-sm text-muted-foreground">Choose your match. Every mode plays by the same ball-by-ball rules.</p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Game mode">
          {MODES.filter((id) => id !== "LEAGUE").map((id) => {
            const info = MODE_INFO[id];
            const selected = id === mode;
            return (
              <button key={id} type="button" role="radio" aria-checked={selected} onClick={() => pickMode(id)} className={`min-h-20 rounded-xl border p-3 text-left active:scale-[0.98] ${selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-card-foreground"}`}>
                <div className="font-display text-xl leading-none font-bold tracking-wide">{info.short}</div>
                <div className={`mt-1 text-xs ${selected ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{info.overs == null ? (id === "TEST" ? "2 innings each" : "Open play") : `${info.overs} over${info.overs === 1 ? "" : "s"}`}</div>
              </button>
            );
          })}
        </div>

        <p className="mt-3 rounded-xl border border-border bg-glass p-3 text-sm text-muted-foreground">{MODE_INFO[mode].description}</p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold tracking-widest text-muted-foreground">
            {mode === "PVP" ? "PLAYER 1" : "YOUR TEAM"}
            <select value={playerTeam.id} onChange={(e) => setPlayer(e.target.value)} className="mt-2 h-12 w-full rounded-xl border border-border bg-card px-3 font-sans text-base font-semibold text-card-foreground">
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold tracking-widest text-muted-foreground">
            {mode === "PVP" ? "PLAYER 2" : mode === "TOURNAMENT" || mode === "IPL" ? "FIRST OPPONENT" : "OPPONENT"}
            <select value={opponentTeam.id} onChange={(e) => setOpponent(e.target.value)} className="mt-2 h-12 w-full rounded-xl border border-border bg-card px-3 font-sans text-base font-semibold text-card-foreground">
              {teams.filter((t) => t.id !== playerTeam.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        </div>

        <div className="mt-5">
          <div className="text-xs font-semibold tracking-widest text-muted-foreground">HOME ADVANTAGE</div>
          <div className="mt-2 grid grid-cols-4 gap-1 rounded-xl border border-border bg-card p-1" role="radiogroup" aria-label="Home advantage">
            {(["OFF", "LOW", "NORMAL", "HIGH"] as const).map((level) => (
              <button key={level} type="button" role="radio" aria-checked={home === level} onClick={() => setHome(level)} className={`h-11 rounded-lg font-display text-base font-bold ${home === level ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{level}</button>
            ))}
          </div>
        </div>

        <button type="button" onClick={() => onStart({ mode, teams: [playerTeam.name, opponentTeam.name], home })} className="mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary font-display text-2xl font-bold tracking-wider text-primary-foreground active:scale-[0.99]">
          {mode === "PVP" ? "START 2-PLAYER MATCH" : mode === "PRACTICE" ? "START PRACTICE" : "START MATCH"}<ChevronRight className="size-6" />
        </button>
        <p className="mt-3 text-center text-xs text-muted-foreground">Wankhede Stadium · automatic pitch · settings and progress stay on this device</p>
      </div>
    </div>
  );
}
