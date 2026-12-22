<p align="center">
  <img src="docs/assets/banner.svg" alt="VoxelForge — Forge worlds. Ship games." width="100%">
</p>

<p align="center">
  <a href="https://github.com/OmarTools/voxelforge/releases/latest"><img src="https://img.shields.io/github/v/release/OmarTools/voxelforge?style=for-the-badge&amp;label=release&amp;color=7ed957" alt="Latest release"></a>
  <a href="https://github.com/OmarTools/voxelforge/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/OmarTools/voxelforge/ci.yml?branch=main&amp;style=for-the-badge&amp;label=CI" alt="CI status"></a>
  <a href="https://github.com/OmarTools/voxelforge/releases"><img src="https://img.shields.io/github/downloads/OmarTools/voxelforge/total?style=for-the-badge&amp;label=downloads&amp;color=57b94a" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20x64%20%C2%B7%20Web%20%C2%B7%20Mobile-2f81f7?style=for-the-badge" alt="Platforms: Windows x64, Web, Mobile">
  <img src="https://img.shields.io/badge/runtime-Electron%2045%20%2B%20Three.js-47848f?style=for-the-badge" alt="Runtime: Electron 45 + Three.js">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3fb950?style=for-the-badge" alt="License: MIT"></a>
</p>

**VoxelForge** is a complete voxel game engine, level studio, visual scripting system and one-click publisher that runs entirely in the browser. Play **28 finished game templates**, reshape them in a full in-game studio, script new rules with VoxelScript or Scratch-style blocks, import and paint Blockbench models, and export standalone games for the **web, desktop, Android and iOS** — with no build server.

It ships two ways: a **Windows portable `.exe`** with everything enabled (including the local AI/MCP bridge) and a **single double-clickable `.html`** file that needs no install, no server and no network.

---

## Screenshots

Real captures from the shipped single-file build at 1600×900 — no mockups.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/menu.webp" alt="VoxelForge main menu with the 28-template picker" width="100%"><br><sub><b>Main menu</b> — search and filter all 28 playable templates by genre.</sub></td>
    <td width="50%"><img src="docs/assets/screenshots/studio.webp" alt="The VoxelForge in-game studio" width="100%"><br><sub><b>Studio</b> — paint blocks, stamp prefabs, place entities and tweak world rules live.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/model-workbench.webp" alt="Model workbench with the Rowan the Wanderer rig" width="100%"><br><sub><b>Model workbench</b> — Blockbench-style outliner, cube inspector, animation clips and pixel painter.</sub></td>
    <td width="50%"><img src="docs/assets/screenshots/script-studio.webp" alt="Script Studio showing VoxelScript code and API chips" width="100%"><br><sub><b>Script Studio</b> — VoxelScript with clickable API help, built-in examples and visual rules.</sub></td>
  </tr>
</table>

### Games

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/creative-sandbox.webp" alt="Creative Sandbox gameplay" width="100%"><br><sub><b>Creative Sandbox</b> — build without limits in a bright exhibition valley.</sub></td>
    <td width="50%"><img src="docs/assets/screenshots/emberfall-quest.webp" alt="Emberfall Quest gameplay" width="100%"><br><sub><b>Emberfall Quest</b> — quest hub, NPCs, objectives and a dungeon boss.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/stormfall.webp" alt="Stormfall: Last Light gameplay" width="100%"><br><sub><b>Stormfall: Last Light</b> — 8-contestant battle royale with a closing storm ring.</sub></td>
    <td width="50%"><img src="docs/assets/screenshots/sunset-circuit.webp" alt="Sunset Circuit kart racing" width="100%"><br><sub><b>Sunset Circuit</b> — kart racing against the clock at golden hour.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/deadlight.webp" alt="Deadlight gameplay" width="100%"><br><sub><b>Deadlight</b> — 8-round chapel zombie siege with barricades, wall buys and perks.</sub></td>
    <td width="50%"><img src="docs/assets/screenshots/willow-creek.webp" alt="Willow Creek farming gameplay" width="100%"><br><sub><b>Willow Creek</b> — day-cycle farming, animals, shipping bin and daily requests.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/arena-of-echoes.webp" alt="Arena of Echoes wave combat" width="100%"><br><sub><b>Arena of Echoes</b> — wave combat in a colosseum.</sub></td>
    <td width="50%"><img src="docs/assets/screenshots/lucky-block-gauntlet.webp" alt="Lucky Block Gauntlet gameplay" width="100%"><br><sub><b>Lucky Block Gauntlet</b> — open lucky blocks and survive the rolls.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/first-dawn.webp" alt="First Dawn survival gameplay" width="100%"><br><sub><b>First Dawn</b> — classic gather → craft → survive the first night.</sub></td>
    <td width="50%"><img src="docs/assets/screenshots/sky-temple-trials.webp" alt="Sky Temple Trials platforming" width="100%"><br><sub><b>Sky Temple Trials</b> — floating temple platforming through the clouds.</sub></td>
  </tr>
</table>

---

## Download & play

