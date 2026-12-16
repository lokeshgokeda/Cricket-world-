import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/600.css";
import { loadSettings } from "../settings";
import { Competition } from "../sim/competition";
import { TIERS, activeKit, applyReward, bowlsFirst, groundForMatch, matchReward, performanceBonus, seasonPool, seasonReward, sumRewards, upgradeEffects, winSeason, type LeagueOvers, type Profile } from "../sim/league";
import { MODES, type ModeId } from "../sim/match";
import { makeRng } from "../sim/rng";
import { teamsForMode } from "../sim/teams";
import { Game, type GameConfig } from "../view/Game";
import { Hud } from "./Hud";
import { LeagueHub, type SeasonSummary } from "./LeagueHub";
import { loadProfile, saveProfile } from "./leagueStorage";
import { MainMenu } from "./MainMenu";
import { MatchOverlay, type CompetitionSummary, type RewardSummary } from "./MatchOverlay";
import { MatchSetup, type MatchSelection } from "./MatchSetup";
import { SettingsSheet } from "./SettingsSheet";
import { HudStore } from "./store";

interface MatchSession {
  key: number;
  cfg: GameConfig;
}
type Screen = "menu" | "league" | "setup" | null;
/** The Cricket League season in progress. Lives in memory; coins, XP and upgrades are saved. */
interface LeagueRun {
  tierIndex: number;
  overs: LeagueOvers;
}
/** One Cricket League match: the tier's stadium, the player's upgrades and kit, and who bats first this round. */
function leagueConfig(profile: Profile, tierIndex: number, overs: LeagueOvers, c: Competition, seed: number, label: string): GameConfig {
  const tier = TIERS[tierIndex]!;
  const round = c.history.length;
  return { groundId: groundForMatch(tier, round), pitch: "AUTO", mode: "LEAGUE", teams: [c.player, c.opponent], home: "NORMAL", competitionLabel: label, seed, skipIntro: true, overs, opponentDifficulty: tier.difficulty, bowling: true, bowlFirst: bowlsFirst(round), effects: upgradeEffects(profile), kit: activeKit(profile), look: profile.look, playerName: profile.name };
}
function initialSession(): MatchSession {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("mode")?.toUpperCase();
  const mode = (MODES as readonly string[]).includes(requested ?? "") ? (requested as ModeId) : "PRACTICE";
  const seed = Number(params.get("seed")) || 75;
  return { key: 0, cfg: { groundId: params.get("ground") ?? "wankhede", pitch: "AUTO", mode, teams: ["India", "Australia"], home: "NORMAL", seed, autoplay: params.has("auto"), skipIntro: params.has("play") } };
}

