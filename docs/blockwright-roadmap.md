# Blockwright audit — adoption roadmap

Audit target: `C:\Users\aottw\Downloads\voxelforgenew` (the "Blockwright" project).
This document records only the ideas worth bringing into VoxelForge. Everything here is
additive: the existing build, the offline single-player build and `voxelforge-classic`
must keep working, and no Blockwright assets are copied.

## Verdict

VoxelForge is already ahead in the engine, world generation, template count (28 vs 14),
gameplay and simulation systems, studio, scripting, model workbench, publishing and
multiplayer. Blockwright wins in three narrow workflow areas: durable multi-project
storage, gamepad input, and discoverability around building/model import.

We adopt those, plus save hardening that Blockwright gets implicitly by validating every
import. We do not adopt the React/TanStack rewrite, the unused WebRTC layer, whole-chunk
RLE saves, 16×64 chunks, procedural atlas/audio, or Blockwright's simpler survival
systems.

## Priorities

| # | Idea | Why it matters | Slice | Effort |
|---|------|----------------|-------|--------|
| P1 | IndexedDB saved-world library + shared workspace | Named saves are currently write-only and capped by ~5 MB localStorage. Players can create projects but cannot list, reopen, delete or export them. | A | M |
| P4 | Save/import normalization | `Game.start()` assumes waves, counters, positions and studio data exist. One malformed or old file can throw during loading. | A | S |
| P2 | Gamepad support | `navigator.getGamepads` is unused. A couch-friendly input path is cheap and does not touch keyboard/mouse. | B | M |
| P3 | Block outline, placement ghost, middle-click pick | The raycast and HUD hints exist, but there is no visual target confirmation and no fast block pick. | B | S |
| P5 | Touch-mode override | Touch UI is auto-detected with no settings escape hatch. Hybrid laptops and kiosks need Auto / On / Off. | B | S |
| P6 | Template genre filter + search | 28 templates in one horizontal strip is hard to scan. Tags already exist. | C | S |
| P7 | Optional Java/Bedrock model import + shared model library | `.bbmodel` is supported; vanilla JSON models are the remaining interop gap. Shared library lets models move between projects. | C | M |

## Slice A — persistence and save hardening (P1 + P4)

### P1: IndexedDB project library

- New `ProjectStore` (`src/engine/game/ProjectStore.ts`) on IndexedDB database
  `voxelforge`, with separate metadata and payload stores:
  - `projectMeta`: id, name, template, timestamps, day, play time, level, edit count.
  - `projectPayloads`: id → full `GameSaveData`.
  - One read/write transaction updates both, so a listing never has to parse payloads.
- `GameSaveData` gains optional `projectId`, `createdAt` and `updatedAt`. `version`
  becomes 4.
- `Game` keeps `projectId`/`projectCreatedAt`; every save upserts the active project.
- `voxelforge.save.latest` stays as the synchronous boot mirror and fallback. The
  `Continue` card keeps working exactly as before when IndexedDB is empty.
- Main menu gets **My worlds**: count badge, list with Open / Export / Delete, and
  Import. Opening loads the payload through the normalizer before `launch()`.
- Studio Save updates the current project (renaming it if the name field changed);
  a new **Save As** button (Ctrl+Shift+S) creates a copy with a fresh id.
- One-time migration of legacy `voxelforge.project.*` localStorage keys into IndexedDB,
  guarded by `voxelforge.projects.migrated`. Keys are removed only after a successful
  put; `voxelforge.save.latest` and settings are never touched.
- Autosave keeps the 90-second cadence and still skips while `multiplayerActive`.

### P4: save normalization

- New `normalizeSaveData(raw)` (`src/engine/game/SaveData.ts`) is the single gate for
  the latest-save mirror, IndexedDB loads and studio imports.
- Validates the template key, then rebuilds every field with safe defaults and bounds:
  edits (coordinates, world height, valid block ids), entity keys/positions/health,
  player position and vitals, inventory stacks (known items, counts, durability),
  stats, objectives, counters, quests, waves, checkpoints, respawn, studio props/assets,
  camera mode and vehicle style. Scripts go through the existing script normalizer.
- Caps collection sizes so a hostile file cannot lock up the loader.
- Malformed input returns `null` instead of throwing; callers already show a friendly
  error path.
- Unit tests cover valid round-trip, missing optional sections, out-of-range values,
  unknown templates, bad edit/entity entries and oversized arrays.

Acceptance: create two worlds, reopen each from My worlds after a reload, export and
re-import one, delete one, and migrate a legacy named save. A save with missing
`waves`/`counters`/`player` sections still opens. `npm test` includes normalization
coverage.

## Slice B — input and build feedback (P2 + P3 + P5)

### P2: gamepad

- Poll `navigator.getGamepads()` once per frame in `Input`, with a radial dead zone and
  standard-layout mapping (`src/engine/core/Gamepad.ts`).
- Left stick moves, right stick looks, A jumps, LT mines, B/RT places and uses, X opens
  the inventory, Y picks the targeted block, LB/RB and the D-pad switch hotbar slots,
  Back cycles the camera and Start pauses/resumes.
- Pads are only active when connected; keyboard/mouse state is unchanged and always
  wins. Hints switch to pad glyphs while a pad is the last used device.
- Add a settings toggle that disables polling, plus a connected-pad note.

Acceptance: an Xbox-style pad can walk, look, jump, mine, place, switch hotbar slots
and pause, with no change for mouse/keyboard players.

Implemented in `Input`, `Gamepad`, `Game`, `Menus` and `HUD`; the pure mapping is covered
by `tests/gamepad.test.ts`.

