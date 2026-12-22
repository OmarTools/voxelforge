# VoxelForge enhancement notes

## Added
- **README screenshots, MCP quick start and MIT license** (`README.md`, `LICENSE`,
  `docs/assets/screenshots/`, `package.json`, `electron-builder.yml`): the README now opens
  with a 14-image gallery of real 1600x900 captures from the shipped single-file build -
  the main menu, studio, model workbench and Script Studio plus ten playable templates -
  and shows the Publish panel and AI control panel in their sections. A new **Quick start:
  connect an AI copilot over MCP** walks through starting `mcp/voxelforge-mcp.mjs`, turning
  on the in-game bridge, pasting the client config for Claude Desktop or OpenCode, and
  asking an agent to play or build. The project is now released under the MIT License:
  `LICENSE` added (Copyright (c) 2026 OmarTools), `"license": "MIT"` in `package.json`, the
  README badge and License section updated, and the existing v1.1.0 release notes corrected.
  Code and release artifacts are unchanged by this documentation pass.
- **Desktop EXE, single-file HTML and tagged releases** (`electron/main.cjs`,
  `electron-builder.yml`, `scripts/build-single.mjs`, `scripts/generate-icon.mjs`,
  `.github/workflows/release.yml`): `npm run build:exe` produces a portable Windows x64
  executable and `npm run build:single` writes one double-clickable
  `release/VoxelForge-<version>.html` with the app, styles and standalone player runtime
  inlined. The Electron shell serves the Vite bundle from a private secure `app://voxelforge`
  scheme, so IndexedDB saves, publishing exports and the local MCP bridge work without a web
  server; the MCP server's origin allowlist now accepts that exact packaged origin (never an
  opaque `file://` origin). `Publisher.fetchRuntime()` prefers the inlined runtime when
  present, so exporting standalone games also works from the single-file build. Pushing a
  `v*` tag (or manually running the Release workflow) tests, builds and attaches both
  artifacts to a GitHub Release.
- **Themed loot and weighted block drops** (`engine/world/Loot.ts`,
  `engine/world/Blocks.ts`, `engine/game/Game.ts`, `tests/loot.test.ts`): chests now roll one
  of five weighted tables — ruins, village, dungeon, cave and nether — chosen from the world
  biome and depth. Rolls are seeded from the saved world seed plus the chest's block
  position, so looting the same chest always gives the same items, duplicate picks merge and
  unknown item keys are ignored. Coal ore drops 1–3 coal, redstone ore drops 2–4 dust and
  gravel keeps a 10% chance of a buried bone. Block definitions can now declare independent
  `drops` entries with `chance`, `min` and `max`; blocks without a table keep the existing
  single `drop` string, `drop: 'none'` still means nothing, and the instant chest interaction
  is unchanged.
- **VoxelScript presentation and regions** (`engine/scripting/ScriptRuntime.ts`,
  `engine/scripting/ScriptWorldTools.ts`, `engine/scripting/ScriptTypes.ts`,
  `engine/game/HUD.ts`, `engine/game/Game.ts`, `engine/game/ScriptUI.ts`,
  `style.css`, `tests/scripting.test.ts`): scripts can show a large `title` with subtitle
  and duration, a separate scripted `bossbar` (which stacks below an entity boss bar), a
  persistent `sidebar`, and a right-side `timer`; `timer(seconds)` ticks a live m:ss
  countdown and `timer('text')` is static, and passing `null` hides each overlay.
  `region(name, box, callbacks)` registers per-load enter/leave/inside triggers checked ten
  times per second, with 64-region and 10-line caps. Presentation clears on every script
  load and regions are rebuilt on recompile, so applying a project or reloading a save
  cannot leave stale HUD elements or triggers behind. Visual rules gain **Show title**,
  **Show boss bar**, **Show sidebar** and **Show timer** actions with hide toggles, and the
  Script Studio help and **Arena HUD** example cover the API.
- **VoxelScript world tools** (`engine/scripting/ScriptWorldTools.ts`,
  `engine/scripting/ScriptRuntime.ts`, `engine/scripting/ScriptTypes.ts`,
  `engine/game/Game.ts`, `engine/game/ScriptUI.ts`, `tests/scripting.test.ts`): scripts can
  now read `getBlock`, `height` and `biome`, place with `setBlock`, build with `fill`
  (including hollow shells), and carve with `explode`; `after(seconds, fn)` adds a
  cancellable one-shot timer. Visual rules gain **Set block**, **Fill blocks** and
  **Explode** actions with absolute/relative coordinates, a hollow option and the same
  block-key validation. Edits are clamped (Y 0–95, X/Z ±1,000,000), fills are capped at
  8,192 cells, chunks generate on demand, and every change relays through the normal world
  edit path so multiplayer is preserved. `place` events now carry `x`/`y`/`z`; the Script
  Studio API help and a **Build & blast** example cover the new calls.
