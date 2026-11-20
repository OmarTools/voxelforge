import type { GameMode } from '../../content/Templates';
import { uuid } from '../core/Utils';
import type { GameSaveData } from './Game';
import { normalizeSaveData } from './SaveData';

const DB_NAME = 'voxelforge';
const DB_VERSION = 1;
const META_STORE = 'projectMeta';
const PAYLOAD_STORE = 'projectPayloads';
const LEGACY_PREFIX = 'voxelforge.project.';
const MIGRATION_KEY = 'voxelforge.projects.migrated';

/** Lightweight row shown in the saved-world library. */
export interface ProjectSummary {
  id: string;
  name: string;
  templateKey: GameMode;
  templateName: string;
  createdAt: number;
  updatedAt: number;
  dayCount: number;
  playTime: number;
  level: number;
  editCount: number;
}

export interface SaveProjectOptions {
  /** Force a specific id (used by migration). Defaults to `data.projectId` or a new id. */
  id?: string;
  createdAt?: number;
}

interface ProjectMetaRecord extends ProjectSummary {
  schema: number;
}

interface ProjectPayloadRecord {
  id: string;
  data: GameSaveData;
}

function now(): number {
  return Date.now();
}

function projectName(data: GameSaveData): string {
  const name = (data.projectName || data.templateName || 'Untitled Project').trim();
  return name ? name.slice(0, 120) : 'Untitled Project';
}

function toSummary(record: ProjectMetaRecord): ProjectSummary {
  return {
    id: record.id,
    name: record.name,
    templateKey: record.templateKey,
    templateName: record.templateName,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    dayCount: record.dayCount,
    playTime: record.playTime,
    level: record.level,
    editCount: record.editCount,
  };
}

/**
 * IndexedDB-backed library for named worlds. Metadata and payloads live in
 * separate stores so the main menu can list projects without parsing every
 * save. The synchronous `voxelforge.save.latest` localStorage mirror remains
 * the boot fallback when IndexedDB is unavailable or empty.
 */
