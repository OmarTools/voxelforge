import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { defaultDbPath } from '../server/world-store-sqlite.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SERVER = path.join(ROOT, 'server', 'index.mjs');

function getJson(port, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathname, timeout: 1500 }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error(`${pathname} timeout`)));
  });
}

function health(port) {
  return getJson(port, '/health');
}

async function waitForHealth(port, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      return await health(port);
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw lastError ?? new Error('server did not start');
}

function startServer(port, worldFile, extraEnv = {}) {
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', MODES: 'open', ...extraEnv };
  if (worldFile) env.WORLD_FILE = worldFile;
  const child = spawn(process.execPath, [SERVER], {
    cwd: ROOT,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const output = [];
  child.stdout.on('data', (chunk) => output.push(String(chunk)));
  child.stderr.on('data', (chunk) => output.push(String(chunk)));
  return { child, output };
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    child.once('exit', () => resolve());
    child.kill();
    setTimeout(() => {
      if (child.exitCode === null) child.kill('SIGKILL');
      resolve();
    }, 3000).unref();
  });
}

function connect(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const message = JSON.parse(String(raw));
    inbox.push(message);
    for (const waiter of [...waiters]) {
      if (waiter.match(message)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      }
    }
  });
  const ready = new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  return {
    ws,
    inbox,
    waitFor(match, timeoutMs = 6000) {
      const found = inbox.find(match);
      if (found) return Promise.resolve(found);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiters.splice(waiters.indexOf(waiter), 1);
          reject(new Error(`timed out waiting for message; saw ${inbox.map((m) => m.t).join(', ')}`));
        }, timeoutMs);
        const waiter = { match, resolve, timer };
        waiters.push(waiter);
      });
    },
    async send(message) {
      await ready;
      ws.send(JSON.stringify(message));
    },
    async hello(name, member) {
      await this.send({ t: 'hello', protocol: 1, name, version: '0.1.0', ...(member ? { member } : {}) });
      return this.waitFor((m) => m.t === 'hello');
    },
  };
}

function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 2000;');
  return db;
}

function readWorldRecord(worldFile) {
  const file = defaultDbPath(worldFile);
  if (!existsSync(file)) return null;
  let db;
  try {
    db = openDb(file);
    const row = db.prepare('SELECT record FROM world WHERE id = 1').get();
    return row ? JSON.parse(String(row.record)) : null;
  } finally {
    db?.close();
  }
}

function readMembers(worldFile) {
  const file = defaultDbPath(worldFile);
  if (!existsSync(file)) return [];
  let db;
  try {
    db = openDb(file);
    return db.prepare('SELECT * FROM members ORDER BY name ASC').all().map((row) => ({ ...row }));
  } finally {
    db?.close();
  }
}

function snapshotCount(worldFile) {
  const file = defaultDbPath(worldFile);
  if (!existsSync(file)) return 0;
  let db;
  try {
    db = openDb(file);
    return Number(db.prepare('SELECT COUNT(*) AS n FROM world_snapshots').get().n) || 0;
  } finally {
    db?.close();
  }
}

async function waitForWorld(worldFile, check, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    try {
      const record = readWorldRecord(worldFile);
      last = record;
      if (record && check(record)) return record;
    } catch {
      /* the server may be mid-write */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`world record did not match in time: ${JSON.stringify(last)}`);
}

const WORLD = {
  templateKey: 'creative',
  templateName: 'Creative Sandbox',
  seed: 424242,
  baseY: 48,
  skyTime: 12,
  rules: { blockBreaking: true, blockPlacing: true },
  spawn: [4, 50, 4],
  edits: [],
};

const ALICE_TOKEN = 'alice-member-token-0001';
const BOB_TOKEN = 'bob-member-token-0002';

