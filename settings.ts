import type { Difficulty } from "./sim/timing";
import type { QualityLevel, QualityMode } from "./sim/quality";

export type Settings = {
  sound: boolean;
  tod: "AUTO" | "DAY" | "DUSK" | "NIGHT";
  lefty: boolean;
  difficulty: Difficulty;
  quality: QualityMode;
  autoLevel: QualityLevel;
  benchDone: boolean;
  benchMax: QualityLevel;
};

const STORAGE_KEY = "world-of-cricket-settings";

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  tod: "AUTO",
  lefty: false,
  difficulty: "MEDIUM",
  quality: "AUTO",
  autoLevel: "LOW",
  benchDone: false,
  benchMax: "LOW",
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const saved = JSON.parse(raw) as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...saved };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Settings remain available for the current session if storage is unavailable.
  }
}
