# VoxelForge — implementation plan

Working list of the next slices. Each slice is additive: `npm run build`, the offline
single-player build and `voxelforge-classic` stay untouched, and each one is committed
separately once it type-checks and passes `npm test`.

Status: `[ ]` todo · `[~]` in progress · `[x]` done

---

## 1. Game feel + zen mode
Small, safe, and it improves every template at once.

- [x] **Coyote time** (~110 ms): a jump still fires just after walking off a ledge.
- [x] **Jump buffer** (~130 ms): a jump pressed just before landing fires on touchdown.
- [x] **Squash & stretch**: the player rig compresses on landing, stretches on take-off
      and on bounce pads, then eases back to rest.
- [x] **Hitstop**: a few frames of frozen simulation on melee impact and heavy damage,
      scaled by the hit, capped so it never feels stuck.
- [x] **Trauma-curve camera shake**: replace the linear `shake` decay with a trauma value
      whose screen offset uses `trauma²`, so small hits barely move and big ones kick.
- [x] **Zen mode (H)**: hide the studio dock and all panels, leave a small
      "Show studio dock" pill; remember the state while in the studio only.

Notes: hitstop scales the simulation to 8% rather than freezing it, so buffered jumps
and cooldowns keep working; it lasts 55 ms on a hit and 110 ms on a kill, capped at
140 ms. Squash is a damped spring (±0.34) driven from landings, jumps and damage, and
`Player.resetFeel()` clears trauma/coyote/buffer/squash on spawn and revive.

Acceptance: movement feels forgiving on the Parkour Spire and platformer templates;
no change to walk speed, jump height or gravity values; H toggles the dock in the studio
and does nothing during play.

## 2. Block pads + block flags
Level-design vocabulary for platformer and arena templates.

- [x] Extend `BlockDef` with optional traits: `bounce`, `speedMultiplier`, `friction`,
      `damagePerSecond`, `checkpoint`, and expose them from the block registry via
      `blockTraits()`.
- [x] **Bounce pad** block (slime/launch pad): landing launches the player, plays a sound,
      spawns dust, and triggers the squash/stretch from slice 1.
- [x] **Speed surface** block (turbo strip) and real friction on ice/mud:
      `speedMultiplier` applies to ground movement and acceleration; `friction` scales grip
      and braking (ice is 0.16, turbo keeps 1.3).
- [x] **Checkpoint pad** block: standing on it sets the respawn point once, with a toast,
      sound and particle pulse.
- [x] **Hazard** block (spikes): damage over time with an invulnerability window, distinct
      from lava.
- [x] **Trait badges** in the studio block palette (Bounce / Boost / Save / Hazard / Light)
      so the new blocks are discoverable, plus trait chips in the block inspector.
- [x] At least one parkour template updated to use real pads instead of radius triggers.

Notes: a fifth trait `friction` was added beyond the four planned so ice could slide
instead of only speeding up. Bounce pads fire only on landing (`!wasGrounded`), which
avoids the endless-bounce bug in the reference project. Magma and cactus keep their old
contact behaviour; only the new `spike_block` deals trait damage. Parkour Spire now has a
base save pad, three bounce pads and two checkpoint pads in its tower, and a new
`pad_gauntlet` prefab (turbo → bounce → spikes → save) beside it; the old invisible
radius `checkpoints` are gone.

Acceptance: a test level can be built only from pads and hazards and completed; existing
templates and saves are unchanged; block ids stay stable.

## 3. Behavior presets + mounts
Four new enemy archetypes and a generic rideable vehicle.

- [x] `turret`: stationary, auto-aims at the player in range, fires on a cooldown, can be
      destroyed; no pathing.
- [x] `hopper`: hops toward the player in arcs with contact damage, telegraphs each hop.
- [x] `boss`: chase → leap → ranged bolt cycle with a visible wind-up between phases.
- [x] `vehicle_mount`: press R nearby to mount, R again to dismount; ground vehicles follow
      player input, air vehicles gain Space/Shift vertical flight; the camera lifts and the
      HUD shows a "Riding: …" banner.