test('open mode creates, persists and reloads one SQLite-backed shared world', { timeout: 45000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'voxelforge-open-'));
  const worldFile = path.join(dir, 'open.json');
  const dbFile = defaultDbPath(worldFile);
  const port = 19000 + Math.floor(Math.random() * 500);
  let server = startServer(port, worldFile);
  const clients = [];
  try {
    const before = await waitForHealth(port);
    assert.deepEqual(before.modes, ['open']);
    assert.equal(before.openWorld, null);
    assert.equal(before.queue, 0);
    assert.equal(existsSync(dbFile), true);

    const first = connect(port);
    clients.push(first);
    const hello = await first.hello('Probe');
    assert.equal(hello.openWorld, null);
    assert.equal(hello.member.id, null);
    assert.equal(hello.capacity >= 2, true);

    await first.send({ t: 'join_open', name: 'Probe', world: WORLD });
    const joined = await first.waitFor((m) => m.t === 'room_joined');
    assert.equal(joined.room.code, 'SHARED');
    assert.equal(joined.room.hostId, null);
    assert.equal(joined.you.host, false);
    assert.equal(joined.you.role, 'guest');
    assert.equal(joined.you.member, false);
    assert.equal(joined.world.seed, WORLD.seed);
    assert.deepEqual(joined.you.spawn, [4, 50.02, 4]);

    const servers = await getJson(port, '/servers.json');
    assert.equal(servers.protocol, 1);
    assert.equal(Array.isArray(servers.servers), true);
    const shared = servers.servers.find((entry) => entry.id === 'shared');
    assert.equal(shared.mode, 'open');
    assert.equal(shared.players, 1);
    assert.equal(shared.queue, 0);
    assert.equal(shared.password, false);
    assert.equal(shared.allowlist, false);
    assert.equal(shared.templateKey, 'creative');
    assert.equal(JSON.stringify(servers).includes('password='), false);

    await first.send({ t: 'block', x: 4, y: 50, z: 4, id: 5 });
    const echo = await first.waitFor((m) => m.t === 'block');
    assert.deepEqual([echo.x, echo.y, echo.z, echo.id], [4, 50, 4, 5]);

    first.ws.close();
    const saved = await waitForWorld(worldFile, (record) => record?.edits?.length === 1);
    assert.equal(saved.world.seed, WORLD.seed);
    assert.deepEqual(saved.edits, [[4, 50, 4, 5]]);
    assert.equal(saved.settings.maxPlayers, 16);
    assert.equal(snapshotCount(worldFile) >= 2, true);

    await stopServer(server.child);
    server = startServer(port, worldFile);
    const after = await waitForHealth(port);
    assert.equal(after.openWorld.templateKey, 'creative');
    assert.equal(after.openWorld.edits, 1);
    assert.equal(after.openWorld.capacity, 16);

    const second = connect(port);
    clients.push(second);
    const hello2 = await second.hello('Late');
    assert.equal(hello2.openWorld.edits, 1);

    await second.send({ t: 'join_open', name: 'Late' });
    const joined2 = await second.waitFor((m) => m.t === 'room_joined');
    assert.equal(joined2.world.seed, WORLD.seed);
    assert.deepEqual(joined2.world.edits, [[4, 50, 4, 5]]);
    second.ws.close();
  } finally {
    for (const client of clients) client.ws.close();
    await stopServer(server.child);
    await rm(dir, { recursive: true, force: true });
  }
});

test('legacy open.json is imported once, then SQLite is the live store', { timeout: 45000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'voxelforge-migrate-'));
  const worldFile = path.join(dir, 'open.json');
  const dbFile = defaultDbPath(worldFile);
  const port = 19550 + Math.floor(Math.random() * 400);
  const legacy = {
    version: 1,
    savedAt: 1234,
    createdAt: 1200,
    world: {
      templateKey: 'creative',
      templateName: 'Creative Sandbox',
      seed: 777,
      baseY: 48,
      skyTime: 9,
      rules: { blockBreaking: true, blockPlacing: true },
      spawn: [1, 49, 1],
    },
    settings: { pvp: false, friendlyFire: true, keepInventory: true, difficulty: 'normal', maxPlayers: 4 },
    edits: [[2, 49, 2, 3]],
  };
  const original = JSON.stringify(legacy, null, 2);
  await writeFile(worldFile, original, 'utf8');
  let server = startServer(port, worldFile);
  try {
    const info = await waitForHealth(port);
    assert.equal(info.openWorld.templateKey, 'creative');
    assert.equal(info.openWorld.edits, 1);
    assert.equal(existsSync(dbFile), true);

    const servers = await getJson(port, '/servers.json');
    assert.equal(servers.servers[0].capacity, 4);

    const imported = await waitForWorld(worldFile, (record) => record?.world?.seed === 777);
    assert.equal(imported.world.seed, 777);
    assert.deepEqual(imported.edits, [[2, 49, 2, 3]]);
    assert.equal(await readFile(worldFile, 'utf8'), original);
    assert.equal(snapshotCount(worldFile) >= 1, true);

    await stopServer(server.child);
    await rm(worldFile);
    server = startServer(port, worldFile);
    const after = await waitForHealth(port);
    assert.equal(after.openWorld.templateKey, 'creative');
    assert.equal(after.openWorld.edits, 1);
    assert.equal((await getJson(port, '/servers.json')).servers[0].capacity, 4);
  } finally {
    await stopServer(server.child);
    await rm(dir, { recursive: true, force: true });
  }
});