export class ProjectStore {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private migrationPromise: Promise<number> | null = null;

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(META_STORE)) {
          const meta = db.createObjectStore(META_STORE, { keyPath: 'id' });
          meta.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains(PAYLOAD_STORE)) {
          db.createObjectStore(PAYLOAD_STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        // Never hold an old connection open across a schema upgrade.
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
    return this.dbPromise;
  }

  /** Newest first. Returns an empty list when IndexedDB is unavailable. */
  async listProjects(): Promise<ProjectSummary[]> {
    const db = await this.openDb();
    if (!db) return [];
    return new Promise((resolve) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(META_STORE, 'readonly');
      } catch {
        resolve([]);
        return;
      }
      const request = tx.objectStore(META_STORE).getAll();
      request.onsuccess = () => {
        const rows = Array.isArray(request.result) ? request.result as ProjectMetaRecord[] : [];
        resolve(rows.map(toSummary).sort((a, b) => b.updatedAt - a.updatedAt));
      };
      request.onerror = () => resolve([]);
      tx.onabort = () => resolve([]);
    });
  }

  async loadProject(id: string): Promise<GameSaveData | null> {
    if (!id) return null;
    const db = await this.openDb();
    if (!db) return null;
    const payload = await new Promise<ProjectPayloadRecord | null>((resolve) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(PAYLOAD_STORE, 'readonly');
      } catch {
        resolve(null);
        return;
      }
      const request = tx.objectStore(PAYLOAD_STORE).get(id);
      request.onsuccess = () => resolve((request.result as ProjectPayloadRecord | undefined) ?? null);
      request.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });
    if (!payload) return null;
    return normalizeSaveData(payload.data);
  }

  /**
   * Insert or update a project and its payload in one transaction.
   * Returns the new summary, or `null` when storage is unavailable/full.
   */
  async saveProject(data: GameSaveData, options: SaveProjectOptions = {}): Promise<ProjectSummary | null> {
    const db = await this.openDb();
    if (!db) return null;
    const id = (options.id || data.projectId || uuid()).slice(0, 120);
    if (!id) return null;
    const saved = now();
    return new Promise((resolve) => {
      let summary: ProjectSummary | null = null;
      let tx: IDBTransaction;
      try {
        tx = db.transaction([META_STORE, PAYLOAD_STORE], 'readwrite');
      } catch {
        resolve(null);
        return;
      }
      const metaStore = tx.objectStore(META_STORE);
      const payloadStore = tx.objectStore(PAYLOAD_STORE);
      const read = metaStore.get(id);
      read.onsuccess = () => {
        const existing = read.result as ProjectMetaRecord | undefined;
        const createdAt = existing?.createdAt ?? options.createdAt ?? data.createdAt ?? saved;
        const updatedAt = Math.max(saved, existing?.updatedAt ?? 0);
        const record: ProjectMetaRecord = {
          id,
          name: projectName(data),
          templateKey: data.templateKey,
          templateName: data.templateName,
          createdAt,
          updatedAt,
          dayCount: data.dayCount,
          playTime: data.stats?.playTime ?? 0,
          level: data.player?.level ?? 0,
          editCount: data.edits?.length ?? 0,
          schema: 1,
        };
        try {
          metaStore.put(record);
          payloadStore.put({ id, data: { ...data, projectId: id, createdAt, updatedAt } });
          summary = toSummary(record);
        } catch {
          try { tx.abort(); } catch { /* already aborted */ }
          resolve(null);
        }
      };
      read.onerror = () => resolve(null);
      tx.oncomplete = () => resolve(summary);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });
  }

  async deleteProject(id: string): Promise<boolean> {
    if (!id) return false;
    const db = await this.openDb();
    if (!db) return false;
    return new Promise((resolve) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction([META_STORE, PAYLOAD_STORE], 'readwrite');
      } catch {
        resolve(false);
        return;
      }
      tx.objectStore(META_STORE).delete(id);
      tx.objectStore(PAYLOAD_STORE).delete(id);
      tx.oncomplete = () => {
        this.clearLatestMirror(id);
        resolve(true);
      };
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  }

  /**
   * Deleting the world that backs the Continue card must not let the
   * localStorage mirror resurrect it on the next boot.
   */
  private clearLatestMirror(id: string): void {
    try {
      const raw = localStorage.getItem('voxelforge.save.latest');
      if (!raw) return;
      const data = JSON.parse(raw) as { projectId?: string };
      if (data && data.projectId === id) localStorage.removeItem('voxelforge.save.latest');
    } catch {
      /* malformed mirror: leave it for readLatestSave() to reject */
    }
  }

  async latestProject(): Promise<GameSaveData | null> {
    const projects = await this.listProjects();
    if (projects.length === 0) return null;
    return this.loadProject(projects[0].id);
  }

  /**
   * Move legacy `voxelforge.project.<name>` keys into IndexedDB once.
   * A key is deleted only after its project was written successfully.
   */
  migrateLegacyProjects(): Promise<number> {
    if (!this.migrationPromise) this.migrationPromise = this.runLegacyMigration();
    return this.migrationPromise;
  }

  private async runLegacyMigration(): Promise<number> {
    if (typeof localStorage === 'undefined') return 0;
    try {
      if (localStorage.getItem(MIGRATION_KEY) === '1') return 0;
    } catch {
      return 0;
    }

    const keys: string[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith(LEGACY_PREFIX)) keys.push(key);
      }
    } catch {
      return 0;
    }

    let migrated = 0;
    for (const key of keys) {
      let parsed: unknown;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      const data = normalizeSaveData(parsed);
      if (!data) continue;
      const legacyName = key.slice(LEGACY_PREFIX.length).trim();
      if (legacyName && (!data.projectName || data.projectName === data.templateName)) data.projectName = legacyName;
      // Legacy keys predate the library id. Always mint a fresh one so an
      // imported legacy save can never overwrite an existing library row.
      delete data.projectId;
      const summary = await this.saveProject(data, { createdAt: data.createdAt });
      if (!summary) break;
      try { localStorage.removeItem(key); } catch { /* keep the data instead of failing */ }
      migrated++;
    }

    // Set the marker even when every key was unreadable, so we do not retry
    // forever. A storage failure above leaves it unset for the next reload.
    if (keys.length === 0 || migrated > 0) {
      try { localStorage.setItem(MIGRATION_KEY, '1'); } catch { /* storage unavailable */ }
    }
    return migrated;
  }
}

export const projectStore = new ProjectStore();
