import { newProfile, parseProfile, type Profile } from "../sim/league";

/** Saved on the device only, like settings. */
const KEY = "woc3d.league.v1";

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return parseProfile(JSON.parse(raw));
  } catch {
    /* private mode or bad data: start fresh */
  }
  return newProfile();
}
export function saveProfile(p: Profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable */
  }
}
