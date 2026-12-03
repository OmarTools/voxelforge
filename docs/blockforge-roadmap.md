# BlockForge audit — adoption roadmap

Audit target: `C:\Users\aottw\Downloads\blockforge (1)\blockforge` (the "BlockForge" project).
This document records only the ideas worth bringing into VoxelForge. Everything here is
additive: the existing build, the offline single-player build and `voxelforge-classic` must
keep working, and no BlockForge assets or art are copied.

## Verdict

BlockForge is a compact vanilla-JS/three.js voxel sandbox (~5k lines) with a strong runtime
authoring story: a `bf` JavaScript API, runtime custom blocks/items/mobs/recipes, region
triggers, scripted title/bossbar/sidebar/timer, and a Blockbench importer that handles box
UVs, mirrored UVs and free-form meshes.

VoxelForge is already ahead in the engine, chunk lighting, templates (28 vs 15), prefabs,
entities and behaviours, humanoid/creature modelling, the studio, the model workbench,
recipes/armour/farming/cooking/shops/quests, multiplayer, publishing and save hardening.
We do not replace any of that.

BlockForge wins in four narrow areas:

1. **Real `.bbmodel` compatibility.** VoxelForge's loader only accepts per-face UVs; the
   most common Blockbench export (box UV) is silently skipped. Mirrored UVs and free-form
   mesh elements are also unsupported.
2. **Authoring blocks from scripts.** VoxelScript can spawn, teleport and present, but it
   cannot read or write the world, schedule a one-shot delay, or ask for the terrain
   height/biome under a point.
3. **Scripted presentation.** Templates can show a wave banner, but scripts cannot request
   a title/subtitle, a persistent custom bar or a live sidebar.
4. **Zone triggers.** BlockForge's `bf.region(...)` enter/leave/inside callbacks are a
   compact way to build checkpoints, safe zones, traps and puzzle plates.

## Priorities

| # | Idea | Why it matters | Slice | Effort |
|---|------|----------------|-------|--------|
| P1 | Box UV, mirrored UV and free-form mesh import | Real Blockbench models often use box UV; today those faces disappear. Meshes unlock modern props. | D1 | M |
| P2 | VoxelScript world tools: `after`, `getBlock`, `setBlock`, `fill`, `height`, `biome`, `explode` | Turns the script editor into a real level-authoring tool and makes puzzles/traps possible without new sim systems. | D2 | M |
| P3 | Scripted presentation: `title`, `bossbar`, `sidebar`, `timer` | Templates already render all of these internally; exposing them is cheap and improves every genre. | D3 | M |
| P4 | Region triggers: `region(name, box, { enter, leave, inside })` | Checkpoints, safe zones, wave arenas and puzzle plates become a few lines of script. | D3 | S/M |
| P5 | Themed loot tables and weighted block drops | Current chest loot is one flat pool and every block has a single fixed drop. | D4 | S/M |
| P6 | Furnace burn/fuel tiles | BlockForge smelts over time with fuel; VoxelForge's station crafting is instant. | — | M |
| P7 | Slabs, stairs, fences, panes, doors and block metadata | BlockForge has 10 render shapes and per-block metadata/rotation. | — | XL |
| P8 | Liquid flow, falling blocks, leaf decay and random ticks | BlockForge schedules neighbour updates; VoxelForge's world is intentionally static outside its sims. | — | L |
| P9 | Deterministic region-based structures and villages | BlockForge re-derives structures per chunk; VoxelForge uses curated prefabs and template layouts. | — | L |
| P10 | Jungle/cherry/dark-oak biomes and more world types | BlockForge has ~19 biomes and 11 world types; VoxelForge has 14 biomes and 7 presets. | — | M |
| P11 | Runtime `defineBlock` / `defineItem` / `defineMob` / recipes | BlockForge is a modding platform; VoxelForge content is authored as project files. | — | XL |

## Slice D1 — Blockbench import compatibility (P1)

- Accept the standard Blockbench box-UV layout when a cube has no explicit per-face UVs, or
  when `meta.box_uv` / `element.box_uv` is set. Compute the six rectangles from
  `uv_offset`, `from`, `to` and the texture resolution. The existing per-face UV path and
  per-face UV rotation stay untouched.
- Support `mirror_uv` at the element level and `mirror` at the face level, including the
  east/west swap used by Blockbench for mirrored box UVs.
- Support free-form `type: "mesh"` elements: absolute vertices, triangle-fan faces,
  per-vertex UVs and per-face textures. Preserve mesh data through `exportBBModel` so a
  round trip does not destroy it.
- Add pure helpers and unit tests for the box-UV layout, mirrored layout and mesh parsing.
  No new textures or assets are introduced; unresolved textures keep the checker fallback.

