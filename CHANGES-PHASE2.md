# Phase 2: Cricket League upgrade

## Run it
```
bun install
bun run dev          # then open the printed URL on a phone, or use a portrait browser window
bun run lint && bun run test && bun run build
```
Main menu → CRICKET LEAGUE → pick a league and start a season. Match 1 you bat first; every second match you bowl first. Quick Play and the older modes are unchanged.

## How the new parts work
- **Batting**: press and hold (the bat lifts, the ring around you fills), drag to aim (drag **up** to loft), release on the white ring closing on the orange one. The arrow is green through a gap, amber when tight, red when a fielder is on the line. Keyboard: W E D C Q A S keys, Shift = lofted, Space = defend, arrows = footwork.
- **Bowling**: pick a delivery type, drag the ring on the pitch map, swipe the curve bar, press BOWL, then tap in the bright zone of the meter. Early release = too full, late = short and wide. FIELD opens a top-down editor with ATTACKING / BALANCED / DEFENSIVE / DEATH presets and draggable fielders (max 5 outside the circle). Keyboard: 1-6 style, arrows aim, Q/E curve, Space = bowl / release.
- **AI batter** (`sim/aiBatter.ts`): reads line and length, picks a shot, aims at gaps in *your* field, and errs by difficulty (EASY/MEDIUM/HARD = Bronze..Legend opponents). It goes through the same `resolveContact` rules as you, so it misses, edges and skies the ball for real reasons.
- **Upgrades are live** (`league.ts: upgradeEffects`): Bat = bigger sweet spot + fewer mishits, Power = harder hits, Timing = wider PERFECT/GOOD windows, Pace/Spin = faster, more accurate, more movement. Level 0 changes nothing. Kit unlocks designs; profile has a look (skin, hair, beard).
- **Rewards**: win/loss reward + a capped performance bonus (fours, sixes, wickets, perfect timings).
- **Graphics levels**: `fx` block in each pack. LOW = cheap, MEDIUM = stepped stands, animated LED boards, flood glow, clouds, crowd wave; HIGH adds the live scoreboard screen and rim light; ULTRA adds the detailed players (rounded limbs, helmet grille, knee rolls, glove cuffs, soles, kit patterns, number and name on the back), bokeh lights and flags.

## Files
New: `sim/aiBatter.ts`, `sim/bowling.ts`, `sim/fieldPlacement.ts`, `sim/data/leagueGrounds.json`, `view/atmosphere.ts`, `view/audio.ts`, `view/effects.ts`, `ui/BattingOverlay.tsx`, `ui/BowlingPanel.tsx`, `ui/FieldEditor.tsx`, `test/bowling.test.ts`, `test/league-phase2.test.ts`, `test/helpers/aiBall.ts`.

Changed: `settings.ts`, `sim/data/index.ts`, `sim/league.ts`, `sim/match.ts`, `sim/shot.ts`, `ui/GameApp.tsx`, `ui/Hud.tsx`, `ui/LeagueHub.tsx`, `ui/MatchOverlay.tsx`, `ui/SettingsSheet.tsx`, `ui/store.ts`, `view/Game.ts`, `view/cameras.ts`, `view/levels.ts`, `view/packs/*.ts`, `view/poses.ts`, `view/puppet.ts`, `view/stadium.ts`, `styles.css`, `test/cricket-rules.test.ts`, `test/league.test.ts`, `roadmap.md`.

## Not verified
See the notes in the chat reply: lint, vitest, vite build and any real device were not available when this was written.