- **Blockbench box UV, mirror UV and mesh import** (`engine/blockbench/BBModel.ts`,
  `engine/blockbench/BBModelLoader.ts`, `engine/blockbench/BBModelEdit.ts`,
  `tests/bbmodel.test.ts`): `.bbmodel` cubes can now use Blockbench's standard box unwrap
  (`meta.box_uv` or `element.box_uv` plus `uv_offset`) instead of per-face UV rectangles,
  and mirrored UVs work both per element (`mirror_uv`, including Blockbench's east/west
  swap) and per face (`mirror`). Free-form `type: "mesh"` elements are triangulated from
  their vertex ids with per-vertex UVs and per-face textures, and mesh geometry, topology
  and UV flags now survive `exportBBModel` instead of being flattened to cubes. Explicit
  per-face UVs, UV rotation and the placeholder texture fallback are unchanged.
- **Template discovery** (`engine/game/Menus.ts`, `style.css`): the world picker gains a
  search field that matches every term across name, subtitle, description and tags, plus
  genre chips derived from each template's primary tag with live counts and an **All**
  chip. The result area (cards, empty state and "N of 28" count) refreshes in place so the
  search field keeps focus; **Esc** clears the filter, **Clear filters** recovers from an
  empty result, and arrow keys move focus between cards and wrap at the ends. The filter
  is remembered for the session only and no template data changed.
- **Java and Bedrock model import** (`engine/blockbench/VanillaModel.ts`,
  `engine/game/Game.ts`, `engine/game/StudioUI.ts`, `tests/vanillamodel.test.ts`): the
  studio model importer now accepts Java block/item JSON and Bedrock `.geo.json` as well as
  `.bbmodel`. Both formats convert into the existing canonical `BBModel` document — Java
  element faces, named textures, cull/tint and axis-angle rotations; Bedrock bone parenting
  and pivots, box UV and per-face UVs, and cube rotations — with cube/bone caps, coordinate
  clamping and readable errors for empty or unsupported files. Texture paths are not
  fetched; unresolved textures use the existing placeholder material, so no Mojang assets
  are copied. Imported models use `model:*` keys, appear in the shared model library with
  a Java / Bedrock / bbmodel label, are embedded in saves and exported projects, and can
  be exported as `.bbmodel` and imported into another project.
- **Visible studio toasts** (`engine/game/Game.ts`, `engine/game/StudioUI.ts`,
  `style.css`): while the studio is open, toasts now render in a studio-owned stack instead
  of the hidden in-game HUD. Import errors, import format confirmations, save/export
  results and publish messages are visible instead of silently discarded.
- **Gamepad support** (`engine/core/Gamepad.ts`, `engine/core/Input.ts`,
  `engine/game/Game.ts`, `engine/game/Menus.ts`, `engine/game/HUD.ts`,
  `tests/gamepad.test.ts`): standard-layout pads are polled once per frame into the same
  virtual keys, mouse buttons and look deltas that keyboard and touch already use. Left
  stick moves, right stick looks, A jumps, LT mines, B/RT places and uses, X opens the
  inventory, Y picks the targeted block, LB/RB and the D-pad switch hotbar slots, Back
  cycles the camera and Start pauses/resumes. A radial deadzone with rescaling rejects
  drift; keyboard and mouse always take precedence and the hint strip swaps to pad glyphs
  while the pad is the active device. Settings can disable polling. The mapping itself is
  a pure module covered by `tests/gamepad.test.ts`.
- **Block target and pick** (`engine/game/BlockTarget.ts`, `engine/game/Game.ts`): a
  pulsing outline marks the targeted block and a translucent, block-tinted ghost shows
  the cell a held block would fill. Both hide when the raycast misses, placing is
  disallowed or a menu is open. Middle-click (and pad Y) picks the targeted block into
  the active slot — creative refills it, survival selects a carried stack or swaps one in
  from the backpack. `placeBlock` and the ghost share one placement validator, so the
  preview never promises an illegal cell.
- **Touch-mode override** (`engine/game/TouchControls.ts`, `engine/game/Menus.ts`,
  `engine/game/HUD.ts`): the new `touchMode` setting (Auto / On / Off) persists with the
  other settings, while an explicit `?touch=1/0` link still wins for one session.
  Switching modes applies immediately to the overlay, HUD layout and hint strip, and the
  touch mine/place buttons now merge with mouse and pad state instead of overwriting it.
