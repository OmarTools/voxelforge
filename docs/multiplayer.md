# VoxelForge Multiplayer — Design & Implementation

**Status:** Phase 1 (invite rooms) and Phase 2 (the persistent shared world, accounts, access
control and operator tools) are implemented and shipped behind a server flag. Phases 3–4 remain
design work.
**Scope:** an *additional* way to play. Single-player stays first-class and fully offline.

---

## What ships today

The online slices run on top of the existing offline game. Everything here is opt-in: with no server
configured, the bundle behaves exactly like the single-player build.

### Running it locally

```bash
npm run server        # invite rooms on ws://127.0.0.1:8787, health at /health
npm run server:open   # shared world only (SQLite, data/worlds/open.sqlite)
npm run dev           # game on http://127.0.0.1:5177
```

Open `http://127.0.0.1:5177/?server=ws://127.0.0.1:8787`, choose **Multiplayer** on the title screen,
then host a room or start/join the shared world. Invite links look like
`http://127.0.0.1:5177/?server=ws://127.0.0.1:8787&room=CINDER-4F2K`; `?room=` pre-fills the join box
and a bare suffix (`4F2K`) also works. Building with `VITE_MULTIPLAYER_URL=wss://play.example.com`
shows the Multiplayer entry without any query string.

The server reads:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8787` | WebSocket + health port |
| `HOST` | `0.0.0.0` | Bind address |
| `MODES` | `rooms` | `rooms`, `open`, or `both` (`--open` = open only) |
| `SERVER_NAME` | `VoxelForge Server` | Public name in hello, `/health` and `/servers.json` |
| `WORLD_FILE` | `data/worlds/open.json` | Legacy shared-world save; imported once on first boot |
| `WORLD_DB` | `open.sqlite` beside `WORLD_FILE` | Live SQLite database (WAL, world + snapshots + members) |
| `WORLD_RETENTION_MS` | `172800000` (48 h) | How long world snapshots are retained |
| `WORLD_SNAPSHOTS` | `512` | Hard cap on retained snapshots |
| `OPEN_CAPACITY` | `16` | Concurrent shared-world slots (2–32) |
| `QUEUE_TTL_MS` | `120000` (2 min) | Drop a queued client that goes quiet for this long |
| `QUEUE_SWEEP_MS` | `5000` | How often stale queue entries are checked |
| `OPEN_PASSWORD` | *(empty)* | Shared-world password; unset means no password |
| `OPEN_ALLOWLIST` | *(empty)* | Extra comma-separated display names allowed into the shared world |
| `ADMIN_TOKEN` | *(empty)* | Token a client may claim per-session operator rights with |
| `ALLOWED_ORIGINS` | *(any)* | Comma-separated browser-origin allowlist |

`OPEN_PASSWORD` and the allowlist gate the shared world *before* genesis, so an unauthorized
visitor cannot create the world or fill the save file with a stranger's template. The password is
an operator secret and is never sent to clients; the lobby only learns whether a password or
allowlist exists. `OPEN_ALLOWLIST` remains a static env convenience, while the durable allowlist
lives in the member table and is edited from the in-game **Members** overlay. Set `ADMIN_TOKEN`
when the operator cannot reach the server console (hosted deployments) — otherwise grant op with
the console `op <name>` command or the member overlay. An operator token also bypasses the member
allowlist, but never the password.

The legacy `open.json` is imported into SQLite on first boot and left untouched, so an older
server can still be started against it. Delete `open.sqlite` to start over; snapshots are pruned
to 48 h / 512 rows automatically.

Set `ALLOWED_ORIGINS` before exposing the socket publicly, and terminate TLS in front of it.
`GET /servers.json` is the optional public directory entry: server name, version, mode, player and
queue counts, capacity, template key and whether a password/allowlist is required — never names,
tokens or hashes.

### What works today

| Area | Behaviour |
|---|---|
| Transport | One WebSocket per session, JSON text frames, protocol `1`, 4 s ping |
| Modes | Invite rooms, one persistent shared world, or both per server |
| Invite rooms | `WORD-XXXX` codes, create/join/late join, 8 players, 24 h TTL, host-owned |
| Shared world | One world per process, joins without a code, survives restarts, 16 slots by default (max 32) |
| Accounts | Guest sessions are anonymous; a member token in `localStorage` gives a durable identity; ops are members with moderation rights. Only a SHA-256 prefix of the token is stored |
| World | Host/first player uploads `seed`, `baseY`, `skyTime`, `rules`, `spawn` and the edit list; everyone regenerates the same deterministic terrain and replays the edits |
| Movement | 66 ms client input (≈15 Hz), 12 Hz server snapshots, remote avatars smoothed toward the latest snapshot |
| Blocks | Place/break apply locally first, are relayed, then reach peers through `Game.applyRemoteBlock` (never re-recorded in the local edit log) |
| Chat | Enter opens chat, Enter sends, Esc cancels; 180 chars, 5 messages / 10 s; `/help` and operator commands |
| Roster | Live player list with host/op/member badges, player count, round-trip latency and the caller's role |
| Access | Optional `OPEN_PASSWORD` and/or allowlist, checked before genesis; durable member allowlist edited in the Members overlay; the lobby shows only "password"/"private" flags |
| Operators | Durable member op grants plus per-session console/`ADMIN_TOKEN` rights; `/kick`, `/time`, `/save`, `/say`, `/op`, `/deop`, `/allow`, `/unallow`, `/members`, `/queue` |
| Capacity | When the shared world is full, joins wait in a FIFO queue with live positions; stale entries expire after `QUEUE_TTL_MS` |
| Persistence | SQLite (WAL) world file + per-save snapshots retained 48 h (512 max), autosave every 30 s, on last leave, and on shutdown |
| Directory | `GET /servers.json` publishes name/mode/players/capacity/queue/flags with no secrets |
| Saves | `saveGame()` is a no-op while `game.multiplayerActive`; the local slot is never written from a server world |
| Leaving | Pause menu → *Leave multiplayer room*; the host leaving closes an invite room, a shared world stays open |

### Accounts, access and operators

There are three roles. They change what a player may do, never whether the offline game works.

| Role | How you get it | What it means |
|---|---|---|
| **Guest** | Connect without a member token | Anonymous session, normal chat/play rights, cannot be allowlisted or opped durably |
| **Member** | The lobby generates a random token on first use and keeps it in `localStorage` (`voxelforge.net.member`) | A durable identity: the same token is the same member across tabs, reloads and restarts; can be allowlisted and opped |
| **Operator** | A member granted `op`, or a guest given session rights via the console/`ADMIN_TOKEN` | Moderation: member overlay, kick/time/save/say and the op commands below |

The server never stores the token: `hello`, `check_open` and `join_open` carry it, and the server
keeps only its SHA-256 prefix as `member_id`. The member row stores the last display name, the
allowlist/op flags and timestamps. The **identity chip** in the lobby shows `Guest`, `Member` or
`Operator` and can switch between guest and member. A token always represents the same member, so
switching to guest and back restores the same allowlist/op state.

The shared world is public by default. Two gates can be added before launch:

```bash
OPEN_PASSWORD=hunter2 OPEN_ALLOWLIST="Ada, Grace" npm run server:open
```

- The password is compared as SHA-256 digests with `timingSafeEqual`; the plaintext never leaves the
  process.
- The durable allowlist is the `members.allowlisted` flag, edited by ops in the in-game **Members**
  overlay (add by display name or member id, allow/unallow, op/deop). Grants survive restarts.
  `OPEN_ALLOWLIST` remains a static env convenience for bootstrapping the first ops.
- A member passes the allowlist when either flag is set; **op implies allowlisted**. Guests can
  still enter when no allowlist is configured. The static name list matches case-insensitively and
  stays a friendly-server filter.
- Failed password/allowlist attempts share the 5-per-minute per-IP join limiter.
- The lobby renders the lock flags, a password field, and a Join/Start button. The client performs
  a `check_open` preflight, so a typo is rejected in the lobby instead of after terrain generation.

`ADMIN_TOKEN` is a **session-scoped override**: a client that claims it becomes an operator for that
socket and also bypasses the member allowlist (but never the password). The browser keeps the token
in `sessionStorage` and re-claims it after a reload. The console `op <name>` and the overlay's op
toggle are durable for members and session-scoped for guests. Without an operator account,
`ADMIN_TOKEN` is the only way into a hosted server whose console you cannot reach.

Operator chat commands:

| Command | Effect |
|---|---|
| `/help` | Show the command list (everyone can run this) |
| `/kick <name> [reason]` | Remove one player and close their socket; the world stays open |
| `/time <0-24>` | Set the shared-world sky time and push it to every client |
| `/save` | Write the shared world to disk immediately |
| `/say <text>` | Broadcast a system chat line |
| `/op <name>` / `/deop <name>` | Grant/revoke operator rights; durable for members |
| `/allow <name\|id>` / `/unallow <name\|id>` | Add/remove a member from the durable allowlist |
| `/members` | Count members, allowlisted members and queued players |
| `/queue` | Show the shared-world queue and capacity |

Server console: `help`, `status`/`players`, `say <text>`, `kick <name> [reason]`,
`op <name>`, `deop <name>`, `save`, `time <0-24>`, `quit`. The console is line-based and safe to
pipe from a process manager, and its `kick`/`op`/`deop` search every room. Console `op` on a member
is durable too.

### Deliberate limits

- **Relay authority, not simulation.** The server validates and rebroadcasts; it does not run physics
  yet. A horizontal speed guard (18 m/s) rejects teleport-style input, and block edits are checked for
  reach (≤ 7.5 blocks) and id range.
- **No host migration.** Invite rooms belong to their creator; when the host leaves, the room closes.
- **Shared-world genesis comes from the first player.** The server cannot compute a template's base
  height on its own yet, so whichever client starts an empty shared world uploads its descriptor. From
  then on the server's saved copy is authoritative.
- **Shared-world settings are operator-managed.** There is no player host, so ordinary clients cannot
  change room settings; operators moderate through chat commands or the server console. Time and
  persistence commands apply to the shared world only.
- **Sky time is frozen at genesis until an operator changes it.** `/time` updates the descriptor and
  all connected clients; day/night still does not advance on its own.
- **No reconnect loop.** A dropped socket returns to the main menu; rejoining reloads the world.
- **JSON, not binary.** Frames stay human-inspectable until the message set settles.
- **Per-client systems.** Entities, damage, objectives and sims still run locally and are not
  synchronised, so there is no PvP yet.

---

## 0. Ground rules

These are non-negotiable and should be checked on every multiplayer PR.

1. **Additive, never replacing.** `npm run dev` and `npm run build` keep producing today's offline
   game. No server, no account, no network call is required to launch, save, or finish a world.
2. **Same codebase, second entry point.** The server reuses `src/content` (templates, prefabs,
   recipes, entities) and the game systems. It is not a fork.
3. **Local saves keep working.** `localStorage["voxelforge.save.latest"]` and the
   `GameSaveData` shape stay the single-player format. Server worlds use the same shape plus
   server-only fields, so a world can be exported from a server and opened locally (and vice versa).
4. **Offline UI is unchanged.** Multiplayer entries only appear when a server URL is configured
   (build flag or `?server=`), so the GitHub Pages / static build looks and behaves exactly as it
   does now.
5. **No silent world mutation.** Joining a server never overwrites the local save slot.

---

## 1. The two modes

The request is explicit: one invite-based mode, and one mode where players join a single shared
world directly — **not** a room per group.

### Mode A — Invite Rooms

A private world created on demand, reachable only by code or link.

| Aspect | Behaviour | Status |
|---|---|---|
| Entry | Multiplayer on the title screen; leave from the pause menu | **shipped** |
| Address | `https://play.example.com/?server=wss://play.example.com&room=CINDER-4F2K` (code is the whole credential) | shipped |
| Capacity | 2–8 | shipped (max 8) |
| Lifetime | host-owned; ends when the host leaves, 24 h TTL | shipped |
| Discovery | none — no public list, no matchmaking | shipped |
| Persistence | snapshot on create, autosave while active, kept 30 min after the last player leaves | **rooms are in-memory; shared world persists** |
| Settings | host picks template, difficulty, PvP, keepInventory, friendly fire | wire format + server relay only; no host UI yet |
| Use cases | friends playing Cinderburst, a one-off survival session, testing a template together | any of the 28 templates can be hosted today |