- [x] Behavior presets surfaced in the studio entity inspector with readable labels
      (Turret, Hopper, Boss, Mount) instead of raw keys.
- [x] One template (airship or siege) uses a mount end-to-end.

Notes: the four archetypes are entity presets that reuse existing rigs — Sentry Turret
(robot sentinel), Leaping Slime, Siege Colossus (stone golem) and the Trail Horse / Ember
Glider mounts — so no new models were needed and old assets are untouched. They are
spawnable from templates and scripts and appear in a new **Behavior archetypes** list in
the studio Assets tab. The mount seat and camera are handled by `Game` (`toggleMount`,
`mountEntity`, `dismount`), the entity drives its own ground/air physics through
`GameEntity.rideStep`, and the HUD shows a "Riding …" strip with the matching controls.
Ironhold Siege places an Ironhold Charger beside the south gate and Captain Reyes points
at it.

Acceptance: all four behaviors are authorable from the studio, survive save/load, and do
not change the default behavior of existing entities.

## 4. Model workbench
The only headline feature the external project has that we do not: editing models in the
browser instead of importing finished `.bbmodel` files.

- [x] `exportBBModel` serializer + `createBlankModel` seed (round-trip a model through
      load → edit → save without losing bones, UVs or clips).
- [x] **Model tab** in the studio: model library (built-ins, imports, blanks) and an
      isolated turntable preview with orbit controls.
- [x] **Outliner**: bone → cube tree with dimensions and selection.
- [x] **Cube inspector**: from/to, rotation, origin, visibility, add / duplicate / delete,
      with the preview rebuilding live.
- [x] **Animation clips**: list clips, play/pause, scrub; "add clip" starts from the rig's
      first bone with a simple keyframe pair.
- [x] **Pixel texture painter**: paint on the model's texture at 1:1 pixels, repaint the
      mesh live, debounce the rebuild, and keep the source as a data URL.
- [x] Save into the project's custom models so the model can be placed as a prop and
      exported like any import.

Notes: the document stays in Blockbench's native `.bbmodel` JSON shape end to end
(`BBModelEdit.ts`), so load → edit → save never passes through a lossy intermediate.
The workbench runs its own small Three.js turntable with orbit and click-to-select, and
debounces rebuilds while number fields or the painter are being dragged. Blank rigs use an
embedded 32×32 PNG checker texture, which keeps `createBlankModel` DOM-free and testable.
"Add clip" seeds the rig's first bone with a 0 → 12° → 0 rotation, and the loader now
honors bone and cube `visibility`. Saved models become `model:*` studio assets, survive
project save/load, and can be placed, re-imported or exported.

Acceptance: create a blank rig, add a cube, paint it, add a clip, place it in the world,
save and reload the project, and export a `.bbmodel` that opens in Blockbench.

## 5. Multiplayer Phase 2 remainder
From `docs/multiplayer.md` — the open checkboxes.

- [x] **Guest / member / op account model**: guests are anonymous sessions; members are
      named with a durable identity (token in local storage) and can be allowlisted;
      ops are members with moderation rights. Keep the password/allowlist gates working.
- [x] **Durable allowlist UI** for ops (add/remove members without editing env vars).
- [x] **SQLite world file + 48 h retention**: replace the atomic JSON file with SQLite
      (WAL), keep rolling backups, prune world snapshots older than 48 h, and migrate an
      existing `open.json` on first boot.
- [x] **Join queue and capacity handling**: when the shard is full, put joins in a FIFO
      queue with a position in the lobby, admit as slots free up, and expire stale queue
      entries.
- [x] **Public server-list JSON endpoint** (optional): `/servers.json` with name, mode,
      players/capacity, version and whether a password is required — no secrets.