- **Saved-world library** (`engine/game/ProjectStore.ts`, `engine/game/Menus.ts`,
  `engine/game/Game.ts`, `engine/game/StudioUI.ts`, `style.css`): named worlds now live in
  IndexedDB with separate metadata and payload stores, so **My worlds** can list, reopen,
  export and delete them without parsing every save. The main menu shows a live count and
  the Continue card uses the project name. Studio **Save** updates the active project
  (renaming it in place), **Save As** / `Ctrl+Shift+S` forks a copy, and imports always
  create a new entry. `voxelforge.save.latest` stays as the synchronous boot mirror and
  fallback; deleting the project behind it clears the mirror so Continue cannot resurrect
  a deleted world. Legacy `voxelforge.project.*` keys migrate automatically once, and the
  90-second autosave (skipped in multiplayer) now updates the library too.
- **Save normalization** (`engine/game/SaveData.ts`, `tests/savedata.test.ts`): every save
  source — latest mirror, IndexedDB and imported `.voxelforge.json` — passes through one
  validator that rebuilds defaults and clamps edits, entity keys/positions/health, player
  vitals and inventory stacks, stats, objectives, counters, quests, waves, checkpoints,
  respawn, studio props/assets, camera and vehicle state, with collection-size caps.
  Malformed files return `null` with a friendly error instead of throwing during world
  generation; `version` is now 4 with optional `projectId`, `createdAt` and `updatedAt`.
- **Game feel** (`engine/game/Player.ts`, `engine/game/Game.ts`): coyote time (110 ms)
  and a 130 ms jump buffer make platforming forgiving; jumps, landings and damage drive
  a squash/stretch spring on the avatar; landed hits briefly slow the simulation
  (hitstop) for impact weight; camera shake now uses a trauma² curve so small hits stay
  calm and heavy ones kick.
- **Studio zen mode** (`engine/game/StudioUI.ts`, `style.css`): press `H` or the new
  **Zen** button to hide the studio dock, panels and tool strip for a clean view of the
  world; the "Show studio dock" pill (or `H` again) brings them back.
- **Gameplay block traits** (`engine/world/Blocks.ts`, `engine/game/Player.ts`,
  `engine/render/BlockTextureArt.ts`, `content/Prefabs.ts`): blocks can now carry
  `bounce`, `speedMultiplier`, `friction`, `damagePerSecond` and `checkpoint`, exposed by
  `blockTraits()`. Four new blocks use them — **Bounce Pad** (launches on landing, with
  sound, dust and squash), **Turbo Strip** (1.85× ground speed with extra grip),
  **Checkpoint Pad** (saves the respawn point with a toast and particle pulse) and
  **Spikes** (4 damage/second with the usual hurt window). Ice is now genuinely slippery
  (0.16 friction, +12% top speed). The studio palette shows a trait badge on every
  gameplay block and the block inspector lists the full trait set. Parkour Spire was
  rebuilt with real pads (3 bounce pads, 2 checkpoint pads and a base save pad) and gains a
  `pad_gauntlet` prefab; its old invisible radius checkpoints were removed.
- **Behavior presets and mounts** (`engine/entities/EntityManager.ts`,
  `content/EntityTypes.ts`, `engine/game/Game.ts`, `engine/game/StudioUI.ts`,
  `engine/game/HUD.ts`): four new authorable archetypes — **Turret** (stationary auto-aim,
  no pathing), **Hopper** (telegraphed arcing leaps with contact damage), **Boss**
  (chase → scale-pulse wind-up → leap → three-bolt fireball volley) and **Mount**
  (press R beside it to ride; ground mounts steer with WASD and gallop with Shift, air
  mounts climb with Space and dive with Shift). They reuse existing rigs (sentry bot,
  slime, stone golem, horse, ember dragon), so no assets were replaced. The studio Assets
  tab gains a **Behavior archetypes** list and the entity inspector shows readable
  behavior names instead of raw keys. A "Riding …" HUD strip lists the controls, and
  Ironhold Siege now parks an **Ironhold Charger** by the south gate. Existing entity AI
  is unchanged.