Room codes are short, human-readable, and rate-limited (5 failed joins per IP per minute) so they
can't be brute-forced.

### Mode B — Open World (one shared shard)

The server hosts **one** world. Everyone who connects is in that same world. There is no room
concept and no per-group instancing.

| | |
|---|---|
| Entry | "Join server" → address, or a server-browser entry, or a `voxelforge://` link |
| Address | `wss://play.example.com` — one world per server process |
| Capacity | 16–32 concurrent (configurable); queue with position when full |
| Lifetime | persistent 24/7; the world only ticks while at least one player is connected |
| Discovery | optional public server list; otherwise address-only |
| Persistence | SQLite (WAL) world file + snapshots every save, pruned after 48 h |
| Permissions | guest → member → op; optional allowlist and/or server password |
| Use cases | a community survival world, a persistent Cinderburst ladder, a shared creative plot world |

**Implemented subset (2026-11-19):** one shard per process (`MODES=open|both`), joins without a code,
genesis from the first player's descriptor, SQLite (WAL) world record + 48 h snapshot retention with
one-time `open.json` import, autosave every 30 s / on last leave / on shutdown, optional password +
allowlist gates, durable guest/member/op accounts with a Members overlay, a FIFO join queue with
positions and stale-entry expiry, per-session `ADMIN_TOKEN` operators plus durable member ops,
`/kick`, `/time`, `/save`, `/say`, `/op`, `/deop`, `/allow`, `/unallow`, `/members` and `/queue`, and
`GET /servers.json`. Not yet: multiple shards per process, server-owned simulation, public server
browser UI.