/** The whole game: a 3D canvas with flat menus and HUD. Runs entirely in the browser. */
export default function GameApp() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [store] = useState(() => new HudStore());
  const [session, setSession] = useState<MatchSession>(initialSession);
  const [game, setGame] = useState<Game | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [screen, setScreen] = useState<Screen>(() => (new URLSearchParams(window.location.search).has("play") ? null : "menu"));
  const setupOpen = screen !== null;
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const [lastReward, setLastReward] = useState<RewardSummary | null>(null);
  const leagueRef = useRef<LeagueRun | null>(null);
  const autoStart = useRef(new URLSearchParams(window.location.search).has("play"));
  const competitionRef = useRef<Competition | null>(null);
  const recordedMatch = useRef(-1);
  const [, setCompetitionTick] = useState(0);
  const hud = useSyncExternalStore(store.subscribe, store.get, store.get);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const g = new Game(host, store, loadSettings(), session.cfg);
    setGame(g);
    void g.init().then(() => {
      if (autoStart.current) g.start();
    });
    const params = new URLSearchParams(window.location.search);
    if (import.meta.env.DEV || params.has("debug")) (window as unknown as { __game: unknown }).__game = g.debug();
    return () => {
      g.dispose();
      setGame(null);
    };
  }, [store, session]);

  const blocked = settingsOpen || setupOpen || !!hud.inningsBreak || !!hud.result;
  useEffect(() => {
    game?.setPaused(blocked);
  }, [game, blocked]);

  useEffect(() => saveProfile(profile), [profile]);

  useEffect(() => {
    const c = competitionRef.current;
    if (!c || !hud.result || recordedMatch.current === session.key) return;
    const won = hud.result.playerWon === true;
    c.recordResult(won);
    recordedMatch.current = session.key;
    const run = leagueRef.current;
    if (run && hud.mode === "LEAGUE") {
      const tier = TIERS[run.tierIndex]!;
      const bonus = performanceBonus(hud.stats);
      const match = sumRewards(matchReward(tier, won), bonus);
      const title = c.done && c.champion === c.player;
      const total = { coins: match.coins + (title ? seasonReward(tier).coins : 0), xp: match.xp + (title ? seasonReward(tier).xp : 0), bonus: { coins: bonus.coins, xp: bonus.xp } };
      setProfile((p) => {
        const paid = applyReward(p, match);
        return title ? applyReward(winSeason(paid, run.tierIndex), seasonReward(tier)) : paid;
      });
      setLastReward(total);
    }
    setCompetitionTick((n) => n + 1);
  }, [hud.result, hud.mode, hud.stats, session.key]);

  const startMatch = (selection: MatchSelection) => {
    const seed = Date.now() & 0xffffff;
    let teams = selection.teams;
    let label: string | null = null;
    if (selection.mode === "TOURNAMENT" || selection.mode === "SERIES" || selection.mode === "IPL") {
      const names = teamsForMode(selection.mode).map((t) => t.name);
      // Put the selected teams first so the opening fixture honours the setup screen.
      const ordered = [selection.teams[0], selection.teams[1], ...names.filter((n) => n !== selection.teams[0] && n !== selection.teams[1])];
      const c = new Competition(selection.mode, selection.teams[0], ordered, makeRng(seed ^ 0x1a1));
      competitionRef.current = c;
      teams = [selection.teams[0], c.opponent];
      label = c.label;
      recordedMatch.current = -1;
    } else competitionRef.current = null;
    leagueRef.current = null;
    setLastReward(null);
    autoStart.current = true;
    setScreen(null);
    setSession((old) => ({ key: old.key + 1, cfg: { groundId: "wankhede", pitch: "AUTO", mode: selection.mode, teams, home: selection.home, competitionLabel: label, seed, skipIntro: true } }));
  };
  const startSeason = (tierIndex: number, team: string, overs: LeagueOvers) => {
    const tier = TIERS[tierIndex]!;
    const seed = Date.now() & 0xffffff;
    const c = new Competition("LEAGUE", team, seasonPool(tier, team), makeRng(seed ^ 0x1a1));
    competitionRef.current = c;
    leagueRef.current = { tierIndex, overs };
    recordedMatch.current = -1;
    setLastReward(null);
    setProfile((p) => ({ ...p, team, overs }));
    autoStart.current = true;
    setScreen(null);
    setSession((old) => ({ key: old.key + 1, cfg: leagueConfig({ ...profile, team, overs }, tierIndex, overs, c, seed, `${tier.name} · ${c.label}`) }));
  };
  const replay = () => {
    autoStart.current = true;
    setSession((old) => ({ key: old.key + 1, cfg: { ...old.cfg, seed: (old.cfg.seed ?? 75) + 1 } }));
  };
  const nextMatch = () => {
    const c = competitionRef.current;
    if (!c || c.done) return;
    const run = leagueRef.current;
    const label = run ? `${TIERS[run.tierIndex]!.name} · ${c.label}` : c.label;
    autoStart.current = true;
    setLastReward(null);
    setScreen(null);
    setSession((old) => ({ key: old.key + 1, cfg: run ? leagueConfig(profile, run.tierIndex, run.overs, c, (old.cfg.seed ?? 75) + 1, label) : { ...old.cfg, teams: [c.player, c.opponent], competitionLabel: label, seed: (old.cfg.seed ?? 75) + 1 } }));
  };
  const c = competitionRef.current;
  const competition: CompetitionSummary | null = c ? { done: c.done, champion: c.champion, player: c.player, reward: leagueRef.current ? lastReward : null, trophy: !!leagueRef.current && c.done && c.champion === c.player, label: c.label, seriesScore: c.seriesScore, table: c.table, history: [...c.history] } : null;
  const run = leagueRef.current;
  const season: SeasonSummary | null = c && run && !c.done ? { tierIndex: run.tierIndex, label: c.label, opponent: c.opponent, player: c.player, overs: run.overs, table: c.table } : null;

  return (
    <div className="fixed inset-0 overflow-hidden bg-background font-sans text-foreground select-none">
      <div ref={hostRef} className="absolute inset-0" />
      {game && <Hud hud={hud} game={game} onSettings={() => setSettingsOpen(true)} />}
      {game && settingsOpen && <SettingsSheet hud={hud} game={game} onClose={() => setSettingsOpen(false)} />}
      {game && !setupOpen && <MatchOverlay hud={hud} game={game} competition={competition} onReplay={replay} onChangeMode={() => setScreen(hud.mode === "LEAGUE" ? "league" : "setup")} onNextMatch={nextMatch} />}
      {screen === "menu" && <MainMenu profile={profile} onLeague={() => setScreen("league")} onQuickPlay={() => setScreen("setup")} />}
      {screen === "league" && <LeagueHub profile={profile} season={season} onProfile={setProfile} onStart={startSeason} onContinue={nextMatch} onBack={() => setScreen("menu")} />}
      {screen === "setup" && <MatchSetup onStart={startMatch} onBack={() => setScreen("menu")} />}
      {!hud.ready && !setupOpen && <div className="absolute inset-0 grid place-items-center bg-background"><div className="text-center"><div className="font-display text-4xl font-bold tracking-wide">WORLD OF CRICKET</div><div className="mt-2 text-sm text-muted-foreground">Preparing the ground…</div></div></div>}
    </div>
  );
}