- **Model workbench** (`engine/game/ModelWorkbench.ts`,
  `engine/blockbench/BBModelEdit.ts`, `engine/blockbench/BBModelLoader.ts`,
  `engine/game/StudioUI.ts`, `style.css`): the studio's new **Models** tab opens a
  Blockbench-style editor over the viewport. It keeps models in native `.bbmodel` JSON,
  with a library of saved/imported models plus every built-in rig, a bone → cube outliner,
  live from/to/origin/rotation/inflate/visibility editing, add/duplicate/delete, a clip
  list with playback and scrubbing, and a 1:1 pixel texture painter that repaints the
  turntable live. Models save into the project as `model:*` assets, place as props, survive
  save/load, and export as `.bbmodel`; the loader now honors bone and cube visibility.
  Blank rigs start with a paintable 32×32 checker texture. Round-trip coverage lives in
  `tests/bbmodel.test.ts`.
- **Multiplayer Phase 2** (`server/index.mjs`, `server/world-store-sqlite.mjs`,
  `src/net/protocol.ts`, `src/net/NetClient.ts`, `src/net/MultiplayerRuntime.ts`): the shared
  world now persists to a WAL SQLite database (`open.sqlite`) with a snapshot on every save,
  48 h retention (512 max) and a one-time import of the legacy `open.json`. Guests stay
  anonymous while a member token in `localStorage` gives a durable identity — the server keeps
  only its SHA-256 prefix — and operators get a **Members** overlay to allow/unallow, op/deop
  and add by name or id. Full shards put joins in a FIFO queue with live positions and
  stale-entry expiry, and `GET /servers.json` publishes a secret-free directory entry.
  Capacity defaults to 16 (max 32); invite rooms stay at 8. Server tests cover migration,
  retention, accounts and queueing.
- **Real lighting engine** (`src/engine/world/Lighting.ts`). Sky light and block light
  flood-fill across chunk borders and update incrementally when blocks are placed or
  broken. Blocks' `light` values (torch, lantern, glowstone, lava, crystal, towers…) were
  defined and even shown in the Studio, but nothing used them; now they light the world.
  Overhangs, cave mouths and windowed rooms get soft gradients instead of a hard column test.
- **Smooth per-vertex lighting** in the mesher, plus a fix for the AO quad-diagonal
  artifact (a dark corner no longer smears across a whole face).
- **Day/night-aware block light** via a small Lambert shader patch (`render/WorldLight.ts`):
  warm torch glow that matters at night and in caves and fades under strong daylight.
- **Tests** (`npm test`): a fuzz test that checks the incremental lighting against a
  brute-force oracle, and an end-to-end world/mesher test.

## Performance (identical 81-chunk worlds, Node)
| | before | after |
|---|---|---|
| Remesh all chunks | 721 ms | 123 ms (5.9x) |
| Mine/place a block + remesh | 9.7 ms | 1.8 ms (5.5x) |
| `getBlock` x 2M | 109 ms | 40 ms (2.7x) |
| Chunk geometry memory | 31.1 MB | 19.8 MB (-36%) |
| Terrain+light+mesh, 9x9 chunks | 1424 ms | 557 ms (2.5x) |

Bulk block placement into open sky is ~2-3x slower per block (about +1-2 us each): the cost of real lighting.

Causes fixed: string-keyed chunk lookup on every voxel read, per-face temporary arrays,
Map lookups for block properties, chunks being meshed several times as neighbours
streamed in, and a per-frame allocation+sort whenever any out-of-range chunk was dirty.

## Fixed
- **MCP bridge security**: it sent `Access-Control-Allow-Origin: *` with no auth by default
  and parsed any POST as JSON, so any website could drive your editor (a `text/plain` POST
  needs no preflight). It now rejects non-loopback origins and unknown Host headers
  (DNS rebinding), compares tokens in constant time, caps the command queue, and returns
  400 for malformed JSON. See `mcp/README.md` for opt-in settings.
- Acacia canopies were sliced at chunk borders (they reach 6 blocks from the trunk).
- Autosave failures (full storage) were silent; the player is now warned once.
- Chunk-border neighbours weren't remeshed when `loadEdits` touched a border block.
- `public/engine/voxelforge-runtime.js` rebuilt so exported games get the new engine.

## Compatibility
Terrain generation is unchanged except acacia trees near chunk edges. The cave-carving
speedup was verified byte-identical on all 7 presets, so existing saves still line up.

## Known limitations / not changed
- User scripts run via `new Function` and are **not sandboxed** (full page access;
  `while(true){}` freezes the tab). Treat imported projects as trusted code. A real fix
  needs a Worker/iframe sandbox.
- Terrain generation and meshing still run on the main thread (a worker would remove
  streaming hitches but complicates the single-file exported runtime).
- Transparent blocks don't dim light, so water is not darker underwater.
- Verified: type-check, build, fuzz + e2e tests, shader anchors and GLSL compilation.
  Not verified: an actual in-browser render (no WebGL2 available in the sandbox), so
  give the lighting a visual once-over.