**The distinction in one line:** *a room creates a world for a group; open world is a world that
people join.*

Both modes share the same server binary, protocol, and world format. The only difference is how a
session is allocated:

```
connect ──► auth ──► mode?
                     ├─ room  : look up code → attach to that world instance
                     └─ open  : attach to the singleton shard world
```

A server can enable either mode, both, or neither (`mode: "rooms" | "open" | "both"`).

---

## 2. Architecture

### 2.1 Authority model

**Server-authoritative, client-predicted.** The server owns blocks, entities, inventory, damage,
bombs, fuses, crates, and objective counters. Clients send *inputs*; the server sends *state*.

Lockstep is explicitly rejected: floating-point physics is not bit-identical across machines and
browsers, so determinism cannot be assumed. Prediction + reconciliation is the correct model.

| Loop | Rate | Payload |
|---|---|---|
| Server sim tick | 20 Hz | inputs applied, physics, sim systems |
| Server snapshot | 12 Hz | player states, entity deltas, bomb/fuse state |
| Client input | 20 Hz | move vector, yaw/pitch, action bits |
| Client render | display rate | interpolate remote players 100 ms behind |

### 2.2 Module split

The blocker today is coupling: world gen, entities, and sims all assume a browser + `THREE`.

```
src/
  core/                  ← NEW: no DOM, no renderer, no THREE
    world/               ← VoxelWorld generation + edits (seed → chunks)
    sim/                 ← BomberSystem, RoyaleSystem, SiegeSystem, …
    entities/            ← spawn, AI, damage resolution
    inventory/           ← stack logic, power-up consumption
  engine/                ← browser-only: renderer, input, HUD, audio, menus
  net/                   ← NEW: protocol, client transport, prediction
server/                  ← NEW: node entry point
  index.mjs              ← ws server, rooms/shard, members, queue, validation
  world-store-sqlite.mjs ← live SQLite world/snapshot/member store
  world-store.mjs        ← legacy JSON store (import source + compatibility tests)
  (protocol stays shared via src/net/protocol.ts)
```