Notes: `server/world-store-sqlite.mjs` keeps the live record, rolling snapshots (48 h and
a 512-row cap) and the member table in one WAL database (`open.sqlite` by default). On
first boot an existing `open.json` is imported and left untouched for downgrades. Member
tokens live in `localStorage`; the server stores only a SHA-256 prefix as `member_id`, so
a database leak cannot impersonate anyone. Ops are durable member grants (`op` implies
allowlisted), while the `ADMIN_TOKEN` remains a session-scoped override that also bypasses
the allowlist (but not the password). The lobby always shows guest/member/operator status,
the shared-world card shows capacity and queue depth, and full shards send `queued` /
`queue_update` positions while the join promise waits. Ops get a **Members** overlay with
allowlist and op toggles plus add-by-name/id. `/servers.json` exposes only display metadata
and booleans; passwords, allowlist names, tokens and member ids never leave `/health` or
the operator-only `member_list` message. Shared capacity defaults to 16 and can be raised
to 32; invite rooms keep their 8-player default.

Acceptance: server tests cover accounts, retention and queueing; a full shard queues
instead of erroring; a restart keeps the world and members; the JSON endpoint leaks
nothing sensitive.

## 6. Blockwright adoption
From the audit of `C:\Users\aottw\Downloads\voxelforgenew`. Full rationale, non-goals and
acceptance criteria live in `docs/blockwright-roadmap.md`.

- [x] **Slice A — persistence (P1 + P4)**: IndexedDB saved-world library, My worlds menu,
      studio Save/Save As, one-time legacy migration, and a single save normalizer used by
      the latest mirror, library loads and imports. Tests in `tests/savedata.test.ts`.
- [x] **Slice B — input/build feedback (P2 + P3 + P5)**: gamepad support, block outline +
      placement ghost + middle-click pick, and a touch-mode Auto/On/Off setting.
      Tests in `tests/gamepad.test.ts`.
- [x] **Slice C — discovery/interop (P6 + P7)**: template genre filter/search, optional
      Java/Bedrock model import and a shared model library. Tests in
      `tests/vanillamodel.test.ts`.

Notes: `engine/core/Gamepad.ts` is a pure standard-layout mapping (radial deadzone,
trigger thresholds, button fallbacks); `Input` polls it into the existing virtual
keys/mouse/look state so no gameplay code gained a second input path. Keyboard and mouse
events clear `usingPad` and always win; hints switch to pad glyphs on the last used
device. Play-mode targeting lives in `engine/game/BlockTarget.ts`; `Game.placeBlock` and
the ghost now share `placementCellFor`, and pick-block (middle-click or pad Y) follows
creative refill / survival carried-stack rules. Touch mode is `auto | on | off` in
settings, applied at runtime by `TouchControls.setMode`; `?touch=1/0` still overrides it.
Template search and genre chips live in `Menus.ts`, with first tags as genres and a
session-only filter. `engine/blockbench/VanillaModel.ts` converts Java and Bedrock JSON
through `exportBBModel` into the canonical document, uses `model:*` keys and leaves
textures unresolved (placeholder checker) rather than fetching Mojang assets. Studio
toasts now render inside the studio, because the HUD is hidden while editing.

## 7. BlockForge adoption
From the audit of `C:\Users\aottw\Downloads\blockforge (1)\blockforge`. Full rationale,
non-goals and acceptance criteria live in `docs/blockforge-roadmap.md`.

- [x] **Slice D1 — Blockbench import compatibility (P1)**: box UVs (model- and
      element-level `box_uv` plus `uv_offset`), per-face and whole-element mirrored UVs,
      and free-form `type: "mesh"` elements with per-vertex UVs. Mesh and box-UV data are
      preserved through `exportBBModel`. Tests in `tests/bbmodel.test.ts`.
- [x] **Slice D2 — VoxelScript world tools (P2)**: `after`, `getBlock`, `setBlock`,
      `fill`, `height`, `biome`, `explode`, matching visual actions and `place` event
      coordinates.
- [x] **Slice D3 — presentation and regions (P3 + P4)**: `title`, `bossbar`, `sidebar`,
      `timer` and `region` triggers, plus visual actions.
