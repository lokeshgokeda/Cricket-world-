import { useEffect, useRef, useState } from "react";
import { BOWL_STYLES, MAX_LEG, MAX_OFF, RELEASE_WINDOWS, STYLE_INFO, lengthLabel, type BowlStyle } from "../sim/bowling";
import { PRESET_LABEL } from "../sim/fieldPlacement";
import type { Game } from "../view/Game";
import { FieldEditor } from "./FieldEditor";
import type { BowlHud } from "./store";

const MAP_W = 128;
const MAP_H = 188;
const MAX_LEN = 12.4;
const X_SPAN = MAX_OFF - MAX_LEG;
const toX = (off: number) => ((off - MAX_LEG) / X_SPAN) * MAP_W;
const toY = (len: number) => MAP_H - (len / MAX_LEN) * MAP_H;
const GRADE_TONE: Record<string, string> = { PERFECT: "bg-primary text-primary-foreground", GOOD: "bg-good text-good-foreground", EARLY: "bg-bad text-bad-foreground", LATE: "bg-bad text-bad-foreground" };

function curveName(style: BowlStyle, c: number): string {
  if (Math.abs(c) < 0.08) return "STRAIGHT";
  if (style === "SWING") return c > 0 ? "OUTSWING" : "INSWING";
  if (style === "SPIN") return c > 0 ? "LEG SPIN" : "OFF SPIN";
  return c > 0 ? "SEAM OFF" : "SEAM IN";
}