test('rooms-only servers reject open joins and advertise no shared world', { timeout: 20000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'voxelforge-rooms-'));
  const port = 19900 + Math.floor(Math.random() * 400);
  const server = spawn(process.execPath, [SERVER], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', MODES: 'rooms' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.resume();
  server.stderr.resume();
  try {
    await waitForHealth(port);
    const client = connect(port);
    await client.hello('Probe');
    const hello = await client.waitFor((m) => m.t === 'hello');
    assert.deepEqual(hello.modes, ['rooms']);
    assert.equal(hello.openWorld, null);
    await client.send({ t: 'join_open', name: 'Probe', world: WORLD });
    const error = await client.waitFor((m) => m.t === 'error');
    assert.equal(error.code, 'mode_disabled');
    const servers = await getJson(port, '/servers.json');
    assert.deepEqual(
      servers.servers.map((entry) => entry.id),
      ['rooms'],
    );
    client.ws.close();
  } finally {
    await stopServer(server);
    await rm(dir, { recursive: true, force: true });
  }
});

test('member identities survive restarts and grants are durable', { timeout: 60000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'voxelforge-members-'));
  const worldFile = path.join(dir, 'open.json');
  const port = 20200 + Math.floor(Math.random() * 600);
  let server = startServer(port, worldFile);
  const clients = [];
  const open = () => {
    const client = connect(port);
    clients.push(client);
    return client;
  };
  try {
    const boot = await waitForHealth(port);
    assert.equal(boot.openWorld, null);

    const alice = open();
    const aliceHello = await alice.hello('Alice', ALICE_TOKEN);
    assert.equal(typeof aliceHello.member.id, 'string');
    assert.equal(aliceHello.member.id.length, 24);
    assert.equal(aliceHello.member.allowlisted, false);
    assert.equal(aliceHello.member.op, false);

    await alice.send({ t: 'join_open', name: 'Alice', world: WORLD });
    const joined = await alice.waitFor((m) => m.t === 'room_joined');
    assert.equal(joined.you.role, 'member');
    assert.equal(joined.you.member, true);
    assert.equal(joined.you.memberId, aliceHello.member.id);

    const bob = open();
    const bobHello = await bob.hello('Bob', BOB_TOKEN);
    await bob.send({ t: 'join_open', name: 'Bob' });
    const bobJoined = await bob.waitFor((m) => m.t === 'room_joined');
    assert.equal(bobJoined.you.role, 'member');
    assert.equal(bobJoined.players.find((player) => player.name === 'Bob').member, true);

    await alice.send({ t: 'member_list' });
    const forbidden = await alice.waitFor((m) => m.t === 'error' && m.code === 'not_op');
    assert.equal(forbidden.code, 'not_op');

    server.child.stdin.write('op Alice\n');
    const granted = await alice.waitFor((m) => m.t === 'op' && m.op === true);
    assert.equal(granted.by, 'server console');

    await alice.send({ t: 'member_list' });
    const list = await alice.waitFor((m) => m.t === 'member_list' && m.members.length === 2);
    const aliceRow = list.members.find((member) => member.name === 'Alice');
    const bobRow = list.members.find((member) => member.name === 'Bob');
    assert.equal(aliceRow.op, true);
    assert.equal(aliceRow.allowlisted, true);
    assert.equal(bobRow.allowlisted, false);
    assert.equal(bobRow.op, false);

    await alice.send({ t: 'allowlist_add', id: bobHello.member.id });
    const allowedList = await alice.waitFor(
      (m) => m.t === 'member_list' && m.members.find((member) => member.name === 'Bob')?.allowlisted === true,
    );
    assert.equal(allowedList.members.find((member) => member.name === 'Alice').allowlisted, true);

    const charlie = open();
    await charlie.hello('Charlie');
    await charlie.send({ t: 'join_open', name: 'Charlie' });
    const denied = await charlie.waitFor((m) => m.t === 'error' && m.code === 'not_allowlisted');
    assert.equal(denied.code, 'not_allowlisted');
    const access = await health(port);
    assert.equal(access.openAccess.private, true);
    assert.equal((await getJson(port, '/servers.json')).servers[0].allowlist, true);

    await alice.send({ t: 'member_op', id: bobHello.member.id, op: true });
    await bob.waitFor((m) => m.t === 'op' && m.op === true);

    await stopServer(server.child);
    const rows = readMembers(worldFile);
    assert.equal(rows.length, 2);
    const aliceRowDb = rows.find((row) => row.name === 'Alice');
    const bobRowDb = rows.find((row) => row.name === 'Bob');
    assert.equal(aliceRowDb.allowlisted, 1);
    assert.equal(aliceRowDb.op, 1);
    assert.equal(bobRowDb.allowlisted, 1);
    assert.equal(bobRowDb.op, 1);
    assert.notEqual(aliceRowDb.member_id, ALICE_TOKEN);
    assert.notEqual(bobRowDb.member_id, BOB_TOKEN);

    server = startServer(port, worldFile);
    const after = await waitForHealth(port);
    assert.equal(after.openAccess.private, true);

    const aliceAgain = open();
    const aliceAgainHello = await aliceAgain.hello('Alice', ALICE_TOKEN);
    assert.equal(aliceAgainHello.member.op, true);
    await aliceAgain.send({ t: 'join_open', name: 'Alice' });
    const aliceAgainJoined = await aliceAgain.waitFor((m) => m.t === 'room_joined');
    assert.equal(aliceAgainJoined.you.role, 'op');
    assert.equal(aliceAgainJoined.you.op, true);

    const bobAgain = open();
    const bobAgainHello = await bobAgain.hello('Bob', BOB_TOKEN);
    assert.equal(bobAgainHello.member.op, true);
    await bobAgain.send({ t: 'join_open', name: 'Bob' });
    const bobAgainJoined = await bobAgain.waitFor((m) => m.t === 'room_joined');
    assert.equal(bobAgainJoined.you.op, true);

    const charlieAgain = open();
    await charlieAgain.hello('Charlie');
    await charlieAgain.send({ t: 'join_open', name: 'Charlie' });
    const deniedAgain = await charlieAgain.waitFor((m) => m.t === 'error' && m.code === 'not_allowlisted');
    assert.equal(deniedAgain.code, 'not_allowlisted');
  } finally {
    for (const client of clients) {
      try {
        client.ws.close();
      } catch {
        /* already gone */
      }
    }
    await stopServer(server.child);
    await rm(dir, { recursive: true, force: true });
  }
});

