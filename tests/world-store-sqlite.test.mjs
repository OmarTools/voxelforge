import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { defaultDbPath, WorldStore } from '../server/world-store-sqlite.mjs';

async function tempDir(prefix) {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

test('defaultDbPath turns open.json into open.sqlite and leaves other files alone', () => {
  const json = defaultDbPath(path.join('data', 'worlds', 'open.json'));
  assert.equal(path.extname(json), '.sqlite');
  assert.equal(path.basename(json), 'open.sqlite');
  const sqlite = defaultDbPath(path.join('data', 'worlds', 'custom.sqlite'));
  assert.equal(path.basename(sqlite), 'custom.sqlite');
});

test('SQLite store keeps the live record, snapshots and a 48 hour-style prune', { timeout: 20000 }, async () => {
  const dir = await tempDir('voxelforge-store-');
  const file = path.join(dir, 'open.sqlite');
  const store = new WorldStore(file, { retentionMs: 10_000, maxSnapshots: 50 }).open();
  try {
    assert.equal(store.loadRecord(), null);
    assert.equal(store.getMeta('missing'), null);

    assert.deepEqual(store.saveRecord({ world: { seed: 1 }, edits: [] }, 1000), { revision: 1, savedAt: 1000 });
    assert.equal(store.loadRecord().world.seed, 1);
    assert.equal(store.snapshotCount(), 1);

    store.saveRecord({ world: { seed: 2 }, edits: [[1, 2, 3, 4]] }, 5000);
    assert.equal(store.loadRecord().world.seed, 2);
    assert.equal(store.snapshotCount(), 2);

    const removed = store.prune(12_000);
    assert.equal(removed, 1);
    assert.equal(store.snapshotCount(), 1);
    const snapshots = store.listSnapshots();
    assert.equal(snapshots[0].record.world.seed, 2);
    assert.equal(snapshots[0].savedAt, 5000);

    store.setMeta('schema', 'v1');
    assert.equal(store.getMeta('schema'), 'v1');
    assert.equal(store.saveRecord({ world: { seed: 3 } }, 13_000).revision, 3);
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('snapshot count cap keeps the newest records', { timeout: 20000 }, async () => {
  const dir = await tempDir('voxelforge-cap-');
  const store = new WorldStore(path.join(dir, 'open.sqlite'), { retentionMs: 0, maxSnapshots: 2 }).open();
  try {
    for (let i = 0; i < 4; i += 1) store.saveRecord({ world: { seed: i } }, 1000 + i);
    assert.equal(store.snapshotCount(), 2);
    const seeds = store.listSnapshots().map((snapshot) => snapshot.record.world.seed);
    assert.deepEqual(seeds, [3, 2]);
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('legacy JSON is imported once and left untouched', { timeout: 20000 }, async () => {
  const dir = await tempDir('voxelforge-import-');
  const legacyFile = path.join(dir, 'open.json');
  const dbFile = defaultDbPath(legacyFile);
  const legacy = {
    version: 1,
    savedAt: 900,
    world: { seed: 99, templateKey: 'creative' },
    edits: [[0, 1, 2, 3]],
  };
  const raw = JSON.stringify(legacy, null, 2);
  await writeFile(legacyFile, raw, 'utf8');

  const store = new WorldStore(dbFile, { legacyFile }).open();
  try {
    const record = store.loadRecord();
    assert.deepEqual(record, legacy);
    assert.equal(store.migratedFrom, legacyFile);
    assert.equal(store.getMeta('migrated_from'), legacyFile);
    assert.equal(store.snapshotCount(), 1);
    assert.equal(store.loadRecord().world.seed, 99);
    assert.equal(await readFile(legacyFile, 'utf8'), raw);
    assert.equal(existsSync(dbFile), true);
  } finally {
    store.close();
  }

  const reopened = new WorldStore(dbFile, { legacyFile }).open();
  try {
    assert.equal(reopened.migratedFrom, '');
    assert.equal(reopened.loadRecord().world.seed, 99);
  } finally {
    reopened.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('members are durable, allowlisted and implicitly allowed when opped', { timeout: 20000 }, async () => {
  const dir = await tempDir('voxelforge-members-store-');
  const file = path.join(dir, 'open.sqlite');
  const store = new WorldStore(file).open();
  try {
    const alice = store.upsertMember({ id: 'member-alice', name: 'Alice' }, 100);
    assert.equal(alice.allowlisted, false);
    assert.equal(alice.op, false);
    assert.equal(alice.createdAt, 100);
    assert.equal(alice.lastSeen, 100);

    const bob = store.upsertMember({ id: 'member-bob', name: 'Bob' }, 200);
    assert.equal(bob.name, 'Bob');
    assert.equal(store.countAllowlisted(), 0);
    assert.deepEqual(
      store.listMembers().map((member) => member.name),
      ['Bob', 'Alice'],
    );

    assert.equal(store.setAllowlisted('member-bob', true), 1);
    assert.equal(store.countAllowlisted(), 1);
    assert.equal(store.getMember('member-bob').allowlisted, true);

    assert.equal(store.setMemberOp('member-alice', true), 1);
    let row = store.getMember('member-alice');
    assert.equal(row.op, true);
    assert.equal(row.allowlisted, true);
    assert.equal(store.countAllowlisted(), 2);

    // Deopping leaves the explicit allowlist entry in place.
    assert.equal(store.setMemberOp('member-alice', false), 1);
    row = store.getMember('member-alice');
    assert.equal(row.op, false);
    assert.equal(row.allowlisted, true);

    // Re-seeing a member refreshes the name but keeps its grants.
    const seen = store.upsertMember({ id: 'member-alice', name: 'Alice Prime' }, 300);
    assert.equal(seen.name, 'Alice Prime');
    assert.equal(seen.allowlisted, true);
    assert.equal(seen.op, false);
    assert.equal(seen.lastSeen, 300);
    assert.equal(store.getMember('missing'), null);
    assert.equal(store.setAllowlisted('', true), 0);
    assert.equal(store.upsertMember({ id: '', name: 'Nobody' }), null);
  } finally {
    store.close();
  }

  const reopened = new WorldStore(file).open();
  try {
    assert.equal(reopened.listMembers().length, 2);
    assert.equal(reopened.getMember('member-bob').allowlisted, true);
    assert.equal(reopened.getMember('member-alice').name, 'Alice Prime');
  } finally {
    reopened.close();
    await rm(dir, { recursive: true, force: true });
  }
});
