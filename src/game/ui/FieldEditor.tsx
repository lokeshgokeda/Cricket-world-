import { useRef, useState } from "react";
import { CIRCLE_RADIUS, STRIKER_STUMPS_Z } from "../sim/dimensions";
import { FIELD_PRESETS, MAX_OUTSIDE, MOVABLE, PRESET_LABEL, outsideCount, type FieldPreset } from "../sim/fieldPlacement";
import type { Game } from "../view/Game";
import type { BowlHud } from "./store";

/**
 * Top-down field editor for the bowling innings. The bowler's end is at the top and the batter at the
 * bottom. Drag any of the nine fielders; the rules (five outside the circle, nobody on the pitch) are
 * applied by the game, so the dot snaps to where it is allowed to be.
 */
export function FieldEditor({ bowl, game, onClose }: { bowl: BowlHud; game: Game; onClose: () => void }) {
  const R = bowl.rope + 4;
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const outside = outsideCount(bowl.slots);
  const toWorld = (cx: number, cy: number) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r) return null;
    return { x: ((cx - r.left) / r.width) * 2 * R - R, z: ((cy - r.top) / r.height) * 2 * R - R };
  };
  const S = STRIKER_STUMPS_Z;
  const c = CIRCLE_RADIUS;
  const ring = `M ${-c} ${-S} A ${c} ${c} 0 0 1 ${c} ${-S} L ${c} ${S} A ${c} ${c} 0 0 1 ${-c} ${S} Z`;
  return (
    <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-10 mx-auto flex max-h-[78%] w-full max-w-md flex-col rounded-t-2xl border border-border bg-card/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md" role="dialog" aria-label="Field placement" data-testid="field-editor">
      <div className="flex items-center justify-between">
        <div className="font-display text-xl leading-none font-bold tracking-wide">SET YOUR FIELD</div>
        <button type="button" onClick={onClose} className="h-10 rounded-lg bg-primary px-4 font-display text-base font-bold tracking-wider text-primary-foreground">DONE</button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1">
        {FIELD_PRESETS.map((p: FieldPreset) => (
          <button key={p} type="button" onClick={() => game.setFieldPreset(p)} className={`h-10 rounded-lg font-display text-xs font-bold tracking-wider ${bowl.preset === p ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>{PRESET_LABEL[p]}</button>
        ))}
      </div>
      <div className={`mt-2 text-center text-xs font-semibold ${outside >= MAX_OUTSIDE ? "text-primary" : "text-muted-foreground"}`}>{outside} of {MAX_OUTSIDE} outside the circle · drag a fielder to move him</div>
      <svg
        ref={svg}
        viewBox={`${-R} ${-R} ${2 * R} ${2 * R}`}
        className="mx-auto mt-2 aspect-square w-full max-w-[22rem] touch-none rounded-xl bg-[#2f7d4a]"
        onPointerMove={(e) => {
          if (drag == null) return;
          const w = toWorld(e.clientX, e.clientY);
          if (w) game.moveFielder(drag, w.x, w.z);
        }}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
      >
        <circle r={bowl.rope} fill="#3a9158" stroke="#fff" strokeWidth={0.7} />
        <path d={ring} fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth={0.5} strokeDasharray="2 2" />
        <rect x={-1.5} y={-S} width={3} height={2 * S} fill="#cdb98a" />
        <text y={-S - 3} textAnchor="middle" fontSize={4} fill="#fff" opacity={0.8}>BOWLER'S END</text>
        <text y={S + 6} textAnchor="middle" fontSize={4} fill="#fff" opacity={0.8}>BATTER</text>
        {bowl.slots.map((s, i) => {
          const movable = i < MOVABLE;
          return (
            <g key={s.name + i} onPointerDown={(e) => { if (!movable) return; e.preventDefault(); svg.current?.setPointerCapture(e.pointerId); setDrag(i); }} className={movable ? "cursor-grab" : ""}>
              <circle cx={s.x} cy={s.z} r={drag === i ? 4.6 : 3.6} fill={movable ? "#ff8a1f" : "#cfd8ea"} stroke="#0b0f17" strokeWidth={0.6} />
              <text x={s.x} y={s.z + 7.6} textAnchor="middle" fontSize={3.2} fill="#fff" stroke="rgba(0,0,0,0.6)" strokeWidth={0.7} paintOrder="stroke" style={{ pointerEvents: "none" }}>{s.name}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