test('shared world reports capacity and runs a FIFO queue with expiry', { timeout: 45000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'voxelforge-queue-'));
  const worldFile = path.join(dir, 'open.json');
  const port = 20900 + Math.floor(Math.random() * 500);
  const server = startServer(port, worldFile, {
    OPEN_CAPACITY: '2',
    QUEUE_TTL_MS: '5000',
    QUEUE_SWEEP_MS: '250',
    SERVER_NAME: 'Queue Forge',
  });
  const clients = [];
  const open = () => {
    const client = connect(port);
    clients.push(client);
    return client;
  };
  try {
    const info = await waitForHealth(port);
    assert.equal(info.queue, 0);

    const first = open();
    const firstHello = await first.hello('First');
    assert.equal(firstHello.capacity, 2);
    await first.send({ t: 'join_open', name: 'First', world: WORLD });
    await first.waitFor((m) => m.t === 'room_joined');

    const second = open();
    await second.hello('Second');
    await second.send({ t: 'join_open', name: 'Second' });
    const secondJoined = await second.waitFor((m) => m.t === 'room_joined');
    assert.equal(secondJoined.players.length, 2);

    const third = open();
    await third.hello('Third');
    await third.send({ t: 'join_open', name: 'Third' });
    const queued = await third.waitFor((m) => m.t === 'queued');
    assert.deepEqual([queued.position, queued.size, queued.capacity], [1, 1, 2]);

    const fourth = open();
    await fourth.hello('Fourth');
    await fourth.send({ t: 'join_open', name: 'Fourth' });
    const queued4 = await fourth.waitFor((m) => m.t === 'queued');
    assert.deepEqual([queued4.position, queued4.size, queued4.capacity], [2, 2, 2]);

    const full = await getJson(port, '/servers.json');
    assert.equal(full.name, 'Queue Forge');
    assert.equal(full.servers[0].players, 2);
    assert.equal(full.servers[0].capacity, 2);
    assert.equal(full.servers[0].queue, 2);
    const fullHealth = await health(port);
    assert.equal(fullHealth.openWorld.queue, 2);
    assert.equal(fullHealth.openWorld.capacity, 2);

    await second.send({ t: 'leave' });
    const admitted = await third.waitFor((m) => m.t === 'room_joined');
    assert.equal(admitted.you.name, 'Third');
    const moved = await fourth.waitFor((m) => m.t === 'queue_update' && m.position === 1);
    assert.deepEqual([moved.size, moved.capacity], [1, 2]);

    await fourth.send({ t: 'queue_leave' });
    const note = await fourth.waitFor((m) => m.t === 'chat' && /left the shared-world queue/.test(m.text));
    assert.equal(note.system, true);

    const stale = open();
    await stale.hello('Stale');
    await stale.send({ t: 'join_open', name: 'Stale' });
    const staleQueued = await stale.waitFor((m) => m.t === 'queued');
    assert.equal(staleQueued.position, 1);
    const expired = await stale.waitFor((m) => m.t === 'error' && m.code === 'queue_expired', 8000);
    assert.equal(expired.code, 'queue_expired');
    const drained = await getJson(port, '/servers.json');
    assert.equal(drained.servers[0].queue, 0);
  } finally {
    for (const client of clients) {
      try {
        client.ws.close();
      } catch {
        /* already gone */
      }
    }
    await stopServer(server.child);
    await rm(dir, { recursive: true, force: true });
  }
});

