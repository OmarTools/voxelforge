/**
 * SQLite store for the persistent shared world and its member identities.
 *
 * The live world record and every save snapshot live in one WAL database. A
 * snapshot is written on every save, so a crash can never leave only the
 * in-place record; snapshots older than `retentionMs` (48 h by default) are
 * pruned, with a count cap as a second safety net.
 *
 * `legacyFile` points at the old atomic `open.json`. When the database has no
 * world yet the JSON record is imported on first boot. The JSON file is left
 * untouched, so downgrading to an older server still works.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const WORLD_RETENTION_MS = 48 * 60 * 60 * 1000;
export const DEFAULT_MAX_SNAPSHOTS = 512;

/** `open.json` becomes `open.sqlite`; anything else is used verbatim. */
export function defaultDbPath(file) {
  const resolved = path.resolve(String(file || 'data/worlds/open.sqlite'));
  return path.extname(resolved).toLowerCase() === '.json'
    ? `${resolved.slice(0, -path.extname(resolved).length)}.sqlite`
    : resolved;
}

function toMember(row) {
  if (!row) return null;
  return {
    id: String(row.member_id),
    name: String(row.name || ''),
    allowlisted: Number(row.allowlisted) === 1,
    op: Number(row.op) === 1,
    createdAt: Number(row.created_at) || 0,
    lastSeen: Number(row.last_seen) || 0,
  };
}

export class WorldStore {
  constructor(file, options = {}) {
    this.file = defaultDbPath(file);
    this.legacyFile = options.legacyFile ? path.resolve(String(options.legacyFile)) : null;
    this.retentionMs = Math.max(0, Number(options.retentionMs ?? WORLD_RETENTION_MS) || 0);
    this.maxSnapshots = Math.max(0, Math.trunc(Number(options.maxSnapshots ?? DEFAULT_MAX_SNAPSHOTS) || 0));
    this.db = null;
    this.migratedFrom = '';
  }