`THREE.Vector3` is the main offender. Replace it in `core/` with a tiny `Vec3` struct and convert
at the renderer boundary. This is mechanical but touches a lot of files; do it incrementally,
template by template.

### 2.3 What is already sync-friendly

| Existing piece | Multiplayer use |
|---|---|
| `VoxelWorld.getEdits()` → `[x, y, z, id][]` | The world is a seed plus a diff list. Sync the seed once, then stream edits. |
| Seeded terrain generation | No terrain transfer on join; both sides generate identical chunks. |
| `Game.buildProjectData()` | Already contains seed, edits, entities, player, rules — becomes the world file. |
| `serializeEntity()` | Clean entity wire format; add a `netId` and velocity. |
| `SimSystem` interface | Sims are already isolated behind one interface; Cinderburst is a 4-slot arena with compact state. |
| `BomberSystem` | Best first online mode: fixed grid, 3 power-ups, no terrain generation during a round. |

### 2.4 Protocol sketch

Phase 1 ships a JSON envelope that mirrors the binary plan, so the transport can be swapped without
touching session logic. Every frame is `{ "t": "<type>", … }`:

```
C→S  hello        { protocol, name, version, member? }
S→C  hello        { protocol, version, playerId, serverTime, modes, openAccess, admin, openWorld, member, queue }
C→S  create_room  { name, world: { templateKey, seed, baseY, skyTime, rules, spawn, edits[] }, settings }
C→S  join_room    { name, code }
C→S  check_open   { name, password?, member? }   // gate preflight, no join
S→C  open_ok      { locked, private }
C→S  join_open    { name, password?, member?, world? }   // world only for genesis
S→C  room_joined  { room, you: { id, op, member, role, spawn, yaw }, world, players[] }
S→C  player_joined / player_left / host_changed / room_closed
C→S  op           { token }             S→C  op      { op, by? }
C→S  input        { seq, x, y, z, yaw, pitch, moving }
S→C  snapshot     { tick, players: [{ id, x, y, z, yaw, pitch, moving, host, op, member, role }] }
C→S  block        { x, y, z, id }
S→C  block        { x, y, z, id, from }
C→S  chat         { text }              S→C  chat   { from, name, text, at, system? }
C→S  queue_leave                        S→C  queued|queue_update { position, size, capacity }
C→S  member_list                        S→C  member_list { members[], capacity, queue, locked, private }
C→S  allowlist_add|allowlist_remove { id }
C→S  member_op    { id, op }
C→S  settings|kick|leave|ping           S→C  settings|time|error|pong
```