### P3: block targeting and pick

- A reusable block outline (line segments, subtle pulse) on the current raycast hit
  (`src/engine/game/BlockTarget.ts`).
- A translucent, block-tinted placement ghost at the target face when a placeable item
  is held and placing is allowed; hidden while the hit is invalid or a menu is open.
- Middle-click (or pad Y) picks the targeted block, using the same creative/survival
  rules as the existing pick-block path (survival only picks blocks already carried).
- Placement validation is shared between `placeBlock` and the ghost
  (`Game.placementCellFor`), so the preview and the real placement cannot disagree.
  The studio already had its own block highlight and ghost; play mode now matches it.

Acceptance: outline and ghost follow the crosshair without z-fighting; middle-click
does nothing when no block is targeted; existing mining/placing timings are unchanged.

### P5: touch-mode override

- Add `touchMode: 'auto' | 'on' | 'off'` to settings, default `auto`.
- `?touch=1/0` keeps working as a session override; the explicit URL wins.
- Settings exposes a three-way control with an explanation of auto-detection.
- Switching On shows touch controls immediately; Off hides them even on coarse
  pointers. The choice persists and updates the HUD layout at runtime.

Acceptance: a desktop with a touchscreen can turn controls off; a phone can force them
on; URL overrides still win.

## Slice C — discovery and interop (P6 + P7)

### P6: template genre filter + search

- Search field over name, subtitle, description and tags.
- Genre chips derived from existing template tags, with counts and an "All" chip.
- Keyboard navigation and empty-state copy. No template data changes; only the menu
  gains filtering.
- Remember the last filter for the session (not persisted).

Acceptance: typing "sky" narrows to skyblock/sky-temple; selecting "Racing" shows the
racing templates; clearing restores all 28.

Implemented in `Menus.ts` and `style.css`: every template's first tag becomes a chip (28
templates, 27 chips plus All), search terms are ANDed across name/subtitle/description/
tags, and the grid, count and empty state refresh without rebuilding the input. "sky"
matches Skyblock Refuge and Sky Temple Trials plus copy matches in Neon Heights and
Crumble; Racing shows Sunset Circuit. Escape, the trailing clear button and the empty-state
button all reset the filter.

### P7: vanilla model import + shared model library

- Accept Java Edition block/item JSON (with `elements`, `textures`, optional
  `display`) and Bedrock geometry JSON (`.geo.json`) in the studio model importer.
- Convert to the existing `BBModel` shape before the normal loader; reject files with
  no cubes with a clear message. No vanilla textures are copied; unresolved texture
  references fall back to the current placeholder material.
- Shared model library: studio assets gain a stable `model:*` key and can be exported
  as `.bbmodel`, re-imported into another project, and listed in My worlds/project
  export payloads. No server component; the payload already travels with the save.

Acceptance: import one Java block model and one Bedrock geometry, place both, save,
reload, export `.bbmodel` and reopen it in Blockbench. A model imported in project A
can be exported and imported into project B.

Implemented in `VanillaModel.ts` with integration in `Game.studioImportModel` and
`StudioUI`; `tests/vanillamodel.test.ts` covers Java textures/faces/rotations and missing
faces, Bedrock bone trees/box and per-face UVs/rotations, format detection, caps and the
readable error paths. Conversion runs `exportBBModel`, so the stored document is the same
canonical shape the workbench and renderer already consume. Imported assets use `model:*`
keys; the library row shows `Java`, `Bedrock` or `bbmodel` and the toast records the
detected format. Studio toasts were moved into a visible studio stack during this slice,
because the in-game HUD (and its toast stack) is hidden while editing.

## Explicit non-goals

- **React/TanStack rewrite.** The DOM UI is fast enough and the engine is not
  component-driven; the rewrite would touch everything for no gameplay gain.
- **WebRTC P2P.** Blockwright's library is unused, has no signaling route, and would
  be client-authoritative. VoxelForge's server-authoritative room path stays.
- **Whole-chunk RLE saves.** Current edit records are sparse and cheap; RLE would add
  a format break for little gain.
- **16×64 chunks.** VoxelForge's 16×96 world is already in saves and templates.
- **Procedural atlas/audio.** The authored atlas and audio are part of the look.
- **Blockwright's simpler survival systems.** VoxelForge's crafting, quests, shops,
  farming and sims are deeper and already shipped.

## Order and status

1. [x] Slice A — P1 + P4 (persistence)
2. [x] Slice B — P2 + P3 + P5 (input/build feedback)
3. [x] Slice C — P6 + P7 (discovery/interop)

Slice C browser pass: searching `sky` returns Skyblock Refuge and Sky Temple Trials (plus
copy matches), Racing returns Sunset Circuit, and empty/genre/search combinations clear
back to all 28 with focus retained and arrow-key navigation wrapping. A Java block model
and a Bedrock `.geo.json` import from the studio library, place as props, survive
Save → reload → Continue, export as canonical `.bbmodel` and re-import. An invalid Java
file surfaces "This Java model has no elements." in the new studio toast stack; the
console has no unexpected errors.

Slice B browser pass: outline and ghost align to the hit block and `hit + normal` and
hide when aiming at the sky; middle-click and pad Y pick a block into an empty creative
slot; a synthetic standard pad handles walking, looking, jumping, slot switching, camera
cycling, pause/resume, inventory, placing, mining and picking; the settings gamepad
toggle stops and resumes polling; touch Auto/On/Off updates the overlay, HUD and input
mode immediately.

Verification for each slice: `npx tsc --noEmit`, `npm test`, `npm run build`, plus a
manual browser pass on the dev server. Each slice is committed separately.
