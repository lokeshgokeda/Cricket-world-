<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## World of Cricket: project rules

- **Engine.** The game is vanilla Three.js + TypeScript under `src/game` (the user asked for Three.js, not React Three Fiber). React is used only for the flat HUD and menus in `src/game/ui`. Why: the same game code must run in the Lovable preview and as a static site.
- **Rules are separate from the view.** `src/game/sim` is pure TypeScript: no `three`, React or DOM imports. Every outcome (delivery, timing grade, contact, flight, runs, wicket, graphics-level decisions) is decided there; `src/game/view` only draws and sequences. Why: rules must be testable without 3D.
- **V75 numbers are data, not code.** `src/game/sim/data/*.json` was extracted from the V75 `index.html`; do not hand-edit those numbers. V75 is a reference only, never patched or copied as code.
- **Tests.** Rule tests live in `src/test/cricket-rules.test.ts` (`bunx vitest run`). Add a test with each new rule.
- **Graphics levels.** One file per level in `src/game/view/packs`, loaded with dynamic `import()` through `loadLevelPack` so a level's code and assets are fetched only when that level is chosen. Level changes go through `Game.applyLevel`, which rebuilds the world and is only called between balls. Why: a LOW device must never download higher-level files.
- **Two entry points, one game.** The Lovable preview mounts `GameApp` from `src/routes/index.tsx` (`ssr: false`, lazy). The GitHub Pages build uses `pages/index.html` + `src/game/standalone.tsx` + `vite.pages.config.ts` (`bun run build:pages` → `dist-pages/`, `base: "./"`). Keep the game free of server functions, routing and absolute URLs so the static build stays valid.
- **No allocation during a ball.** Flight paths write into reused buffers, particles and players are pooled or instanced; `Game.dispose()` must free every geometry, material and texture.
- **Saves stay on the device.** Settings use `localStorage` key `woc3d.settings.v1`. No backend, no sign-in.
- **Fonts are bundled** from `@fontsource` (no remote font links). Why: the game must work offline.
- **Debug hooks.** `window.__game` (dev builds, or any build with `?debug`): `state()`, `sim(seconds)`, `shot(id, errMs, power, lofted, angleDeg)`, `setLevel(level)`, `camera(x,y,z,lookX,lookY,lookZ)`. URL params: `?play` (skip the start card), `?auto` (robot batter), `?seed=N`, `?ground=id`. The host element gets `data-scene-ready` after the first drawn frame.
- **Frame-rate reports.** Measured with Playwright at 390x780, CDP `Emulation.setCPUThrottlingRate` 4, one page per level with the level preset in `localStorage`. The sandbox has no GPU (software WebGL), so say so with the numbers.