`member` is the opaque `localStorage` token; the server hashes it and never echoes it back. `id` in
the member messages is the stored `member_id` (or a display name, resolved server-side). Member
messages are operator-only; `queued`/`queue_update` keep the `join_open` promise pending until a
slot frees or the queue entry expires.

The binary target (still the goal for Phase 2+) is:

```
C→S  Hello        { protocol, name, version }
S→C  Welcome      { playerId, mode, worldName, tickRate, seed, templateKey, rules }
S→C  ChunkData    { cx, cz, palette, rle }
S→C  WorldEdits   { [[x,y,z,id], …] }
C→S  Input        { seq, moveX, moveZ, yaw, pitch, buttons }
S→C  Snapshot     { tick, ackSeq, players[], entities[], bombs[] }
S→C  BlockChanged { x, y, z, id }
C→S  PlaceBlock   { x, y, z, face, item }
C→S  UseItem      { slot }
C→S  Chat         { text }
S→C  Event        { kind, payload }   // crate opened, rival out, round won
```

Binary target rules:
- Inputs carry a sequence number; snapshots ack the last one processed.
- Positions are sent as fixed-point (1/32 block) — 3 × `int32` per player.
- Entity deltas, not full lists: spawn/despawn/state-change only.
- Edits are broadcast as diffs; late joiners get `WorldEdits` once.

### 2.5 Persistence

