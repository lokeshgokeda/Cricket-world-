import type { QualityLevel } from "../sim/quality";

/** Everything that differs between graphics levels. Gameplay never reads this. */
export interface LevelPack {
  level: QualityLevel;
  /** cap on device pixel ratio */
  pixelRatio: number;
  /** blob = flat discs, soft = one soft shadow map for players only, real = shadow map for players and stadium */
  shadow: "blob" | "soft" | "real";
  shadowSize: number;
  /** 0 = low-poly boxes, 1 = rounded limbs, 2 = detailed */
  figureDetail: 0 | 1 | 2;
  crowd: "texture" | "figures";
  grassTexture: number;
  pitchTexture: number;
  particles: number;
  /** points in the glowing ball trail */
  trail: number;
  ballSegments: number;
  standSegments: number;
  /** extras that only the higher levels pay for. Gameplay never reads this. */
  fx: LevelFx;
}
export interface LevelFx {
  /** stepped rows of seats in the stands instead of one slope */
  steppedStands: boolean;
  /** rotating LED ads and a sweeping light on the boundary boards */
  ledAnim: boolean;
  /** the big scoreboard screen shows the live score */
  scoreboard: boolean;
  /** halo sprites on the floodlights (dusk and night) */
  floodGlow: boolean;
  /** number of clouds in the sky */
  clouds: number;
  /** number of out-of-focus lights (dusk and night) */
  bokeh: number;
  /** none = still crowd, wave = sway and a wave on sixes */
  crowdAnim: "none" | "wave";
  /** fans' flags on the first tier */
  flags: number;
  /** a soft back light that outlines the players */
  rimLight: boolean;
  /** extra pitch detail: cracks and dust */
  pitchDust: boolean;
}

/** Each level lives in its own file, fetched only when that level is chosen. */
export async function loadLevelPack(level: QualityLevel): Promise<LevelPack> {
  switch (level) {
    case "LOW":
      return (await import("./packs/low")).default;
    case "MEDIUM":
      return (await import("./packs/medium")).default;
    case "HIGH":
      return (await import("./packs/high")).default;
    case "ULTRA":
      return (await import("./packs/ultra")).default;
  }
}
