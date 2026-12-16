import { X } from "lucide-react";
import { useState } from "react";
import { QUALITY_LEVELS, levelIndex, type QualityMode } from "../sim/quality";
import { TIMING_WINDOWS, type Difficulty } from "../sim/timing";
import type { Game } from "../view/Game";
import type { HudState } from "./store";

function Choice<T extends string>({ options, value, onPick, label }: { options: readonly T[]; value: T; onPick: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-border bg-background/60 p-1">
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={o === value} onClick={() => onPick(o)} className={`h-11 rounded-lg font-display text-base font-bold tracking-wider ${o === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

/** Full-screen settings. While it is open the 3D scene is not drawn. */
export function SettingsSheet({ hud, game, onClose }: { hud: HudState; game: Game; onClose: () => void }) {
  const q = hud.quality;
  const [warnUltra, setWarnUltra] = useState(false);
  const modes: readonly QualityMode[] = ["AUTO", ...QUALITY_LEVELS];
  const pick = (m: QualityMode) => {
    // warn before ULTRA on a device that did not pass the speed test at that level
    if (m === "ULTRA" && levelIndex(q.benchMax) < levelIndex("ULTRA")) setWarnUltra(true);
    else game.setQuality(m);
  };
  const w = TIMING_WINDOWS[hud.difficulty];
  return (
    <div className="absolute inset-0 z-20 overflow-y-auto bg-background/95 p-4 backdrop-blur-xl" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="mx-auto max-w-md">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-3xl font-bold tracking-wide">SETTINGS</h2>
          <button type="button" onClick={onClose} aria-label="Close settings" className="grid size-11 place-items-center rounded-xl border border-border bg-glass">
            <X className="size-5" />
          </button>
        </div>

        <section className="mt-5">
          <h3 className="text-xs font-semibold tracking-widest text-muted-foreground">GRAPHICS</h3>
          <div className="mt-2">
            <Choice label="Graphics level" options={modes} value={q.mode} onPick={pick} />
          </div>
          <p className="mt-2 text-sm text-muted-foreground" data-testid="quality-status">
            Now using <b className="text-foreground">{q.level}</b>
            {q.mode === "AUTO" ? " (picked automatically)" : " (your choice)"}.{" "}
            {q.tested ? `This device passed the speed test up to ${q.benchMax}.` : "The speed test has not finished on this device yet."} Gameplay is the same on every level.
          </p>
          {warnUltra && (
            <div className="mt-3 rounded-xl border border-bad/60 bg-bad/10 p-3 text-sm" role="alertdialog" aria-label="ULTRA warning">
              <p>
                <b>ULTRA may run slowly here.</b> {q.tested ? `This device only held a smooth frame rate up to ${q.benchMax}.` : "This device has not passed the speed test."}
              </p>
              <div className="mt-2 flex gap-2">
                <button type="button" className="h-11 flex-1 rounded-lg border border-border font-semibold" onClick={() => setWarnUltra(false)}>
                  Keep {q.level}
                </button>
                <button type="button" className="h-11 flex-1 rounded-lg bg-bad font-semibold text-bad-foreground" onClick={() => { setWarnUltra(false); game.setQuality("ULTRA"); }}>
                  Use ULTRA anyway
                </button>
              </div>
            </div>
          )}
        </section>
        <section className="mt-5">
          <h3 className="text-xs font-semibold tracking-widest text-muted-foreground">SOUND</h3>
          <div className="mt-2"><Choice label="Sound" options={["ON", "OFF"] as const} value={hud.sound ? "ON" : "OFF"} onPick={(v) => game.setSound(v === "ON")} /></div>
          <p className="mt-2 text-sm text-muted-foreground">Bat, ball and stump sounds, and a crowd that gets louder with the shot.</p>
        </section>
        <section className="mt-5">
          <h3 className="text-xs font-semibold tracking-widest text-muted-foreground">TIME OF DAY</h3>
          <div className="mt-2"><Choice label="Time of day" options={["AUTO", "DAY", "DUSK", "NIGHT"] as const} value={hud.tod} onPick={(v) => game.setTimeOfDay(v)} /></div>
          <p className="mt-2 text-sm text-muted-foreground">AUTO uses each ground's own lighting. It changes at the next ball.</p>
        </section>

        <section className="mt-6">
          <h3 className="text-xs font-semibold tracking-widest text-muted-foreground">BATTING HAND</h3>
          <div className="mt-2">
            <Choice label="Batting hand" options={["RIGHT", "LEFT"] as const} value={hud.lefty ? "LEFT" : "RIGHT"} onPick={(v) => game.setLefty(v === "LEFT")} />
          </div>
        </section>

        <section className="mt-6">
          <h3 className="text-xs font-semibold tracking-widest text-muted-foreground">DIFFICULTY</h3>
          <div className="mt-2">
            <Choice label="Difficulty" options={["EASY", "MEDIUM", "HARD"] as const} value={hud.difficulty} onPick={(v: Difficulty) => game.setDifficulty(v)} />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Timing: PERFECT within ±{w.perfect} ms, GOOD within ±{w.good} ms.
          </p>
        </section>

        <section className="mt-6 text-sm text-muted-foreground">
          <h3 className="text-xs font-semibold tracking-widest">DESKTOP KEYS</h3>
          <p className="mt-2">W straight · E cover · D cut · C late cut · Q flick · A pull / sweep · S or Space defend · hold Shift to loft · ← → footwork. Or drag with the mouse.</p>
        </section>
      </div>
    </div>
  );
}