Invite rooms are in memory only: they die with the host. The shared world and its members live in
one SQLite database (Node's built-in `node:sqlite`, WAL mode):

```
data/
  worlds/
    open.sqlite               ← live world + snapshots + members
    open.sqlite-wal / -shm
    open.json                 ← optional legacy save, imported once and left untouched
```

| Table | Contents |
|---|---|
| `world` | One row: the current `{ version, savedAt, createdAt, world, settings, edits[] }` record and its revision |
| `world_snapshots` | One row per save, same record plus `saved_at`; the crash-safe history |
| `members` | `member_id` (SHA-256 prefix of the token), last display name, `allowlisted`, `op`, `created_at`, `last_seen` |
| `meta` | Schema/migration markers, including the legacy import flag |

Each flush runs in one `BEGIN IMMEDIATE` transaction that updates the live row and appends a
snapshot. Snapshots older than `WORLD_RETENTION_MS` (48 h) are pruned on write, with a
`WORLD_SNAPSHOTS` cap (512) as a second safety net. Flushes happen every 30 s while dirty, when the
last player leaves, and on `SIGINT`/`SIGTERM`; a corrupt database is reported and the server starts a
fresh world rather than crashing.

On first boot, an existing `open.json` is imported into an empty database and the JSON file is left
untouched, so an older server can still start against it. `WORLD_FILE` selects the legacy path and
its `.json` extension is swapped for `.sqlite`; `WORLD_DB` overrides the database path directly.
Delete the SQLite file to start over.

The larger layout below remains the target for multi-world hosting:

```
data/
  worlds/
    <worldId>/
      world.sqlite    ← GameSaveData + members + snapshots
  rooms/
    <code>.json       ← room metadata + pointer to a world snapshot
```

### 2.6 Security

- Never trust a client block placement: validate reach, id range and the edit budget. Phase 1
  enforces reach ≤ 7.5 blocks, a known block id, and a per-room edit cap; line-of-sight and
  target-cell checks come with server-side simulation.
- Rate-limit inputs (drop clients sending > 60/s), chat (5 msgs / 10 s), and room-code attempts.
  Phase 1 ships the chat limit and 5 failed joins per IP per minute. Failed shared-world passwords
  and operator tokens use the same per-IP limiter.
- Shared-world passwords and `ADMIN_TOKEN` are compared by SHA-256 digest with `timingSafeEqual`;
  the plaintexts stay on the server. Member tokens never reach the database — only a SHA-256 prefix
  is stored as `member_id`, so a leaked database cannot impersonate a member. Display names are
  labels, not credentials: durable rights always key off `member_id`, and session rights off the
  socket. The static name allowlist remains a friendly-server filter.
- Member tokens are generated client-side, kept in `localStorage`, and treated as bearer secrets:
  the member list (ids, names, flags) is only sent to operators, while `/servers.json` exposes
  counts and booleans only.
- Queue entries keep their place until they are admitted or go quiet for `QUEUE_TTL_MS`; a dropped
  socket leaves the queue immediately, and admissions are re-checked against live capacity.
- Server owns damage and drops; the client only renders the result. Not yet — each client still owns
  its own entities.
- Cap snapshot size per player per tick (drop far entities before dropping nearby ones).
- Optional TLS via a reverse proxy (Caddy/nginx) — never ship a plaintext public endpoint.

---

## 3. Refactor checklist

Phase 1 shipped *without* this split: it relays client-simulated positions and trusts each client's
own entities. The checklist stays the gate for server-authoritative movement, damage and sims.

- [ ] Introduce `Vec3` and remove `THREE` from `core/`
- [ ] Move `VoxelWorld` generation + edits behind a renderer-free interface
- [ ] Decouple `GameEntity` from `THREE.Object3D` (separate sim state from the visual model)
- [ ] Extract inventory/power-up logic from `Player`
- [ ] Make `SimSystem` implementations tick without `Game`'s DOM-bound fields
- [ ] Add `netId` to entities and a stable entity id scheme
- [ ] Split `GameSaveData` into `WorldState` (server) and `ClientState` (camera, HUD, settings)
- [ ] Keep `npm run build` byte-compatible with today's offline bundle

---

## 4. Phases

### Phase 0 — Foundations (no networking yet)
- [ ] `core/` split, `Vec3`, headless world tick test
- [ ] `server/smoke.ts` that generates a world and ticks it 600 times in Node
- [ ] Verify a headless round of Cinderburst resolves with bots (already possible via sim QA)

### Phase 1 — Invite Rooms MVP (shipped 2026-11-15)
- [x] WebSocket server + room create/join by code
- [x] Movement sync — client-simulated and server-relayed; prediction/reconciliation pending
- [x] Block place/break sync
- [x] Chat + player list + join/leave toasts
- [x] Room settings and host controls — wire format + server relay; host UI pending
- [x] One template end-to-end — every template can host; Creative and Survival were QA'd

### Phase 2 — Open World (shipped 2026-11-19)
- [x] Singleton shard mode — `MODES=open|both`, one shared world per process
- [x] Persistent world file, autosave + snapshots — `server/world-store-sqlite.mjs`, `data/worlds/open.sqlite`
- [x] SQLite world file + 48 h retention — WAL store, 512-snapshot cap, one-time `open.json` import
- [x] Allowlist / password / op commands — `OPEN_PASSWORD`, `OPEN_ALLOWLIST`, `ADMIN_TOKEN`, console,
      `/kick`, `/time`, `/save`, `/say`, `/op`, `/deop`, `/allow`, `/unallow`, `/members`, `/queue`
- [x] Full guest/member/op account model and a durable allowlist UI — hashed member tokens,
      **Members** overlay, durable op grants
- [x] Join queue and capacity handling — FIFO queue with live positions, `queue_leave`, TTL sweep
- [x] Public server-list JSON endpoint — `GET /servers.json`

### Phase 3 — Game modes online
- [ ] Cinderburst 2–4 player PvP with server-owned fuses and crates
- [ ] Royale and Siege co-op
- [ ] Shared objectives and quest progress rules (per-player vs world)

### Phase 4 — Operations
- [ ] Dockerfile + `docker-compose.yml` (server + Caddy)
- [ ] Metrics endpoint, structured logs, crash restart
- [ ] Backup restore CLI
- [ ] Version handshake and graceful "server outdated" message

---

## 5. Hosting

| Option | Fit | Notes |
|---|---|---|
| Hetzner CX22 / DigitalOcean droplet + Docker | Best value; full control; persistent disk | €4–6/mo, dozens of 8-player rooms or one 32-player shard |
| Fly.io (shared-cpu-1x, 512 MB + volume) | Easiest deploys, scale-to-zero, regions | $3–5/mo per machine; volume for worlds |
| Railway / Render | Zero-ops beta | $5–7/mo; watch idle spin-down |
| Cloudflare Durable Objects | One DO per world, WebSocket hibernation | Cheap at small scale, but the 20 Hz tick needs alarm-driven design |

A single Node process is enough for the first year. Shard only when one process can't hold the
player count — the world format is per-file, so sharding is "one process per world directory".

Bandwidth budget: ~30–60 KB/s per player after the initial chunk load. A 32-player shard is
roughly 2 MB/s outbound at peak, which any small VPS handles.

---

## 6. Effort

| Milestone | Estimate |
|---|---|
| Phase 0 (core split) | 1–2 weeks |
| Phase 1 (rooms MVP) — shipped 2026-11-15 as a relay slice | 2–3 weeks |
| Phase 2 (open world + admin) — shipped 2026-11-19 | 2 weeks |
| Phase 3 (online game modes) | 3–4 weeks |
| Phase 4 (ops polish) | 1 week |
| **Total to product-grade** | **~2–3 months of focused work** |

Ship Phase 1 behind a flag first; it validates the protocol before the world-persistence and
permission work lands.

The shipped Phase 1 is a *relay* MVP: it proves rooms, joins, movement visibility, chat and block
sync without waiting on the headless core split. Phase 2 adds the persistent shard, accounts,
durable moderation and queueing on the same relay protocol. The server-authoritative version
(Phase 0 + a real server tick) is still the target for Phase 3, and the remaining Phase 1 checklist
items are tracked in §3.

---

## 7. Open questions

- **Do open-world players share quest progress or keep their own?** Recommendation: per-player,
  with world-level events (boss kills, wave clears) shared.
- **Does the open world tick while empty?** Recommendation: no — freeze time and crops; resume on
  join. Keeps CPU and surprise logged-out deaths at zero.
- **One shard per template, or one world that changes template?** Recommendation: one shard per
  template key (`open/survival`, `open/creative`), so Cinderburst never fights a survival world
  for space.
- **Guest identity vs accounts.** Resolved for now: a durable random member token in `localStorage`
  gives a stable identity, and guests stay anonymous. Email/password or cross-device sign-in only
  when cross-device saves are actually requested.
- **Moderation.** The members overlay covers allow/unallow and op/deop; a chat filter and `/mute`
  remain open for v1.1.

---

## 8. Risks

| Risk | Mitigation |
|---|---|
| Core refactor destabilises single-player | Land it in small PRs with the 28-template smoke test as the gate |
| Snapshot bandwidth blows up with entities | Delta encoding + distance culling; measure early with a bot-filled world |
| Cheating in PvP | Server-owned sim state; client inputs only |
| Save corruption on crash | SQLite WAL + per-save snapshots + a `--verify` CLI |
| Two code paths drift | One `GameSaveData` schema, shared types in `src/net/protocol.ts` |
| Scope creep into "replace single-player" | Section 0 ground rules, enforced in review |

---

## 9. Decision log

| Date | Decision |
|---|---|
| 2026-11-06 | Multiplayer stays a proposal; no implementation yet. |
| 2026-11-06 | Two modes required: invite rooms **and** one shared open world. No per-group instancing in open mode. |
| 2026-11-06 | Server is additive; offline builds and local saves are unchanged. |
| 2026-11-06 | Server-authoritative with client prediction; lockstep rejected. |
| 2026-11-15 | Phase 1 shipped as an invite-room **relay** slice: JSON frames, server rebroadcasts validated client positions. Server simulation waits for the headless core split. |
| 2026-11-15 | Room codes are `WORD-XXXX`, case-insensitive; joins accept the bare suffix. Rooms are host-owned and die with the host — no migration in v1. |
| 2026-11-15 | Multiplayer is gated on `?server=` or `VITE_MULTIPLAYER_URL`; no server means no socket, no extra UI, no change to the offline bundle. |
| 2026-11-15 | Local saves are frozen while attached: `Game.saveGame()` returns early on `multiplayerActive`, so a server world can never overwrite `voxelforge.save.latest`. |
| 2026-11-15 | Shared world: one shard per process, selected with `MODES=open` or `MODES=both`; rooms stay invite-only and in memory. |
| 2026-11-15 | Shared-world genesis comes from the first player's descriptor because the server cannot derive a template's `baseY` yet; the saved copy is authoritative afterwards. |
| 2026-11-15 | Shared world persists as atomic JSON with 8 rolling backups; SQLite and 48 h retention wait for the multi-world layout. *Superseded 2026-11-19.* |
| 2026-11-15 | Shared-world access is optional and checked **before** genesis: `OPEN_PASSWORD` plus a comma-separated, case-insensitive `OPEN_ALLOWLIST`. Secrets are compared as SHA-256 digests with `timingSafeEqual`, and failed gate attempts share the join limiter. |
| 2026-11-15 | Operators are per session, never name-based: the console can `op <name>`, or a client can claim `ADMIN_TOKEN`. The token lives in `sessionStorage` and is re-claimed after a reload. |
| 2026-11-15 | Operator chat commands are `/help`, `/kick`, `/time`, `/save`, `/say`, `/op`, `/deop`; the same actions exist on the stdin console. `/time` and `/save` apply to the shared world only. |
| 2026-11-15 | The lobby preflights the gate with `check_open`, so a wrong password is rejected before terrain generation. If two players race genesis, the server's saved descriptor wins and the losing client regenerates. |
| 2026-11-19 | Member identity is a random client token in `localStorage`; the server stores only its SHA-256 prefix as `member_id`. No token means guest. A token is the same member across tabs, reloads and server restarts. |
| 2026-11-19 | The allowlist and op grants are durable rows in SQLite, edited from the **Members** overlay; op implies allowlisted. `ADMIN_TOKEN` stays a session-scoped override that bypasses the allowlist but never the password, and console `op` is durable for members. |
| 2026-11-19 | The shared world moved from atomic JSON + rolling backups to one SQLite WAL database holding `world`, `world_snapshots`, `members` and `meta`. Snapshots are kept 48 h (512 max) and an existing `open.json` is imported once, then left untouched. |
| 2026-11-19 | Shared capacity defaults to 16 and can be raised to 32; invite rooms keep their 8-player default. A full shard puts joins in a FIFO queue (`queued`/`queue_update`), keeps the join promise pending, and expires entries after `QUEUE_TTL_MS`. |
| 2026-11-19 | `GET /servers.json` publishes only name, version, mode, player/queue counts, capacity, template key and password/allowlist booleans; member names, ids and tokens stay operator-only. |