  open() {
    if (this.db) return this;
    mkdirSync(path.dirname(this.file), { recursive: true });
    const db = new DatabaseSync(this.file);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
    db.exec('PRAGMA busy_timeout = 3000;');
    db.exec(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS world (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        record TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 0,
        saved_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS world_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        saved_at INTEGER NOT NULL,
        record TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_world_snapshots_saved_at ON world_snapshots(saved_at);
      CREATE TABLE IF NOT EXISTS members (
        member_id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        allowlisted INTEGER NOT NULL DEFAULT 0,
        op INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_members_allowlisted ON members(allowlisted);
    `);
    this.db = db;
    return this;
  }

  close() {
    if (!this.db) return;
    try {
      this.db.close();
    } finally {
      this.db = null;
    }
  }

  requireDb() {
    if (!this.db) this.open();
    return this.db;
  }

  transaction(fn) {
    const db = this.requireDb();
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn(db);
      db.exec('COMMIT;');
      return result;
    } catch (error) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        /* the transaction is already gone */
      }
      throw error;
    }
  }

  getMeta(key) {
    const row = this.requireDb().prepare('SELECT value FROM meta WHERE key = ?').get(String(key));
    return row ? String(row.value) : null;
  }

  setMeta(key, value) {
    this.requireDb()
      .prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(String(key), String(value));
  }

  /** Read the current record, importing the legacy JSON file when needed. */
  loadRecord() {
    const db = this.requireDb();
    const row = db.prepare('SELECT record FROM world WHERE id = 1').get();
    if (row) return JSON.parse(String(row.record));
    const legacy = this.readLegacy();
    if (!legacy) {
      this.prune();
      return null;
    }
    this.saveRecord(legacy, Number(legacy.savedAt) || Date.now());
    this.migratedFrom = this.legacyFile || '';
    this.setMeta('migrated_from', this.migratedFrom);
    this.setMeta('migrated_at', String(Date.now()));
    return legacy;
  }

  readLegacy() {
    if (!this.legacyFile || this.legacyFile === this.file) return null;
    let raw;
    try {
      raw = readFileSync(this.legacyFile, 'utf8');
    } catch (error) {
      if (error && error.code === 'ENOENT') return null;
      throw error;
    }
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('legacy world record is not an object');
    }
    return data;
  }

  /** Write the live record and a snapshot, then prune old snapshots. */
  saveRecord(record, savedAt = Date.now()) {
    const at = Number.isFinite(savedAt) ? Math.trunc(savedAt) : Date.now();
    const json = JSON.stringify(record);
    return this.transaction((db) => {
      const current = db.prepare('SELECT revision FROM world WHERE id = 1').get();
      const revision = current ? Number(current.revision) + 1 : 1;
      db.prepare(
        `INSERT INTO world (id, record, revision, saved_at) VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET record = excluded.record, revision = excluded.revision, saved_at = excluded.saved_at`,
      ).run(json, revision, at);
      db.prepare('INSERT INTO world_snapshots (saved_at, record) VALUES (?, ?)').run(at, json);
      this.prune(at);
      return { revision, savedAt: at };
    });
  }

  /** Drop snapshots older than the retention window and above the count cap. */
  prune(now = Date.now()) {
    const db = this.requireDb();
    let removed = 0;
    const cutoff = now - this.retentionMs;
    if (this.retentionMs > 0) {
      removed += Number(db.prepare('DELETE FROM world_snapshots WHERE saved_at < ?').run(cutoff).changes || 0);
    }
    if (this.maxSnapshots > 0) {
      removed += Number(
        db
          .prepare(
            `DELETE FROM world_snapshots
             WHERE id NOT IN (
               SELECT id FROM world_snapshots ORDER BY saved_at DESC, id DESC LIMIT ?
             )`,
          )
          .run(this.maxSnapshots).changes || 0,
      );
    }
    return removed;
  }

  snapshotCount() {
    return Number(this.requireDb().prepare('SELECT COUNT(*) AS n FROM world_snapshots').get().n) || 0;
  }

  listSnapshots(limit = 50) {
    const rows = this.requireDb()
      .prepare('SELECT id, saved_at, record FROM world_snapshots ORDER BY saved_at DESC, id DESC LIMIT ?')
      .all(Math.max(1, Math.trunc(limit) || 50));
    return rows.map((row) => ({
      id: Number(row.id),
      savedAt: Number(row.saved_at),
      record: JSON.parse(String(row.record)),
    }));
  }

  // --------------------------------------------------------------- members

  upsertMember({ id, name }, at = Date.now()) {
    const memberId = String(id || '').trim();
    if (!memberId) return null;
    const now = Number.isFinite(at) ? Math.trunc(at) : Date.now();
    const display = String(name || '').slice(0, 80);
    this.requireDb()
      .prepare(
        `INSERT INTO members (member_id, name, allowlisted, op, created_at, last_seen)
         VALUES (?, ?, 0, 0, ?, ?)
         ON CONFLICT(member_id) DO UPDATE SET name = excluded.name, last_seen = excluded.last_seen`,
      )
      .run(memberId, display, now, now);
    return this.getMember(memberId);
  }

  getMember(id) {
    const row = this.requireDb().prepare('SELECT * FROM members WHERE member_id = ?').get(String(id || ''));
    return toMember(row);
  }

  listMembers(limit = 500) {
    const rows = this.requireDb()
      .prepare('SELECT * FROM members ORDER BY allowlisted DESC, op DESC, last_seen DESC, name ASC LIMIT ?')
      .all(Math.max(1, Math.trunc(limit) || 500));
    return rows.map(toMember);
  }

  countAllowlisted() {
    return Number(this.requireDb().prepare('SELECT COUNT(*) AS n FROM members WHERE allowlisted = 1').get().n) || 0;
  }

  setAllowlisted(id, on) {
    const memberId = String(id || '').trim();
    if (!memberId) return 0;
    return Number(
      this.requireDb().prepare('UPDATE members SET allowlisted = ? WHERE member_id = ?').run(on ? 1 : 0, memberId).changes || 0,
    );
  }

  setMemberOp(id, on) {
    const memberId = String(id || '').trim();
    if (!memberId) return 0;
    // Operators are implicitly allowed in; revoking op leaves the allowlist row alone.
    const sql = on
      ? 'UPDATE members SET op = 1, allowlisted = 1 WHERE member_id = ?'
      : 'UPDATE members SET op = 0 WHERE member_id = ?';
    return Number(this.requireDb().prepare(sql).run(memberId).changes || 0);
  }
}