Grab the latest build from [**GitHub Releases → v1.1.0**](https://github.com/OmarTools/voxelforge/releases/latest).

| Artifact | Size | Best for | What works |
| --- | --- | --- | --- |
| [`VoxelForge-1.1.0-win-x64-portable.exe`](https://github.com/OmarTools/voxelforge/releases/latest) | ~107 MB | Windows 10/11 x64, full experience | Everything: IndexedDB saves, standalone publishing, local MCP bridge, save dialogs, F11 fullscreen |
| [`VoxelForge-1.1.0.html`](https://github.com/OmarTools/voxelforge/releases/latest) | ~3.5 MB | Any modern browser, zero install | Play, studio, scripts, saves, and standalone game publishing — all inlined in one file |
| `release/win-unpacked/` | dev only | Local QA | Unpacked Electron build produced by `npm run build:exe` (not published) |

> **About the EXE:** it is a portable Electron build and is **not code-signed**, so Windows SmartScreen may show *"Windows protected your PC"*. Choose **More info → Run anyway**. The desktop shell serves the app from a private secure `app://voxelforge` origin, so storage, exports and the MCP bridge behave exactly like a local web server.

### Option A — Windows portable EXE

1. Download `VoxelForge-1.1.0-win-x64-portable.exe` from [Releases](https://github.com/OmarTools/voxelforge/releases/latest).
2. Double-click it. No installer is needed; settings and worlds persist between launches.
3. Pick one of the 28 templates or hit **Play Creative Sandbox**. Press **`F11`** for fullscreen.

### Option B — Single-file HTML

1. Download `VoxelForge-1.1.0.html` from [Releases](https://github.com/OmarTools/voxelforge/releases/latest).
2. Double-click it to open in Edge, Chrome or Firefox (tested in Microsoft Edge on Chromium; modern Chromium/Firefox browsers are expected to work).
3. The app bundle, styles and standalone player runtime are all inlined. It works offline from `file://` — including exporting standalone games.
4. **MCP/AI control is unavailable in this mode by design:** a `file://` page has an opaque origin, which the MCP server rejects. Use the EXE or `npm run dev` for AI control.

### Which artifact should I use?

- **Just want to play, build and publish?** Either works. The HTML file is the smallest and most portable option.
- **Want to modify the engine or run the multiplayer server?** Run from source (below).

---

## Quick start — connect an AI copilot over MCP

VoxelForge exposes a local **Model Context Protocol (MCP)** bridge, so an AI agent can inspect the game and control it live: launch templates, move the player, build and blow up blocks, spawn mobs, change time and weather, rewrite scripts and publish builds. You need the **portable EXE** (or `npm run dev`) and Node.js 20+ for the bridge server — the server uses only Node built-ins, so there is nothing to `npm install`.

1. **Get the server file.** Clone the repo, or download just [`mcp/voxelforge-mcp.mjs`](mcp/voxelforge-mcp.mjs) to any folder:

   ```bash
   git clone https://github.com/OmarTools/voxelforge.git
   cd voxelforge
   ```

2. **Start the bridge server** in a terminal and leave it running:

   ```bash
   node mcp/voxelforge-mcp.mjs
   # [voxelforge-mcp] HTTP bridge listening on http://127.0.0.1:8765
   # [voxelforge-mcp] Waiting for the browser bridge. Start it in VoxelForge → Publish → AI control.
   ```

3. **Start the bridge inside the game.** Open VoxelForge (the portable EXE or `npm run dev`), launch any template, press `Esc` → **Publish** → **AI control** → **Start bridge**. The badge turns **ONLINE** and the message reads *Bridge online at http://127.0.0.1:8765*; hit **Run state command** to confirm the round-trip. The bridge settings are remembered, so it reconnects the next time you open the game.

   ![VoxelForge Publish → AI control panel](docs/assets/screenshots/ai-control.webp)

4. **Point your AI client at the server.** Click **Copy config** in the panel for a ready-made snippet, replace the placeholder path with the absolute path to your `mcp\voxelforge-mcp.mjs`, and add it to your client:

   **Claude Desktop** (`%APPDATA%\Claude\claude_desktop_config.json`):

   ```json
   {
     "mcpServers": {
       "voxelforge": {
         "command": "node",
         "args": ["C:\\Users\\you\\Documents\\voxelforge\\mcp\\voxelforge-mcp.mjs"],
         "env": { "VOXELFORGE_MCP_PORT": "8765" }
       }
     }
   }
   ```

   **OpenCode** (`opencode.json`, project or global):

   ```json
   {
     "mcp": {
       "voxelforge": {
         "type": "local",
         "command": ["node", "C:\\Users\\you\\Documents\\voxelforge\\mcp\\voxelforge-mcp.mjs"],
         "enabled": true
       }
     }
   }
   ```

   Restart the client and confirm the `voxelforge_*` tools appear. Cursor, Codex and any other stdio MCP client use the same `command` + `args` pair — details are in [mcp/README.md](mcp/README.md), and the ready-made agent playbook is [`skills/voxelforge-ai/SKILL.md`](skills/voxelforge-ai/SKILL.md).

5. **Ask the agent to play or build.** For example: *"Launch Nightfall Survivors, set the time to midnight, spawn six zombies around the player, give me a diamond sword and start the wave."* Or: *"Open the studio, stamp a watchtower prefab beside the player and build a stone-brick wall around the village."* The 22 tools cover state, template launching, cameras, vehicles, teleport/look, items, spawning, time and weather, scripts, rules, objectives, block edits, prefab stamping, entity lists, project export, publishing and panel control, plus a generic command escape hatch.

> **Which app can I control?** Use the portable EXE or `npm run dev` (`http://localhost`). The single-file HTML runs on `file://`, whose opaque origin the MCP server rejects by design — see [AI control over MCP](#ai-control-over-mcp) below for the tool reference and security model.

---

## Quick start from source

**Prerequisites:** [Node.js 24](https://nodejs.org/) (what CI uses) and npm. First install downloads Electron for the desktop build.

```bash
git clone https://github.com/OmarTools/voxelforge.git
cd voxelforge
npm install
npm run dev            # Vite dev server on http://127.0.0.1:5177
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Rebuilds the standalone runtime, then starts the Vite dev server at `http://127.0.0.1:5177` |
| `npm run build` | Type-checks (`tsc --noEmit`), rebuilds `public/engine/voxelforge-runtime.js`, then builds `dist/` with Vite |
| `npm run build:single` | Runs the build, then writes the double-clickable `release/VoxelForge-1.1.0.html` |
| `npm run build:exe` | Runs the build, then packages `release/VoxelForge-1.1.0-win-x64-portable.exe` with electron-builder (best on Windows or via CI) |
| `npm run build:all` | Produces both the single-file HTML and the portable EXE |
| `npm run electron` | Runs the built app in Electron from source |
| `npm test` | Runs all 10 `tsx` checks plus 3 `node --test` suites (15 Node tests) |
| `npm run server` | Starts the optional multiplayer server on `ws://127.0.0.1:8787` (invite rooms) |
| `npm run server:open` | Starts the server in persistent shared-world mode (SQLite) |
| `npm run icon` | Regenerates `build/icon.png` and `build/icon.ico` procedurally (no image libraries) |
| `npm run preview` | Serves the production `dist/` build on port `5177` |

Useful URL parameters: `?touch=1` / `?touch=0` force touch controls for a session, `?server=ws://127.0.0.1:8787` points the game at a multiplayer server, and `&room=CODE` pre-fills an invite room code.

Build output goes to `release/`, which is gitignored. `public/engine/voxelforge-runtime.js` is generated by `npm run build:runtime` and is tracked so exported games and fresh checkouts stay in sync.

---

## What's inside

| | | | |
|:--|:--|:--|:--|
| **28**<br>playable templates | **124**<br>blocks (28 with gameplay traits) | **237**<br>items | **127**<br>recipes (hand / table / furnace) |
| **53**<br>prefabs | **79**<br>3D assets (34 characters · 24 creatures · 21 props) | **63**<br>entity definitions + 5 behavior presets | **14**<br>biomes · **7** world presets |
| **12**<br>simulation systems | **7**<br>studio tools | **24**<br>script actions over 10 events | **28**<br>AI command types (22 MCP tools) |
| **5**<br>camera modes | **12**<br>world-rule toggles | **4**<br>publish targets | **2**<br>shipping artifacts (EXE + single HTML) |

### Engine & rendering

- **Three.js voxel renderer** (Three.js 0.169) with 16×96 chunks, distance fog, water, biome-specific surfaces and flora, particles, sky effects and six post-processing presets (`default`, `racing`, `neon`, `horror`, `frost`, `desert`) with bloom, vignette, grain, chromatic aberration and speed/underwater effects.
- **Real flood-fill lighting:** sky light and block light propagate across chunk borders and update incrementally when blocks are placed or broken. Blocks' `light` values (torches, lanterns, glowstone, lava, crystals, towers) actually light the world instead of sitting unused in the registry.
- **Smooth per-vertex lighting** in the chunk mesher, a fix for the ambient-occlusion quad-diagonal artifact, and a Lambert shader patch so warm block light matters at night and in caves but fades under strong daylight.
- **Living sky:** 24-hour day/night cycle and `clear` / `rain` / `snow` / `ash` weather, with mode-specific color grading.
- **14 biomes:** Ocean, Beach, Plains, Forest, Birch Forest, Desert, Savanna, Snowy Plains, Taiga, Mountain, Swamp, Badlands, Ashlands and Skylands.
- **7 terrain presets:** Overworld, Island Chain, Flatland, Dunes, Frostlands, Ashen Void and Skylands — with caves, ores, trees, flora and curated prefab structures.
- **Performance work** (see the [benchmark table](#performance)): numeric chunk lookup, no per-face temporary arrays, cached block property lookups and single-pass neighbour meshing.

### Play & survival

- **Full survival loop:** mine and place blocks, health and hunger, natural regeneration, fall damage, tool tiers and durability, weapons (swords, bow, staff, rifle, shield and more), four armor tiers × four slots, food, XP and levels, coins and NPC shops.
- **127 recipes** across hand crafting, crafting tables and furnaces, including cooking and smelting.
- **63 entity definitions** with melee, ranged, exploder, flying, guard, wander, flee, stationary and boss AI, plus **5 behavior presets** across four archetypes — **Turret** (stationary auto-aim), **Hopper** (telegraphed arcing leaps), **Boss** (chase → wind-up → leap → three-bolt volley) and **Mount** (ground horse, air glider).
- **Vehicles & mounts:** kart and car vehicles (`F6`), rideable ground/air mounts (`R` near a mount), and creative flight (`F`).
- **Game feel:** 110 ms coyote time, 130 ms jump buffer, landing/take-off squash & stretch, hitstop scaled to hit weight (55 ms on a hit, 110 ms on a kill, capped at 140 ms), and a `trauma²` camera-shake curve.
- **Gameplay block traits:** blocks can carry `bounce`, `speedMultiplier`, `friction`, `damagePerSecond` and `checkpoint` — driving the **Bounce Pad**, **Turbo Strip**, **Checkpoint Pad**, **Spikes**, slippery **Ice** (0.16 friction) and trait badges in the studio palette.
- **Build feedback:** pulsing block outline, translucent placement ghost sharing the real placement validator, and middle-click/pad-Y pick-block.
- **Five camera modes** (`F5`): first person, third person, isometric, top-down and side view.
- **Input everywhere:** keyboard + mouse, **standard-layout gamepad** (deadzone, sticks, triggers, buttons, glyph hints), and auto/on/off **touch controls** with a settings override.
- **Themed loot:** five deterministic chest tables — ruins, village, dungeon, cave and nether — seeded by the world seed and chest position, plus weighted block drops (`chance`, `min`, `max`); coal ore drops 1–3 coal, redstone ore 2–4 dust, gravel has a 10% buried-bone chance.
- **12 simulation systems** powering the arcade and sim templates: `BomberSystem`, `CookingSystem`, `CrumbleSystem`, `DeadlightSystem`, `FarmSystem`, `HollowwatchSystem`, `LuckySystem`, `RoyaleSystem`, `SiegeSystem`, `StoreSystem`, `SurvivorsSystem` and `TitanSystem`.

### The studio

Open the studio with **`B`** from any world, or start **Blank Studio** for an empty authoring project.

- **7 tools:** `1` Select & inspect, `2` Paint blocks, `3` Erase blocks, `4` Stamp prefab, `5` Place prop, `6` Place entity, `7` Pan camera.
- **Left tabs:** Assets, Blocks, Prefabs, Models, World. **Right tabs:** Inspector, Scene.
- **53 prefabs:** houses, towers, forges, market stalls, ruins, arenas, chapels, farms, temples and more — stampable from the Prefabs tab or used by templates.
- **12 world-rule toggles** (world tab): day/night cycle, mob spawning, allow flight, hunger, natural regeneration, fall damage, invulnerability, keep inventory, block breaking, block placing, block drops and PvP.
- **Rich asset palette:** searchable characters, creatures and props across heroes, villagers, villains, monsters, animals, structures, lighting, nature, dungeon and market categories, plus a **Behavior archetypes** list for the turret, hopper, boss and mount presets.
- **Entity, prop & block editing:** select any block, entity or prop to inspect it. Entities expose display name, position, facing, AI behavior and dialogue, plus focus / duplicate / snap-to-ground / delete; props expose name, position, rotation, scale, duplicate, delete and **Export .bbmodel**; blocks show hardness, light, solid/opaque flags and gameplay-trait chips. World rules, time and weather are editable from the World tab.
- **Model workbench (Models tab):** a Blockbench-style editor over the viewport with a model library, bone → cube outliner, cube inspector (from/to, origin, rotation, inflate, visibility, add/duplicate/delete), animation clip list with playback and scrubbing, "add clip", and a 1:1 pixel texture painter that repaints the turntable live. Saved models become `model:*` props in the project, survive save/load and export as `.bbmodel`.
- **Model import:** `.bbmodel` (per-face UVs, box UVs, element/face mirrored UVs, UV rotation, free-form `mesh` elements), Java block/item JSON and Bedrock `.geo.json` (bones, pivots, box/per-face UVs, rotations). Java/Bedrock formats convert into the canonical `.bbmodel` document with cube/bone caps and readable errors. Unresolved textures fall back to a placeholder checker — no Mojang assets are fetched or copied.
- **Zen mode (`H` or the Zen button):** hides the dock, panels and tool strip for a clean view of the world; press `H` or click the pill to bring them back.
- **Project workflow:** **Undo / Redo** (`Ctrl+Z` / `Ctrl+Shift+Z` or `Ctrl+Y`), **Save** (`Ctrl+S`, updates the active IndexedDB project), **Save As** (`Ctrl+Shift+S`, forks a copy), **Export** project JSON (`Ctrl+E`), **Import** (`Ctrl+O`), **Play** to jump back into the world and **Exit** to the pause menu. In-game toasts in the studio show import errors, format confirmations, save/export results and publish messages.

### Scripting — visual rules + VoxelScript

Open **Scripts** from the studio top bar or the pause menu. Two layers share one project:

- **Scratch-style rules:** 10 events (`start`, `tick`, `timer`, `kill`, `collect`, `place`, `interact`, `damage`, `respawn`, `key`), 10 conditions (health, items, variables, score, nearby entities, time of day, chance, vehicle) and 24 actions (messages, items, spawns, blocks, titles, camera, time, weather, win/lose, variables, teleports, sounds, effects, objectives, rules, boosts, waits).
- **VoxelScript (JavaScript-flavoured text API):**
  - Events & flow: `onStart`, `onTick`, `onEvent`, `every`, `after`
  - World tools: `getBlock`, `setBlock`, `fill` (with `{ hollow: true }`), `height`, `biome`, `explode`
  - Presentation & regions: `title`, `bossbar`, `sidebar`, `timer`, `region(name, box, { enter, leave, inside })`
  - Gameplay: `say`, `give`, `spawn`, `camera`, `vehicle`, `time`, `weather`, `win`, `lose`, `setVar`, `addVar`, `getVar`, `teleport`, `sound`, `effect`, `objective`, `rule`, `boost`, `log`
- **Safe-by-design limits:** coordinates clamp to X/Z ±1,000,000 and Y 0–95, fills cap at 8,192 cells, regions cap at 64 and sidebar lines at 10. World edits relay through the normal edit path (so multiplayer stays in sync), generate chunks on demand, and reject unknown block keys.
- **Built-in examples and API help** live in the Script Studio; visual rules cover the new world-edit and HUD actions with absolute/player-relative coordinates and hide toggles.
- **Important:** user scripts run through `new Function` and are **not sandboxed** — see [Known limitations](#known-limitations--notes).

### Publishing — four targets, one click

Open **Publish** from the pause menu, the studio or the MCP API. Exports start from a fresh-start snapshot: authored edits, studio objects, rule tweaks, scripts, camera and vehicle setup are kept, while player state, waves and transient stats reset so every copy starts cleanly at spawn with starting gear.

![VoxelForge Publish panel with Web, Desktop, Android and iOS targets](docs/assets/screenshots/publish.webp)

| Target | Output | Notes |
| --- | --- | --- |
| **Web / itch.io** | Self-contained HTML5 zip | Runs from any static host or as an itch.io upload. Contains `index.html`, `engine/voxelforge-runtime.js`, `project.json`, `icon.svg`, `README.md` |
| **Desktop** | Electron project zip | Windows, macOS and Linux. `npm install`, then `npm start` or build installers |
| **Android** | Capacitor scaffold zip | Game lives in `www/`; open in Android Studio to build |
| **iOS** | Capacitor scaffold zip | Open in Xcode on macOS to sign and run |

The exported `project.json` embeds the game as `window.__VOXELFORGE_PROJECT__`, and `index.html` boots the same engine as the editor. `Publisher.fetchRuntime()` first uses the **inlined runtime** when present (single-file builds), then tries the local runtime files — so publishing works from the EXE, the dev server and the single-file HTML alike.

### Saves & persistence

- **IndexedDB world library ("My worlds"):** named projects live in IndexedDB (`voxelforge`) with separate metadata and payload stores, so the main menu lists, opens, exports and deletes worlds without parsing every save. **Import** accepts `.voxelforge.json` files as new projects.
- **Fast fallback:** `voxelforge.save.latest` stays as a synchronous localStorage mirror for the **Continue** card on boot.
- **Autosave every 90 seconds** (skipped during multiplayer) plus manual saves from the pause menu and studio. Save data is at **version 4** with optional `projectId` / `createdAt` / `updatedAt`.
- **One normalizer for every input:** latest mirror, IndexedDB loads and imported files all pass through `normalizeSaveData(raw)`. It validates template keys and clamps/rebuilds edits, entities, player vitals, inventory stacks, stats, objectives, counters, quests, waves, checkpoints, respawn, studio props/assets, scripts, camera and vehicle state, with collection-size caps. Malformed files return `null` and show a friendly error instead of throwing mid-launch.
- **Safe deletion:** deleting the project behind the latest mirror clears the mirror too, so **Continue** cannot resurrect a deleted world.
- **Legacy migration:** old `voxelforge.project.*` localStorage saves migrate into IndexedDB once (keys are removed only after a successful write).

---

## The 28 templates

Every template is a playable, authored world with its own objectives, quests, NPCs, prefabs and — where needed — a dedicated simulation system. Search and filter by genre directly in the world picker.

| # | Template | Key | Mode / Sim | What you do |
| ---: | --- | --- | --- | --- |
| 1 | **Creative Sandbox** | `creative` | — | Build without limits in a bright exhibition valley |
| 2 | **First Dawn** | `survival` | — | Classic gather → craft → survive loop |
| 3 | **Skyblock Refuge** | `skyblock` | — | Island start with limited resources |
| 4 | **Parkour Spire** | `parkour` | — | Checkpoint climb with fall resets, bounce pads and save pads |
| 5 | **Arena of Echoes** | `arena` | — | Wave combat in a colosseum |
| 6 | **Emberfall Quest** | `rpg` | — | Quest hub, NPCs and a dungeon run |
| 7 | **Hollow Manor** | `horror` | — | Scripted haunted-house night |
| 8 | **Crystal Depths** | `dungeon` | — | Multi-room crystal cavern crawl |
| 9 | **Sunset Circuit** | `racing` | `race` | Kart laps against the clock |
| 10 | **Ironhold Siege** | `army` | — | Two-army battlefield push (an Ironhold Charger mount waits at the south gate) |
| 11 | **Neon Heights** | `city` | — | Vertical neon city sandbox with cars and skyscrapers |
| 12 | **Spore Valley** | `platformer` | — | Mushroom platforming adventure |
| 13 | **Blank Studio** | `studio` | — | Empty authoring project — make it your own |
| 14 | **Frostpeak Expedition** | `frostpeak` | — | Snowfield survival and ice caves under the aurora |
| 15 | **Sunscour Wastes** | `dune` | — | Desert ruins, water, gold and heat |
| 16 | **Sky Temple Trials** | `skytemple` | — | Floating temple platforming through the clouds |
| 17 | **Ember & Oak Kitchen** | `kitchen` | `cooking` | Overcooked-style dinner service |
| 18 | **Corner & Candle** | `shopkeep` | `store` | Stock shelves, set prices and serve customers |
| 19 | **Lucky Block Gauntlet** | `lucky` | `lucky` | Open lucky blocks and survive the rolls |
| 20 | **Stormfall: Last Light** | `royale` | `royale` | 8-contestant battle royale with a closing storm ring |
| 21 | **Emberhold Siege** | `siege` | `siege` | 5-wave fortress defense with upgradable turrets |
| 22 | **Cinderburst** | `bomber` | `bomber` | Bomberman-style arena: TNT, crates and 3 rival bots |
| 23 | **Nightfall Survivors** | `survivors` | `survivors` | 8-minute auto-battler: soul shards, 11 upgrades, elites and Nightfang |
| 24 | **Willow Creek** | `farm` | `farm` | Day-cycle farm: crops, animals, shipping bin and daily requests |
| 25 | **Hollowwatch** | `hollowwatch` | `hollowwatch` | 12-wave tower defense: 3 tower types, 16 rune pads, gate and the Hollow King |
| 26 | **Crumble** | `crumble` | `crumble` | Best-of-three sky spleef: cracking tiles, 5 bots, shove and stacked rings |
| 27 | **Deadlight** | `deadlight` | `deadlight` | 8-round chapel zombie siege: barricades, wall buys, perks and the Gravewarden |
| 28 | **Titan Trials** | `titan` | `titan` | Three phased titans, telegraphed hazards and forge upgrades between fights |

---

## Controls

### Keyboard & mouse

| Action | Binding |
| --- | --- |
| Move / look | `W` `A` `S` `D` + mouse |
| Jump / swim up / fly up | `Space` |
| Sprint / fly down | `Shift` |
| Sneak / descend | `Ctrl` |
| Mine / attack | Left mouse button |
| Place block / use / interact | Right mouse button (also repairs and shoves in Deadlight / Crumble) |
| Inventory & crafting | `E` |
| Hotbar slots | `1`–`9` |
| Drop held item | `Q` |
| Toggle flight | `F` |
| Cycle camera mode | `F5` |
| Enter / exit vehicle | `F6` |
| Context action | `R` — mount/dismount when near a mount, otherwise the current simulation's primary action (repair, shove, upgrade, etc.) |
| Studio editor | `B` |
| Scripts / Publish / Menu | `Esc` → Pause menu, or studio top bar |
| HUD hints | `H` during play (toggles hints) |
| Studio zen mode | `H` while in the studio (hides dock, panels and tool strip) |
| Pick block | Middle mouse button |
| Studio tools | `1`–`7` select, paint, erase, prefab, prop, entity, pan |
| Studio save / save a copy | `Ctrl+S` / `Ctrl+Shift+S` |
| Studio export / import project JSON | `Ctrl+E` / `Ctrl+O` |
| Studio undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z` or `Ctrl+Y` |
| Studio duplicate / delete selection | `Ctrl+D` / `Delete` or `Backspace` |
| Studio focus selection / toggle grid | `F` / `G` |
| Studio camera | Right-drag orbit · mouse wheel zoom · `Shift` + right-drag pan |
| Debug overlay | `F3` |
| Pause / release mouse / close overlay | `Esc` |
| Fullscreen (desktop EXE) | `F11` |

### Gamepad (standard layout)

Enable or disable polling in **Settings**. Left stick moves, right stick looks, **A** jumps, **LT** mines, **B** / **RT** places and uses, **X** opens inventory, **Y** picks the targeted block, **LB/RB** and the **D-pad** switch hotbar slots, **Back** cycles the camera and **Start** pauses/resumes. A radial deadzone rejects stick drift; keyboard and mouse always take precedence and the last-used device controls the hint glyphs.

### Touch

Touch controls auto-detect on coarse-pointer devices. **Settings → Touch controls** offers **Auto / On / Off** and applies immediately; a `?touch=1` or `?touch=0` URL parameter overrides the setting for one session.

---

## Multiplayer (optional server)

Single-player stays first-class and fully offline. The multiplayer server is an optional relay with two modes, both over WebSocket:

```bash
npm run server        # invite rooms on ws://127.0.0.1:8787, health at /health
npm run server:open   # persistent shared world (SQLite at data/worlds/open.sqlite)
npm run dev           # game at http://127.0.0.1:5177
```

Open `http://127.0.0.1:5177/?server=ws://127.0.0.1:8787`, choose **Multiplayer**, then host or join a room or enter the shared world. Invite links look like `http://127.0.0.1:5177/?server=ws://127.0.0.1:8787&room=CINDER-4F2K`.

| Feature | Invite rooms (`rooms`) | Shared world (`open`) |
| --- | --- | --- |
| Persistence | Host-owned room in server memory | SQLite in WAL mode with rolling snapshots and **48 h retention** (512 snapshot cap); legacy `open.json` is imported once |
| Capacity | 8 players by default | 16 by default, up to 32; full shards queue joins FIFO with live positions and stale-entry expiry |
| Identity | Guest sessions | Guests remain anonymous; a **member token** in localStorage gives a durable identity and the server stores only a SHA-256 prefix |
| Moderation | Host controls | Durable **member / operator** accounts, an operator **Members** overlay (allow, unallow, op, deop, add by name/id), plus `ADMIN_TOKEN` as a session-scoped override |
| Access | Room code | Optional `OPEN_PASSWORD` and `OPEN_ALLOWLIST`; `GET /servers.json` publishes a secret-free directory entry (name, mode, players/capacity, version, password flag) |
| Health | `GET /health` | `GET /health` — secrets, allowlists and member ids never leave the server |

Configuration lives in environment variables read by `server/index.mjs`: `PORT` (8787), `HOST` (`0.0.0.0`), `MODES` (`rooms`, `open` or `both`; `--open` is a shortcut for `open` only), `OPEN_CAPACITY`, `OPEN_PASSWORD`, `OPEN_ALLOWLIST`, `ADMIN_TOKEN`, `SERVER_NAME`, `ALLOWED_ORIGINS`, `WORLD_DB`, `WORLD_FILE`, `WORLD_SNAPSHOTS`, `WORLD_RETENTION_MS`, `QUEUE_TTL_MS` and `QUEUE_SWEEP_MS`.

**Scope:** multiplayer is relay-oriented — there is no server-side simulation, and PvP/entity sync are not simulated by the server. Invite rooms are host-owned and frames are JSON. Phases 3–4 in [docs/multiplayer.md](docs/multiplayer.md) remain design work.

---

## AI control over MCP

VoxelForge ships a local **Model Context Protocol** bridge that lets an AI agent inspect and drive a running game. It needs **no extra packages** — the server uses only Node built-ins.

```text
AI client ──stdio JSON-RPC──▶ mcp/voxelforge-mcp.mjs ──HTTP queue──▶ VoxelForge (Publish → AI control)
                                      ▲                                        │
                                      └─────────────── result POST ────────────┘
```

The five-step quick start above covers server, bridge and client setup. Behind the scenes:

- `node mcp/voxelforge-mcp.mjs` listens on `http://127.0.0.1:8765` (health at `/health`). Add `--http-only` (or `VOXELFORGE_MCP_HTTP_ONLY=1`) to run without stdio JSON-RPC when another process owns stdio or you only need the raw HTTP API.
- The **AI control** tab in Publish polls `/poll`, executes every command through `CommandAPI` and posts the result back to `/result`. The queue is in-memory only and nothing leaves your machine. Client examples (Claude Desktop, OpenCode, Cursor), every HTTP endpoint and troubleshooting live in [mcp/README.md](mcp/README.md); the agent playbook is [`skills/voxelforge-ai/SKILL.md`](skills/voxelforge-ai/SKILL.md).

**22 MCP tools** cover state, content listing, launching templates, cameras, vehicles, teleport/look, items, entity spawning, time/weather, scripts, rules, objectives, block edits, prefab stamping, entity lists, project export, publishing, panel control and a generic command escape hatch. They map onto **28 command types** in `src/engine/ai/CommandAPI.ts`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VOXELFORGE_MCP_PORT` | `8765` | HTTP queue port |
| `VOXELFORGE_MCP_HOST` | `127.0.0.1` | Bind address |
| `VOXELFORGE_MCP_TOKEN` | empty | Optional shared secret (compared in constant time) |
| `VOXELFORGE_MCP_TIMEOUT` | `30000` | Per-command timeout in ms |
| `VOXELFORGE_MCP_ORIGINS` | — | Extra browser origins, comma-separated (`*` allows any — not recommended) |

**Security posture:** browser origins are limited to loopback origins (any port) plus the packaged Electron shell's exact `app://voxelforge` origin. `file://` pages have an opaque origin and are rejected. Unknown `Host` headers are refused (DNS-rebinding guard), browser requests get an explicit origin check and CORS preflight, tokens are compared timing-safely, the command queue is capped, and malformed JSON returns `400`. In Electron, the app is served from a privileged, secure custom scheme and sandboxed renderer (`contextIsolation`, no Node integration), with navigation and webviews blocked and external links opened in the system browser.

---

## Architecture

```mermaid
flowchart TB
  subgraph Shells["How VoxelForge runs"]
    HTML["Single-file HTML<br/>file:// · inlined runtime"]
    Web["Vite dev / static host<br/>http://localhost:5177"]
    EXE["Windows portable EXE<br/>Electron · app://voxelforge"]
  end

  App["VoxelForge engine & studio<br/>world · lighting · renderer · entities · sims · scripts"]

  HTML --> App
  Web --> App
  EXE --> App

  App --> Saves["IndexedDB world library<br/>+ localStorage latest mirror"]
  App --> Publish["Publisher<br/>Web · Desktop · Android · iOS zips"]
  Publish --> Runtime["Standalone player runtime<br/>voxelforge-runtime.js"]
  App <-->|"loopback HTTP + token"| MCP["MCP bridge<br/>127.0.0.1:8765"]
  MCP <-->|"stdio JSON-RPC"| Agent["AI client"]
  App <-->|"WebSocket"| Server["Optional multiplayer server<br/>invite rooms + SQLite shared world"]
```

The single-file HTML build inlines the app bundle, CSS and standalone runtime; its publisher uses the inlined runtime instead of fetching a sibling file. The `file://` origin cannot use the MCP bridge (by design), while the EXE serves the same bundle from `app://voxelforge` so storage, publishing and MCP all work.

### Release pipeline

```mermaid
flowchart LR
  Trigger["Push tag v*<br/>or run Release workflow"] --> HTMLJob["Ubuntu job<br/>npm ci → npm test → build:single"]
  Trigger --> WinJob["Windows job<br/>npm ci → build:exe"]
  HTMLJob --> Artifacts["Upload build artifacts"]
  WinJob --> Artifacts
  Artifacts --> Release["Release job<br/>gh release create / upload --clobber"]
  Release --> Assets["GitHub Release<br/>VoxelForge-1.1.0.html<br/>VoxelForge-1.1.0-win-x64-portable.exe"]
```

### Project layout

```text
voxelforge/
├─ src/
│  ├─ content/           28 templates, 237 items, 127 recipes, 53 prefabs, models & entity types
│  ├─ engine/
│  │  ├─ ai/             CommandAPI + browser MCP bridge
│  │  ├─ blockbench/     .bbmodel loaders/serializers, edit model, Java/Bedrock conversion
│  │  ├─ core/           input (keyboard/mouse/gamepad/touch), audio, noise, utilities
│  │  ├─ entities/       entity manager, AI behaviors, combat, mounts, projectiles
│  │  ├─ game/           Game, menus, HUD, studio, model workbench, saves, sims
│  │  ├─ publish/        zip writer + 4-target publisher
│  │  ├─ render/         sky, post FX, particles, atlas, block art, world lighting shader
│  │  ├─ scripting/      rule catalog, VoxelScript runtime, world tools
│  │  └─ world/          chunks, terrain, biomes, blocks, lighting, loot
│  ├─ net/               multiplayer protocol, client, runtime
│  ├─ bootstrap.ts       shared boot path (editor, runtime, exports)
│  ├─ runtime.ts         standalone player entry
│  └─ style.css
├─ public/engine/voxelforge-runtime.js   built standalone runtime (tracked)
├─ electron/main.cjs     secure app://voxelforge desktop shell
├─ electron-builder.yml  portable Windows x64 config
├─ scripts/
│  ├─ build-single.mjs   inlines CSS/JS/runtime into release/VoxelForge-1.1.0.html
│  └─ generate-icon.mjs  procedural PNG + ICO generator
├─ build/                icon.png (512²) + icon.ico (256/128/64/48/32/16)
├─ server/               multiplayer rooms + SQLite shared-world store
├─ mcp/                  MCP bridge server + README.md
├─ tests/                10 tsx checks + 3 node:test suites
├─ docs/                 plan, templates, multiplayer, audit roadmaps, banner.svg, screenshots/
├─ skills/voxelforge-ai/ agent playbook (SKILL.md) for the MCP bridge
├─ LICENSE               MIT license
├─ .github/workflows/    ci.yml + release.yml
└─ release/              gitignored build output
```

---

## Research, audits & findings

VoxelForge has been through several focused audits and hardening passes. The full write-ups are in [CHANGES.md](CHANGES.md), [docs/blockwright-roadmap.md](docs/blockwright-roadmap.md), [docs/blockforge-roadmap.md](docs/blockforge-roadmap.md), [docs/multiplayer.md](docs/multiplayer.md) and [docs/plan.md](docs/plan.md).

| Area | Finding | What shipped |
| --- | --- | --- |
| **Lighting registry** | Blocks declared `light` values and the studio displayed them, but nothing consumed them — lighting was a hard column test with no propagation. | Real sky + block flood-fill lighting across chunk borders, incremental edits, smooth vertex lighting, day/night-aware block light and a fuzz test against a brute-force oracle (960 random edits verified). |
| **MCP bridge security** | It sent `Access-Control-Allow-Origin: *` with no auth by default and parsed every POST as JSON, so any website could drive the editor with a "simple" `text/plain` POST. | Loopback-only browser origins plus the exact `app://voxelforge` origin, `Host` header guard against DNS rebinding, constant-time token checks, capped queue, `400` for malformed JSON and explicit preflight handling. |
| **Save integrity** | Saves and imported projects were trusted; one malformed or older file could throw during `Game.start()` or lock up the loader. | One `normalizeSaveData` gate with defaults, bounds and collection caps; version 4 save format; IndexedDB metadata/payload split; safe delete; legacy migration. |
| **Multiplayer accounts** | Durable identity was needed without turning a DB leak into account takeover, and full shards needed graceful admission. | SHA-256 token prefixes stored server-side, timing-safe password checks, op/member model with Members overlay, SQLite WAL snapshots, 48 h retention, FIFO join queue with expiry and a secret-free `/servers.json`. |
| **Blockwright audit** | VoxelForge was already ahead in engine depth, world generation, template count (28 vs 14), gameplay/sims, studio, scripting, model workbench, publishing and multiplayer. Blockwright won three narrow workflow areas. | Adopted only those wins: **Slice A** durable IndexedDB project library + save normalization, **Slice B** gamepad + block outline/ghost/pick + touch-mode override, **Slice C** template search/genre filter + Java/Bedrock model import + shared model library. Non-goals (React/TanStack rewrite, unused WebRTC layer, whole-chunk RLE saves, 16×64 chunks, procedural atlas/audio) documented and rejected. |
| **BlockForge audit** | A compact vanilla-JS sandbox that won four narrow authoring areas. No assets or art were copied. | **D1** Blockbench box UV, mirrored UV and free-form mesh import/export; **D2** VoxelScript world tools (`after`, `getBlock`, `setBlock`, `fill`, `height`, `biome`, `explode`); **D3** scripted `title`, `bossbar`, `sidebar`, `timer` and 10 Hz `region` triggers; **D4** five themed deterministic loot tables and weighted block drops. Non-goals (furnace fuel, slabs/stairs/metadata, liquid flow/random ticks, deterministic villages, more biomes, runtime mod definitions) documented. |
| **Desktop packaging** | `file://` breaks `fetch()` in the publisher and gives an opaque origin, so IndexedDB, publishing and MCP could not all work from a plain local file. | Electron serves `dist/` from a private privileged `app://voxelforge` scheme with MIME headers and a path-traversal guard; sandboxed renderer, blocked navigation/webviews, external link handling, save dialog for downloads. The single-file HTML embeds the runtime instead so publishing still works from disk. |

### Performance

Identical 81-chunk worlds, measured in Node ([CHANGES.md](CHANGES.md)):

| Benchmark | Before | After | Change |
| --- | ---: | ---: | ---: |
| Remesh all chunks | 721 ms | 123 ms | **5.9× faster** |
| Mine/place a block + remesh | 9.7 ms | 1.8 ms | **5.5× faster** |
| `getBlock` × 2,000,000 | 109 ms | 40 ms | **2.7× faster** |
| Chunk geometry memory | 31.1 MB | 19.8 MB | **−36%** |
| Terrain + light + mesh, 9×9 chunks | 1,424 ms | 557 ms | **2.5× faster** |

Bulk block placement into open sky is ~2–3× slower per block (about +1–2 µs each) — the cost of real flood-fill lighting. Terrain generation output is unchanged apart from an acacia canopy fix near chunk borders, so existing saves stay aligned.

---

## Verification, CI & releases

### Test suites

`npm test` runs:

- **10 `tsx` checks:** lighting fuzz vs brute-force oracle (960 edits), block traits (124 blocks, 28 with traits), entity presets (5 presets, 63 definitions), `.bbmodel` round-trip (blank rig, cubes, bones, UVs, box/mirror UVs, meshes, clips), Java/Bedrock import (faces, rotations, bones, caps, errors), world + mesher end-to-end, loot (deterministic themed chests, weighted drops, legacy drop strings), save normalization, gamepad mapping, and scripting (timers, world tools, presentation, regions, catalog).
- **3 `node --test` suites:** world store, SQLite world store (WAL, snapshots, retention, migration, members) and the open-world server (accounts, queueing, directory endpoint); 15 Node tests pass.

`npm run build:single` and `npm run build:exe` both run `tsc --noEmit`, the runtime build and the Vite production build before packaging.

### Packaging QA performed for v1.1.0

- **Electron unpacked build:** loads from `app://voxelforge`, 28 template cards, Creative Sandbox launches, publisher builds a 5-file `web` zip with the standalone runtime and exports a working project snapshot.
- **Portable EXE:** extracts and launches, loads `app://voxelforge/index.html`, exposes `window.voxelforge`, 28 template cards.
- **Single-file HTML (Edge, `file://`):** 28 cards, embedded runtime detected, Creative Sandbox launches, publisher export produces a 5-file zip with the bundled runtime, `saveGame` writes the latest localStorage save and the IndexedDB `voxelforge` database.
- **MCP from Electron:** browser bridge probe and `/health` report online; a real `state` command posted to the bridge returns `ok: true` with session data.
- **Packaged asar:** only `build/icon.png`, `dist/**`, `electron/main.cjs` and a trimmed `package.json` (`name: voxelforge`, `version: 1.1.0`, `main: electron/main.cjs`).

### CI and releases

- **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on pushes to `main`, pull requests and manual dispatch: Node 24, `npm ci`, `npm run build:single`, `npm test`.
- **Release** ([`.github/workflows/release.yml`](.github/workflows/release.yml)) runs on `v*` tags or manual dispatch (optional `tag` input, defaults to `v<package version>`):
  1. **Single-file HTML job** (Ubuntu): `npm ci` → `npm test` → `npm run build:single` → verify the runtime marker and upload `VoxelForge-*.html`.
  2. **Windows portable EXE job** (Windows): `npm ci` → `npm run build:exe` → verify the portable EXE is > 40 MB and upload it.
  3. **Release job** (Ubuntu): downloads both artifacts and runs `gh release create` (or `gh release upload --clobber` for an existing release), then prints the release URL and asset names. On manual dispatch it creates the tag at the dispatched commit if it does not exist.

To cut a release: bump `version` in `package.json` (currently `1.1.0`), commit, then push a matching tag such as `v1.1.0` — or run **Actions → Release → Run workflow**.

---

## Known limitations & notes

- **Scripts are not sandboxed.** VoxelScript and visual-rule text run with `new Function` and full page access; an infinite loop (`while (true) {}`) freezes the tab. Only open projects you trust. A real fix needs a Worker or iframe sandbox.
- **Main-thread world streaming.** Terrain generation and chunk meshing run on the main thread, so fast flight across new terrain can hitch. Moving it to a Worker would complicate the single-file exported runtime.
- **No volumetric transparency for lighting.** Transparent blocks do not dim light, so water is not darker underneath.
- **Multiplayer is a relay, not a full game server.** No server-side simulation, and PvP/entity sync are not simulated server-side; invite rooms are host-owned and frames are JSON. Shared-world phases 3–4 are still design work.
- **MCP is desktop/dev only.** The single-file HTML opened from `file://` has an opaque origin and is rejected by design. Use the EXE or the dev server when you need AI control.
- **Unsigned Windows EXE.** No code-signing certificate is configured; SmartScreen may warn on first launch.
- **Browser storage limits apply to the single-file HTML.** Worlds live in the browser profile's IndexedDB/localStorage for that origin; clearing site data removes them. Export worlds from **My worlds** for backups.
- **Dependency advisories.** `npm audit --omit=dev` reports **0 vulnerabilities** in runtime dependencies. The full `npm install` (including Electron/electron-builder build tooling) reported 12 advisories at packaging time (6 moderate, 5 high, 1 critical); these are in the development/packaging toolchain and were not force-upgraded because the fixes are breaking.

---

## License

VoxelForge is released under the [MIT License](LICENSE) © 2026 OmarTools. You are free to use, copy, modify, merge, publish, distribute, sublicense and sell copies of the software, including commercially, provided the copyright and permission notice are included in all copies or substantial portions.

---

## Documentation

- [CHANGES.md](CHANGES.md) — full feature, fix and performance notes.
- [docs/templates.md](docs/templates.md) — the living template tracker with hooks, systems and roadmap.
- [docs/plan.md](docs/plan.md) — implementation slices and acceptance criteria.
- [docs/multiplayer.md](docs/multiplayer.md) — multiplayer design and implementation.
- [docs/blockwright-roadmap.md](docs/blockwright-roadmap.md) — audit verdict, adopted slices and explicit non-goals.
- [docs/blockforge-roadmap.md](docs/blockforge-roadmap.md) — audit verdict, D1–D4 details and explicit non-goals.
- [mcp/README.md](mcp/README.md) — MCP setup, tool list, HTTP API, security and troubleshooting.

<p align="center"><sub>VoxelForge v1.1.0 · Forge worlds. Ship games.</sub></p>
