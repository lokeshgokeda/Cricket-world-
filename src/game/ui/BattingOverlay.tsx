import type { HudState } from "./store";

const TONE = { GAP: "#34d399", TIGHT: "#fbbf24", BLOCKED: "#f87171" } as const;
const R = 36;
const C = 2 * Math.PI * R;

/**
 * Drawn over the 3D view while the screen is held: a power ring around the batter that fills as you
 * hold, and an aim arrow that follows your drag. The arrow is green through a gap, amber when tight
 * and red when a fielder is on the line (a lofted shot only looks at fielders out near the rope).
 */
export function BattingOverlay({ hud }: { hud: HudState }) {
  const { aim, hold } = hud;
  if (!aim && !hold) return null;
  const full = !!hold && hold.p >= 1;
  return (
    <svg className="pointer-events-none absolute inset-0 z-[5] size-full" aria-hidden="true" data-testid="batting-overlay">
      {hold && (
        <g transform={`translate(${hold.x} ${hold.y})`}>
          <circle r={R} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={6} />
          <circle r={R} fill="none" stroke={full ? "#34d399" : "#ff8a1f"} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${hold.p * C} ${C}`} transform="rotate(-90)" />
          <text y={5} textAnchor="middle" fontSize={13} fontWeight={700} fill="#fff" style={{ fontFamily: "var(--font-display, inherit)", letterSpacing: 1 }}>{aim?.lofted ? "LOFT" : full ? "MAX" : "POWER"}</text>
        </g>
      )}
      {aim && (() => {
        const len = Math.hypot(aim.dx, aim.dy) || 1;
        const l = Math.min(170, Math.max(80, len * 1.1));
        const ux = aim.dx / len;
        const uy = aim.dy / len;
        const x1 = aim.x + ux * (R + 6);
        const y1 = aim.y + uy * (R + 6);
        const x2 = aim.x + ux * (R + 6 + l);
        const y2 = aim.y + uy * (R + 6 + l);
        const col = TONE[aim.grade];
        const hx = -uy;
        const hy = ux;
        return (
          <g>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeWidth={6} strokeLinecap="round" strokeDasharray={aim.lofted ? "2 12" : undefined} opacity={0.9} />
            <polygon points={`${x2 + ux * 14},${y2 + uy * 14} ${x2 + hx * 11},${y2 + hy * 11} ${x2 - hx * 11},${y2 - hy * 11}`} fill={col} />
            <text x={x2 + ux * 26} y={y2 + uy * 26 + 5} textAnchor="middle" fontSize={15} fontWeight={700} fill={col} stroke="rgba(0,0,0,0.55)" strokeWidth={3} paintOrder="stroke" style={{ letterSpacing: 1 }}>
              {aim.grade === "GAP" ? "GAP" : aim.blocker ? aim.blocker.toUpperCase() : "TIGHT"}
            </text>
          </g>
        );
      })()}
    </svg>
  );
}