- [x] **Slice D4 — loot and drops (P5)**: themed deterministic chest tables and
      weighted block drops.

D2 notes: `ScriptWorldTools.ts` owns the coordinate clamps, fill-box normalization, hollow
cell counting and block-key validation shared by every edit path. Fills cap at 8,192 cells,
X/Z at ±1,000,000 and Y to 0–95; unknown keys toast instead of writing. Code edits and
visual rules both call the same `Game` host methods, generate the target chunk on demand,
and relay through `onBlockEdited` for multiplayer. Visual actions support absolute or
player-relative coordinates, hollow fills and the existing entity explosion path. QA
confirmed gold fill / stone-brick placement (an earlier "failure" was just invalid
`diamond_block`/`emerald_block` keys — this registry has `diamond_ore` but no mineral
blocks), a 72→21 solid-block crater, real placement carrying `place` coordinates, and
`after(2)` firing exactly once while unpaused. Tests in `tests/scripting.test.ts`.

D3 notes: `HUD` owns a separate script presentation layer — the wave banner for titles, a
scripted boss bar that stacks under an entity boss bar, a right-side timer/sidebar column,
and `ScriptRuntime` owns 10 Hz region triggers with `enter`/`leave`/`inside` callbacks.
Presentation resets on every script load, regions are rebuilt on recompile and cleared on
reload, and `timer(seconds)` drives a live m:ss countdown while `timer('text')` is static.
Visual actions mirror the API (with hide toggles), and the Script Studio help/example cover
the new surface. QA confirmed show/hide for all four overlays, countdown ticks, enter/leave/
inside at 10 Hz across teleports, action save round-trip, and a saved-project reload that
restored the source and re-registered its region. Tests in `tests/scripting.test.ts`.

D4 notes: `Loot.ts` owns five weighted tables (ruins, village, dungeon, cave, nether), a
position/seed RNG and the theme rule. Ashlands chests use nether, chests below Y 18 use
dungeon, below Y 26 use cave, surface plains/savanna chests use village and other surface
chests use ruins. Duplicate picks merge, unknown item keys are filtered and the same seed +
position always yields the same loot. `BlockDef.drops` adds independent `chance`/`min`/`max`
entries; blocks without a table keep the old single `drop` string (falling back to their own
key), and `drop: 'none'` still means nothing. Coal ore now drops 1–3 coal, redstone ore drops
2–4 dust and gravel has a 10% bone chance. `Game.lootChest()` uses the saved world seed plus
the chest's block position and biome, while `breakBlock()` iterates the weighted rolls. QA
confirmed the right-click chest path, village/cave/dungeon tables matching the pure helper,
an empty reopen, identical loot after reloading the saved seed, coal ore 2 coal, stone →
cobblestone and gravel/bone drops. Tests in `tests/loot.test.ts`.

Notes: `BBModel.ts` now exposes `boxFaceUVRects()`, which reproduces Blockbench's box
unwrap (including the inverted down rectangle) and swaps/flips rectangles for
`mirror_uv`. The loader prefers explicit per-face UVs, falls back to the box layout when
the model or element opts in, triangulates free-form mesh fans and keeps the old
per-face-UV and rotation behaviour unchanged. `BBModelEdit` keeps mesh vertices, face
topology and box/mirror flags instead of normalizing every element back to a cube.

---

## Order

1. Game feel + zen mode
2. Block pads + flags
3. Behavior presets + mounts
4. Model workbench
5. Multiplayer Phase 2 remainder
6. Blockwright adoption: Slice A → B → C (see `docs/blockwright-roadmap.md`)
7. BlockForge adoption: Slice D1 → D2 → D3 → D4 (see `docs/blockforge-roadmap.md`)

## Verification per slice

- `npx tsc --noEmit` (or the project's type-check script)
- `npm run build`
- `npm test`
- Manual browser pass on the dev server (`http://127.0.0.1:5177/`), including one
  template that uses the new feature and one that does not.
- Commit only after all of the above.