test('shared world enforces password and allowlist, and operators can moderate', { timeout: 50000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'voxelforge-gated-'));
  const worldFile = path.join(dir, 'open.json');
  const port = 21600 + Math.floor(Math.random() * 600);
  const server = startServer(port, worldFile, {
    OPEN_PASSWORD: 'letmein',
    OPEN_ALLOWLIST: 'Keeper, Builder',
    ADMIN_TOKEN: 'secret-token',
  });
  const clients = [];
  const open = () => {
    const client = connect(port);
    clients.push(client);
    return client;
  };
  try {
    const info = await waitForHealth(port);
    assert.equal(info.openAccess.locked, true);
    assert.equal(info.openAccess.private, true);
    assert.equal(info.admin, true);

    const stranger = open();
    await stranger.hello('Builder');
    await stranger.send({ t: 'join_open', name: 'Builder', password: 'nope', world: WORLD });
    const bad = await stranger.waitFor((m) => m.t === 'error' && m.code === 'bad_password');
    assert.equal(bad.code, 'bad_password');

    await stranger.send({ t: 'join_open', name: 'Gatecrasher', password: 'letmein', world: WORLD });
    const denied = await stranger.waitFor((m) => m.t === 'error' && m.code === 'not_allowlisted');
    assert.equal(denied.code, 'not_allowlisted');

    await stranger.send({ t: 'check_open', name: 'Keeper', password: 'letmein' });
    const gate = await stranger.waitFor((m) => m.t === 'open_ok');
    assert.equal(gate.locked, true);
    assert.equal(gate.private, true);
    const beforeGenesis = await health(port);
    assert.equal(beforeGenesis.openWorld, null);

    const keeper = open();
    await keeper.hello('Keeper');
    await keeper.send({ t: 'join_open', name: 'Keeper', password: 'letmein', world: WORLD });
    const joined = await keeper.waitFor((m) => m.t === 'room_joined');
    assert.equal(joined.you.op, false);
    assert.equal(joined.you.role, 'guest');

    await keeper.send({ t: 'chat', text: '/time 5' });
    const refusal = await keeper.waitFor((m) => m.t === 'chat' && m.text.includes('Only operators'));
    assert.match(refusal.text, /Only operators/);

    server.child.stdin.write('op Keeper\n');
    const granted = await keeper.waitFor((m) => m.t === 'op' && m.op === true);
    assert.equal(granted.by, 'server console');

    await keeper.send({ t: 'chat', text: '/time 5.5' });
    const time = await keeper.waitFor((m) => m.t === 'time');
    assert.equal(time.value, 5.5);

    await keeper.send({ t: 'chat', text: '/say hello ops' });
    await keeper.waitFor((m) => m.t === 'chat' && m.text.includes('hello ops'));

    const builder = open();
    await builder.hello('Builder');
    await builder.send({ t: 'join_open', name: 'Builder', password: 'letmein' });
    const joinedLate = await builder.waitFor((m) => m.t === 'room_joined');
    assert.equal(joinedLate.world.skyTime, 5.5);
    assert.equal(joinedLate.you.op, false);

    await keeper.send({ t: 'chat', text: '/kick Builder' });
    const closed = await builder.waitFor((m) => m.t === 'room_closed');
    assert.match(closed.reason, /removed/);

    await keeper.send({ t: 'chat', text: '/save' });
    await keeper.waitFor((m) => m.t === 'chat' && m.text.includes('Saved the shared world'));
    const saved = await waitForWorld(worldFile, (record) => record?.world?.skyTime === 5.5);
    assert.equal(saved.world.skyTime, 5.5);

    const tokenClient = open();
    await tokenClient.hello('Keeper');
    await tokenClient.send({ t: 'op', token: 'wrong' });
    const rejected = await tokenClient.waitFor((m) => m.t === 'error');
    assert.equal(rejected.code, 'bad_token');
    await tokenClient.send({ t: 'op', token: 'secret-token' });
    await tokenClient.waitFor((m) => m.t === 'op' && m.op === true);
    await tokenClient.send({ t: 'join_open', name: 'Keeper', password: 'letmein' });
    const tokenWelcome = await tokenClient.waitFor((m) => m.t === 'room_joined');
    assert.equal(tokenWelcome.you.op, true);

    // An operator token also bypasses the member allowlist (but not the password).
    const tokenGuest = open();
    await tokenGuest.hello('TokenGuest');
    await tokenGuest.send({ t: 'op', token: 'secret-token' });
    await tokenGuest.waitFor((m) => m.t === 'op' && m.op === true);
    await tokenGuest.send({ t: 'join_open', name: 'TokenGuest', password: 'letmein' });
    const tokenGuestJoined = await tokenGuest.waitFor((m) => m.t === 'room_joined');
    assert.equal(tokenGuestJoined.you.op, true);
    assert.equal(tokenGuestJoined.you.member, false);
    assert.equal(tokenGuestJoined.you.role, 'op');

    // Rejoin the kicked player, then grant operator rights over chat from a fresh
    // session (the original Keeper has spent its 5-messages-per-10-s budget).
    const builderAgain = open();
    await builderAgain.hello('Builder');
    await builderAgain.send({ t: 'join_open', name: 'Builder', password: 'letmein' });
    const rejoined = await builderAgain.waitFor((m) => m.t === 'room_joined');
    assert.equal(rejoined.you.op, false);

    await tokenClient.send({ t: 'chat', text: '/op Builder' });
    const builderOp = await builderAgain.waitFor((m) => m.t === 'op' && m.op === true);
    assert.equal(builderOp.by, 'Keeper');
    await builderAgain.waitFor((m) => m.t === 'snapshot' && m.players.some((p) => p.name === 'Builder' && p.op === true));

    const after = await health(port);
    assert.equal(after.openWorld.locked, true);
    assert.equal(after.openWorld.private, true);
    assert.equal(after.openWorld.players, 4);
    const servers = await getJson(port, '/servers.json');
    assert.equal(servers.servers[0].password, true);
    assert.equal(servers.servers[0].allowlist, true);
  } catch (error) {
    console.error('gated test failed:', error);
    throw error;
  } finally {
    for (const client of clients) {
      try {
        client.ws.close();
      } catch {
        /* already gone */
      }
    }
    await stopServer(server.child);
    await rm(dir, { recursive: true, force: true });
  }
});