/** Pitch map: drag the ring to choose where the ball pitches. Off side is to the right. */
function PitchMap({ bowl, game }: { bowl: BowlHud; game: Game }) {
  const ref = useRef<SVGSVGElement>(null);
  const [down, setDown] = useState(false);
  const info = STYLE_INFO[bowl.style];
  const move = (cx: number, cy: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = ((cx - r.left) / r.width) * MAP_W;
    const y = ((cy - r.top) / r.height) * MAP_H;
    game.setBowlTarget({ off: MAX_LEG + (x / MAP_W) * X_SPAN, length: ((MAP_H - y) / MAP_H) * MAX_LEN });
  };
  const [lo, hi] = info.length;
  const bands = [
    { to: 2.3, label: "YORKER" },
    { to: 4.4, label: "FULL" },
    { to: 7, label: "GOOD" },
    { to: 9, label: "SHORT" },
    { to: MAX_LEN, label: "BOUNCER" },
  ];
  let from = 0;
  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${MAP_W} ${MAP_H}`}
      className="h-[188px] w-[128px] shrink-0 touch-none rounded-lg border border-border bg-[#1f5a34]/80"
      aria-label="Pitch map: drag to place the target"
      data-testid="pitch-map"
      onPointerDown={(e) => { e.preventDefault(); ref.current?.setPointerCapture(e.pointerId); setDown(true); move(e.clientX, e.clientY); }}
      onPointerMove={(e) => down && move(e.clientX, e.clientY)}
      onPointerUp={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
    >
      <rect x={toX(-1.525)} y={0} width={toX(1.525) - toX(-1.525)} height={MAP_H} fill="#cdb98a" opacity={0.75} />
      <rect x={toX(-0.9)} y={0} width={0.6} height={MAP_H} fill="#fff" opacity={0.45} />
      <rect x={toX(0.9)} y={0} width={0.6} height={MAP_H} fill="#fff" opacity={0.45} />
      {bands.map((b, i) => {
        const y1 = toY(from);
        const y2 = toY(b.to);
        const mid = (y1 + y2) / 2;
        const out = <g key={b.label}><line x1={0} x2={MAP_W} y1={y2} y2={y2} stroke="#fff" strokeOpacity={0.35} strokeDasharray="3 3" /><text x={3} y={mid + 3} fontSize={8} fill="#fff" opacity={0.7} style={{ letterSpacing: 1 }}>{b.label}</text></g>;
        from = b.to;
        void i;
        return out;
      })}
      {/* allowed band for this style */}
      <rect x={0} y={toY(hi)} width={MAP_W} height={toY(lo) - toY(hi)} fill="#ff8a1f" opacity={0.12} />
      {/* stumps */}
      <rect x={toX(-0.114)} y={MAP_H - 3} width={toX(0.114) - toX(-0.114)} height={3} fill="#fff" />
      <circle cx={toX(bowl.target.off)} cy={toY(bowl.target.length)} r={9} fill="rgba(255,138,31,0.25)" stroke="#ff8a1f" strokeWidth={2.5} />
      <circle cx={toX(bowl.target.off)} cy={toY(bowl.target.length)} r={2.5} fill="#ff8a1f" />
    </svg>
  );
}

/** Swipe left or right to curve the ball. */
function CurvePad({ bowl, game }: { bowl: BowlHud; game: Game }) {
  const ref = useRef<HTMLDivElement>(null);
  const [down, setDown] = useState(false);
  const set = (cx: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    game.setBowlCurve(((cx - r.left) / r.width - 0.5) * 2.2);
  };
  return (
    <div
      ref={ref}
      className="relative h-11 touch-none overflow-hidden rounded-lg border border-border bg-background/60"
      role="slider"
      aria-label="Curve"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Math.round(bowl.curve * 100) / 100}
      data-testid="curve-pad"
      onPointerDown={(e) => { e.preventDefault(); ref.current?.setPointerCapture(e.pointerId); setDown(true); set(e.clientX); }}
      onPointerMove={(e) => down && set(e.clientX)}
      onPointerUp={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
    >
      <div className="absolute inset-y-0 left-1/2 w-px bg-border" />
      <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary/70" style={{ left: bowl.curve < 0 ? `${50 + bowl.curve * 50}%` : "50%", width: `${Math.abs(bowl.curve) * 50}%` }} />
      <div className="absolute top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-primary" style={{ left: `${50 + bowl.curve * 50}%` }} />
      <div className="pointer-events-none absolute inset-x-2 top-0.5 flex justify-between text-[10px] font-semibold tracking-widest text-muted-foreground"><span>◀ IN / OFF</span><span>{curveName(bowl.style, bowl.curve)}</span><span>OUT / LEG ▶</span></div>
    </div>
  );
}

/** The release meter: a bar sweeps along and the ball is best let go inside the bright zone. Tap anywhere. */
function ReleaseMeter({ bowl, game }: { bowl: BowlHud; game: Game }) {
  const m = bowl.meter;
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!m) return;
    let raf = 0;
    const tick = () => {
      const p = Math.min(1, (performance.now() - m.startedAt) / 1000 / m.seconds);
      if (bar.current) bar.current.style.left = `${p * 100}%`;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [m]);
  if (!m) return null;
  const centre = (m.idealAt / m.seconds) * 100;
  const good = (RELEASE_WINDOWS.good / 1000 / m.seconds) * 100;
  const perfect = (RELEASE_WINDOWS.perfect / 1000 / m.seconds) * 100;
  return (
    <div className="pointer-events-auto absolute inset-0 z-[6] flex items-end justify-center bg-transparent pb-[max(1rem,env(safe-area-inset-bottom))]" onPointerDown={() => game.tapRelease()} data-testid="release-meter">
      <div className="mx-3 w-full max-w-md rounded-2xl border border-border bg-glass p-3 backdrop-blur-md">
        <div className="flex items-center justify-between font-display text-sm font-bold tracking-widest"><span>TAP TO RELEASE</span><span className="text-primary">{STYLE_INFO[bowl.style].label}</span></div>
        <div className="relative mt-2 h-9 overflow-hidden rounded-full bg-background/70">
          <div className="absolute inset-y-0 bg-good/50" style={{ left: `${centre - good}%`, width: `${good * 2}%` }} />
          <div className="absolute inset-y-0 bg-primary/90" style={{ left: `${centre - perfect}%`, width: `${perfect * 2}%` }} />
          <div ref={bar} className="absolute inset-y-0 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_10px_#fff]" style={{ left: 0 }} />
        </div>
        <div className="mt-1 text-center text-xs text-muted-foreground">Early = too full · Late = short and wide · In the bright zone = exactly where you aimed</div>
      </div>
    </div>
  );
}

export function BowlingPanel({ bowl, game }: { bowl: BowlHud; game: Game }) {
  const [fieldOpen, setFieldOpen] = useState(false);
  if (bowl.stage === "runup") return <ReleaseMeter bowl={bowl} game={game} />;
  if (bowl.stage === "flight") {
    return bowl.last ? (
      <div className="pointer-events-none mx-auto mb-2 flex items-center gap-2 self-center" data-testid="release-result">
        <span className={`rounded-full px-3 py-1 font-display text-lg font-bold tracking-wider ${GRADE_TONE[bowl.last.grade] ?? ""}`}>{bowl.last.grade}</span>
        <span className="rounded-full border border-border bg-glass px-3 py-1 text-sm backdrop-blur-md">{bowl.last.note}</span>
      </div>
    ) : null;
  }
  if (fieldOpen) return <FieldEditor bowl={bowl} game={game} onClose={() => setFieldOpen(false)} />;
  const info = STYLE_INFO[bowl.style];
  return (
    <div className="pointer-events-auto mx-auto w-full max-w-md rounded-2xl border border-border bg-glass p-2 backdrop-blur-md" data-testid="bowling-panel">
      <div className="flex gap-2">
        <PitchMap bowl={bowl} game={game} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Delivery type">
            {BOWL_STYLES.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={bowl.style === s} onClick={() => game.setBowlStyle(s)} className={`h-10 rounded-lg font-display text-[13px] font-bold tracking-wide ${bowl.style === s ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>{STYLE_INFO[s].label}</button>
            ))}
          </div>
          <div className="text-[11px] leading-tight text-muted-foreground">{info.blurb} <b className="text-foreground">{lengthLabel(bowl.target.length)}</b></div>
          <CurvePad bowl={bowl} game={game} />
          <div className="mt-auto grid grid-cols-[1fr_1.4fr] gap-1.5">
            <button type="button" onClick={() => setFieldOpen(true)} className="h-12 rounded-lg border border-border font-display text-sm font-bold tracking-wider" data-testid="open-field">FIELD · {PRESET_LABEL[bowl.preset]}</button>
            <button type="button" onClick={() => game.startBowl()} className="h-12 rounded-lg bg-primary font-display text-xl font-bold tracking-wider text-primary-foreground active:scale-[0.98]" data-testid="bowl-button">BOWL</button>
          </div>
        </div>
      </div>
    </div>
  );
}