Acceptance: a box-UV cube from Blockbench renders with its texture; a mirrored box-UV cube
is mirrored on the correct axis; a mesh prop renders and survives save/reload and
`exportBBModel`; per-face UV models behave exactly as before.

## Slice D2 — VoxelScript world tools (P2)

- Code API additions:
  - `after(seconds, fn)` one-shot timer (alongside `every`).
  - `getBlock(x, y, z)` block key, `height(x, z)` first open Y, `biome(x, z)` biome name.
  - `setBlock(x, y, z, block)` and `fill(x1, y1, z1, x2, y2, z2, block, { hollow })`.
  - `explode(x, y, z, radius)` using the existing entity explosion path.
- Visual actions: **Set block**, **Fill blocks** and **Explode**, with absolute/relative
  coordinates and a hollow fill option. The action catalog drives the existing Script Studio
  UI, so no bespoke editor code is needed.
- Host methods in `Game` validate block keys, clamp coordinates, cap fill volume (8,192
  blocks per action) and relay edits through the same world/network path as a player edit.
- Add `x`/`y`/`z` to the `place` event payload so scripts can react at the edited position.
- Add a small script runtime test with a mock host covering `after`, set/fill clamping and
  the new catalog entries.

Acceptance: a script can build a small platform, read a block back, query terrain height and
biome, and detonate a hole; relative and absolute fill work; `after(2, ...)` fires once and
does not leak; the visual rule editor shows the new actions and saves them.

## Slice D3 — Presentation and regions (P3 + P4)

- `title(text, subtitle?, seconds?)` maps onto the existing wave banner.
- `bossbar(label, value, max?)` shows a persistent scripted bar without fighting the
  entity-boss bar; `bossbar(null)` hides it.
- `sidebar(title, lines)` shows a small persistent panel; `sidebar(null)` hides it.
- `timer(seconds | text)` shows a right-aligned countdown/clock; `timer(null)` hides it.
- `region(name, box, callbacks)` registers enter/leave/inside callbacks, checked about ten
  times per second. Regions are per-script-load and are removed on recompile.
- Visual actions for title, bossbar, sidebar and timer. Region triggers remain code-first
  (as in BlockForge) because their callbacks do not fit the flat action model.

Acceptance: a script can show a title and hide it, drive a custom bar and sidebar, run a
countdown, and fire enter/leave/inside once each as the player crosses a box. Reloading a
save restores the script source and re-registers regions.

## Slice D4 — Loot and drops (P5)

- Replace the single chest pool with small themed tables (ruins, village, dungeon, cave,
  nether) and deterministic per-chest rolls based on world seed and chest position.
- Allow block definitions to declare weighted drops (`chance`, `min`, `max`) while keeping
  the current single `drop` string valid.
- Keep the existing instant chest interaction; no container UI is added.

Theme selection reuses existing world data instead of adding new structures: ashlands
chests use the nether table, chests below Y 18 use dungeon, chests below Y 26 use cave,
surface plains/savanna chests use village, and every other surface chest uses ruins.
Picks are weighted; duplicate picks merge into one stack.

Acceptance: reopening a world with the same seed and looting the same chest position always
yields the same items; every table emits only registry items within its count ranges;
`drop: 'none'` still yields nothing and single-string drops are unchanged; `chance`, `min`
and `max` work independently per entry, and unknown item keys are ignored rather than
spawning invalid drops.

## Explicit non-goals

- **BlockForge's flat global namespace and load order.** VoxelForge's TypeScript modules
  are safer and already tested.
- **BlockForge's renderer/mesher/lighting.** VoxelForge's chunk mesher, smooth lighting and
  post-processing are deeper and already shipped.
- **BlockForge's 15 templates and authored assets.** VoxelForge has 28 deeper templates;
  nothing is copied.
- **Procedural character/mob texture maker.** `Humanoids.ts`, `Creatures.ts` and the model
  library already cover this with more control.
- **16×128 world / sea level 46.** VoxelForge saves and templates are built around 16×96
  and sea level 29; changing either is a format break with no gameplay gain.
- **Runtime mod loading from arbitrary scripts.** The Script Studio is a project tool, not
  an untrusted mod sandbox. We extend its API, not its security model.
- **Rewriting survival pacing around furnace fuel or liquid physics.** Those change every
  template's balance; the current station/static-world design is intentional.

## Order and status

1. [x] Slice D1 — Blockbench import compatibility
2. [x] Slice D2 — VoxelScript world tools
3. [x] Slice D3 — presentation and regions
4. [x] Slice D4 — loot and drops

Verification for each slice: `npx tsc --noEmit`, `npm test`, `npm run build`, plus a manual
browser pass on the dev server. Each slice is committed separately.
