import { Crosshair, Flag, Settings as SettingsIcon } from "lucide-react";
import { TIMING_WINDOWS } from "../sim/timing";
import type { Game } from "../view/Game";
import { BattingOverlay } from "./BattingOverlay";
import { BowlingPanel } from "./BowlingPanel";
import type { HudState, ReviewView } from "./store";

const REVIEW_TABS: { id: ReviewView; label: string }[] = [
  { id: "hawk", label: "HAWK-EYE" },
  { id: "pitch", label: "PITCH MAP" },
  { id: "wagon", label: "WAGON WHEEL" },
];

const GRADE_TONE: Record<string, string> = {
  PERFECT: "bg-primary text-primary-foreground",
  GOOD: "bg-good text-good-foreground",
  EARLY: "bg-glass text-foreground border border-border",
  LATE: "bg-glass text-foreground border border-border",
};

function OverBalls({ over }: { over: string[] }) {
  const empty = Math.max(0, 6 - over.filter((b) => b !== "WD" && b !== "NB" && !b.startsWith("WD") && !b.startsWith("NB")).length);
  return (
    <div className="flex max-w-[62vw] flex-wrap gap-1.5" aria-label="This over">
      {over.map((b, i) => {
        const tone = b === "W" ? "border-bad bg-bad text-bad-foreground" : b === "4" || b === "6" ? "border-primary bg-primary text-primary-foreground" : b.includes("WD") || b.includes("NB") ? "border-primary text-primary" : "border-border bg-glass text-foreground";
        return <span key={i} className={`grid size-7 place-items-center rounded-full border px-1 font-display text-xs font-bold ${tone}`}>{b}</span>;
      })}
      {Array.from({ length: empty }, (_, i) => <span key={`empty-${i}`} className="grid size-7 place-items-center rounded-full border border-border font-display text-sm text-transparent">·</span>)}
    </div>
  );
}

const WICKETS = new Set(["BOWLED", "CAUGHT", "CAUGHT BEHIND", "LBW", "STUMPED", "RUN OUT", "HIT WICKET"]);
/** The big on-screen call: SIX!, FOUR! and WICKET! stand out; everything else keeps its own text. */
function bigLabel(b: NonNullable<HudState["banner"]>): { text: string; sub: string; big: boolean } {
  if (b.text === "SIX" || b.text === "FOUR") return { text: `${b.text}!`, sub: b.sub, big: true };
  if (WICKETS.has(b.text)) return { text: "WICKET!", sub: b.sub ? `${b.text} · ${b.sub}` : b.text, big: true };
  return { text: b.text, sub: b.sub, big: false };
}
const ballsOf = (overs: string) => {
  const [o, b] = overs.split(".");
  return Number(o) * 6 + Number(b ?? 0);
};

export function Hud({ hud, game, onSettings }: { hud: HudState; game: Game; onSettings: () => void }) {
  const q = hud.quality;
  const w = TIMING_WINDOWS[hud.difficulty];
  const blocked = !!hud.inningsBreak || !!hud.result;
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <BattingOverlay hud={hud} />
      <div className="flex items-start justify-between gap-2">
        <div className="pointer-events-auto min-w-0 max-w-md flex-1 rounded-xl border border-border bg-glass px-3 py-2 backdrop-blur-md">
          <div className="flex items-baseline gap-2 font-display leading-none">
            <span className="max-w-28 truncate text-sm font-semibold tracking-wider text-muted-foreground">{hud.teams[hud.battingTeam].toUpperCase()}</span>
            <span className="text-3xl font-bold tabular-nums" data-testid="score">{hud.runs}/{hud.wickets}</span>
            <span className="text-lg font-semibold text-muted-foreground tabular-nums">({hud.overs})</span>
            {ballsOf(hud.overs) > 0 && <span className="text-xs font-semibold tracking-wider text-muted-foreground tabular-nums" data-testid="run-rate">CRR {((hud.runs * 6) / ballsOf(hud.overs)).toFixed(2)}</span>}
            <span className="ml-auto rounded bg-secondary px-1.5 py-0.5 text-xs font-semibold tracking-wider text-secondary-foreground" data-testid="quality-chip">{q.level}{q.mode === "AUTO" ? " · AUTO" : ""} · {q.fps} FPS</span>
          </div>
          <div className="mt-1 flex items-center gap-2 truncate text-xs text-muted-foreground">
            <span className="truncate">{hud.competitionLabel ? `${hud.competitionLabel} · ` : ""}{hud.modeName} · {hud.ground}</span>
            {hud.role === "bowl" && <span className="shrink-0 rounded bg-primary px-1 font-semibold text-primary-foreground" data-testid="role-chip">YOU BOWL</span>}
            {hud.home !== "OFF" && <span className="shrink-0 rounded bg-primary/15 px-1 font-semibold text-primary">HOME {hud.home}</span>}
          </div>
          {hud.target != null && <div className="mt-1 text-xs font-semibold text-primary">Target {hud.target} · need {Math.max(0, hud.target - hud.runs)} from {hud.ballsLeft ?? "—"} balls{hud.requiredRate != null ? ` · RRR ${hud.requiredRate.toFixed(1)}` : ""}</div>}
        </div>
        <div className="flex shrink-0 gap-2">
          {hud.mode === "TEST" && hud.started && !blocked && <button type="button" onClick={() => game.declareInnings()} aria-label="Declare innings" className="pointer-events-auto grid size-11 place-items-center rounded-xl border border-border bg-glass backdrop-blur-md active:scale-95"><Flag className="size-5" /></button>}
          {hud.canReview && !hud.review && !blocked && <button type="button" onClick={() => game.toggleReview()} aria-label="Ball tracking" className="pointer-events-auto grid size-11 place-items-center rounded-xl border border-border bg-glass backdrop-blur-md active:scale-95"><Crosshair className="size-5" /></button>}
          <button type="button" onClick={onSettings} aria-label="Settings" className="pointer-events-auto grid size-11 place-items-center rounded-xl border border-border bg-glass backdrop-blur-md active:scale-95"><SettingsIcon className="size-5" /></button>
        </div>
      </div>

      <div className="mt-2 flex items-start justify-between gap-2">
        <OverBalls over={hud.over} />
        {hud.bowler && <div className="rounded-lg border border-border bg-glass px-2.5 py-1 text-right backdrop-blur-md" data-testid="bowler-card"><div className="font-display text-base leading-none font-bold tracking-wide text-primary">{hud.bowler.tag}</div><div className="text-[11px] text-muted-foreground tabular-nums">{hud.bowler.kph} km/h</div></div>}
      </div>

      {hud.banner && (() => {
        const L = bigLabel(hud.banner);
        const tone = hud.banner.tone === "good" ? "text-primary" : hud.banner.tone === "bad" ? "text-bad" : "text-foreground";
        return <div key={hud.banner.key} className="hud-banner mt-3 self-center text-center" data-testid="banner"><div className={`font-display leading-none font-bold tracking-wide drop-shadow-lg ${L.big ? "text-7xl" : "text-5xl"} ${tone}`} style={L.big ? { textShadow: "0 4px 24px rgba(0,0,0,0.55)" } : undefined}>{L.text}</div>{L.sub && <div className="mt-1 font-display text-lg font-semibold tracking-wider text-foreground/90">{L.sub}</div>}</div>;
      })()}
      {hud.replay && <div className="pointer-events-none mt-3 self-center rounded-full border border-border bg-glass px-4 py-1 text-center font-display text-lg font-bold tracking-widest backdrop-blur-md" data-testid="replay-badge"><span className="text-primary">● REPLAY</span> <span className="text-xs font-semibold text-muted-foreground">tap to skip</span></div>}
      {hud.grade && <div key={hud.grade.key} className={`hud-grade absolute -translate-x-1/2 rounded-full px-3 py-1 font-display text-lg font-bold tracking-wider shadow-lg ${GRADE_TONE[hud.grade.text] ?? ""}`} style={{ left: hud.grade.x, top: hud.grade.y }} data-testid="grade">{hud.grade.text}</div>}

      <div className="flex-1" />

      {!hud.started && hud.ready && (
        <div className="pointer-events-auto mx-auto mb-3 w-full max-w-sm rounded-2xl border border-border bg-glass p-4 backdrop-blur-md">
          <div className="font-display text-3xl leading-none font-bold tracking-wide">{hud.modeName.toUpperCase()}</div>
          <div className="mt-1 text-sm text-muted-foreground">{hud.teams[0]} vs {hud.teams[1]} · {hud.ground}</div>
          {hud.role === "bowl" ? <ul className="mt-3 space-y-1 text-sm"><li>You bowl this innings. Pick a <b>delivery type</b> and drag the ring on the <b>pitch map</b> to aim.</li><li><b>Swipe the curve bar</b> for swing or spin, then press <b>BOWL</b>.</li><li>Tap as the bar crosses the <b>bright zone</b>: a perfect release lands where you aimed.</li><li>Set your <b>field</b> between balls; drag fielders into the gaps.</li></ul> : <ul className="mt-3 space-y-1 text-sm"><li><b>Press and hold</b> to lift the bat. <b>Let go</b> to swing.</li><li>Hold longer = harder; hold nearly a second to loft it. Drag while holding to aim, or let timing aim: early goes leg side, late goes off side.</li><li>Let go as the white ring closes on the orange one (±{w.perfect} ms is perfect). A quick tap defends.</li><li>Drag <b>up</b> while holding to loft it. The arrow turns green through a gap in the field.</li></ul>}
          <div className="mt-3 text-xs text-muted-foreground" data-testid="bench-status">{q.testing ? `Checking this device's speed… trying ${q.level}` : q.mode === "AUTO" ? `Graphics: ${q.level} (chosen for this device)` : `Graphics: ${q.level}`}</div>
          <button type="button" onClick={() => game.start()} className="mt-3 h-12 w-full rounded-xl bg-primary font-display text-xl font-bold tracking-wider text-primary-foreground active:scale-[0.98]">PLAY</button>
        </div>
      )}

      {hud.flyin && <button type="button" onClick={() => game.skipFlyin()} className="pointer-events-auto mx-auto mb-2 h-11 rounded-full border border-border bg-glass px-5 font-display text-base font-bold tracking-widest backdrop-blur-md">SKIP INTRO</button>}

      {hud.review && !blocked && (
        <div className="pointer-events-auto mx-auto w-full max-w-md rounded-xl border border-border bg-glass p-2 backdrop-blur-md landscape:mx-0 landscape:max-w-80" data-testid="review">
          <div className="flex items-center justify-between gap-2 px-1"><div className="font-display text-lg leading-none font-bold tracking-wider">{hud.review.lbw ? "LBW REVIEW" : "BALL TRACKING"} <span className="text-primary">· {hud.review.tag}</span></div>{hud.review.verdict && <span className={`rounded px-2 py-0.5 font-display text-lg font-bold tracking-wider ${hud.review.verdict === "OUT" ? "bg-bad text-bad-foreground" : "bg-good text-good-foreground"}`} data-testid="verdict">{hud.review.verdict}</span>}</div>
          {!hud.review.lbw && <div role="tablist" aria-label="Tracking view" className="mt-2 grid grid-cols-3 gap-1">{REVIEW_TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={hud.review?.view === t.id} onClick={() => game.setReviewView(t.id)} className={`h-11 rounded-lg font-display text-sm font-bold tracking-wider ${hud.review?.view === t.id ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>{t.label}</button>)}</div>}
          <dl className="mt-2 grid gap-1 text-sm">{hud.review.rows.length === 0 && <div className="px-1 text-muted-foreground">Nothing to show yet.</div>}{hud.review.rows.map((r) => <div key={r.label} className="flex items-center justify-between rounded-md bg-background/50 px-2 py-1"><dt className="text-xs font-semibold tracking-widest text-muted-foreground">{r.label}</dt><dd className={`font-display text-base font-bold tracking-wide ${hud.review?.lbw ? (r.ok ? "text-good" : "text-bad") : "text-foreground"}`}>{r.value}</dd></div>)}</dl>
          <button type="button" onClick={() => game.closeReview()} className="mt-2 h-11 w-full rounded-lg bg-primary font-display text-base font-bold tracking-wider text-primary-foreground">{hud.review.lbw ? "CONTINUE" : "RESUME PLAY"}</button>
        </div>
      )}

      {hud.started && !hud.review && !hud.flyin && !blocked && !hud.replay && hud.role === "bowl" && hud.bowl && <BowlingPanel bowl={hud.bowl} game={game} />}
      {hud.started && !hud.review && !hud.flyin && !blocked && hud.role === "bat" && <div className="pointer-events-auto mx-auto w-full max-w-md rounded-xl border border-border bg-glass px-3 pt-1.5 pb-1 backdrop-blur-md landscape:mx-0 landscape:max-w-64"><div className="flex items-center justify-between text-[11px] font-semibold tracking-widest text-muted-foreground"><span>FOOTWORK</span><span className="text-foreground" data-testid="shot-name">{hud.shot}</span></div><input type="range" min={-100} max={100} step={1} value={Math.round(hud.footwork * 100 * (hud.lefty ? -1 : 1))} onChange={(e) => game.setFootwork((Number(e.target.value) / 100) * (hud.lefty ? -1 : 1))} aria-label="Footwork: move across the crease" className="footwork-slider block w-full" /></div>}
    </div>
  );
}
