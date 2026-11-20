import { WORLD_HEIGHT } from '../world/Chunk';
import { BLOCKS } from '../world/Blocks';
import { ITEM_BY_KEY } from '../../content/Recipes';
import { getTemplate, TEMPLATE_BY_KEY, type GameMode, type WorldRules } from '../../content/Templates';
import { isCameraMode, type CameraMode } from './CameraModes';
import { normalizeScriptProject } from '../scripting/ScriptTypes';
import type { ItemStack } from './Inventory';
import type { EditRecord } from '../world/VoxelWorld';
import type {
  EntitySaveData,
  GameSaveData,
  GameStats,
  StudioAssetSave,
  StudioPropSave,
} from './Game';

/**
 * Save files are accepted from three untrusted-ish places: the latest-save
 * mirror, IndexedDB and imported `.voxelforge.json` files. Every one of them
 * passes through this normalizer before `Game.start()` sees it, so a truncated
 * or hand-edited file shows a friendly error instead of throwing halfway
 * through world generation.
 */
export const SAVE_VERSION = 4;

const MAX_EDITS = 200_000;
const MAX_ENTITIES = 2_000;
const MAX_OBJECTIVES = 500;
const MAX_COUNTER_KEYS = 2_000;
const MAX_QUESTS = 500;
const MAX_STUDIO_PROPS = 2_000;
const MAX_STUDIO_ASSETS = 1_000;
const MAX_SCRIPT_RULES = 500;
const MAX_SCRIPT_STEPS = 100;
const MAX_SCRIPT_VARIABLES = 500;
const MAX_SCRIPT_SOURCE = 200_000;
const MAX_COORD = 10_000_000;
const MAX_INVENTORY_STACK = 9_999;

const RULE_KEYS: Array<keyof WorldRules> = [
  'keepInventory',
  'mobSpawning',
  'hunger',
  'allowFlight',
  'invulnerable',
  'naturalRegen',
  'dayCycle',
  'fallDamage',
  'blockBreaking',
  'blockPlacing',
  'dropItems',
  'pvp',
];

const COUNTER_KEYS = [
  'kills',
  'crafts',
  'places',
  'talks',
  'serves',
  'sells',
  'restocks',
  'earns',
  'opens',
  'cooks',
  'defends',
  'harvests',
  'tends',
] as const;

type CounterKey = (typeof COUNTER_KEYS)[number];
type CounterRecord = Record<CounterKey, Record<string, number>>;

const BEHAVIORS = new Set([
  'idle', 'wander', 'hostile', 'ranged', 'flying', 'guard', 'flee',
  'stationary', 'exploder', 'turret', 'hopper', 'boss', 'mount',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function integer(value: unknown, fallback: number): number {
  return Math.trunc(finite(value, fallback));
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const n = integer(value, fallback);
  return n < min ? min : n > max ? max : n;
}

function clampNumber(value: unknown, min: number, max: number, fallback = min): number {
  const n = finite(value, fallback);
  return n < min ? min : n > max ? max : n;
}

function text(value: unknown, fallback = '', maxLength = 160): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : fallback;
}

function bool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function timestamp(value: unknown, fallback: number): number {
  const n = finite(value, fallback);
  return n >= 0 && n <= 8_640_000_000_000_000 ? Math.trunc(n) : fallback;
}

function vector3(value: unknown, fallback: [number, number, number]): [number, number, number] {
  if (!Array.isArray(value)) return [...fallback];
  return [
    clampNumber(value[0], -MAX_COORD, MAX_COORD, fallback[0]),
    clampNumber(value[1], -64, WORLD_HEIGHT + 64, fallback[1]),
    clampNumber(value[2], -MAX_COORD, MAX_COORD, fallback[2]),
  ];
}

function normalizeRules(raw: unknown, template: WorldRules): WorldRules {
  const rules = { ...template };
  if (!isRecord(raw)) return rules;
  for (const key of RULE_KEYS) {
    if (typeof raw[key] === 'boolean') rules[key] = raw[key];
  }
  return rules;
}

function normalizeEdits(raw: unknown): EditRecord[] {
  if (!Array.isArray(raw)) return [];
  const edits: EditRecord[] = [];
  for (const entry of raw.slice(0, MAX_EDITS)) {
    if (!Array.isArray(entry) || entry.length < 4) continue;
    const y = integer(entry[1], -1);
    const id = integer(entry[3], -1);
    if (y < 0 || y >= WORLD_HEIGHT || id < 0 || id >= BLOCKS.length) continue;
    edits.push([
      clampInt(entry[0], -MAX_COORD, MAX_COORD, 0),
      y,
      clampInt(entry[2], -MAX_COORD, MAX_COORD, 0),
      id,
    ]);
  }
  return edits;
}

function normalizeEntities(raw: unknown): EntitySaveData[] {
  if (!Array.isArray(raw)) return [];
  const entities: EntitySaveData[] = [];
  for (const entry of raw.slice(0, MAX_ENTITIES)) {
    if (!isRecord(entry)) continue;
    const key = text(entry.key, '', 80);
    if (!key) continue;
    const behavior = typeof entry.behavior === 'string' && BEHAVIORS.has(entry.behavior)
      ? entry.behavior as EntitySaveData['behavior']
      : undefined;
    const entity: EntitySaveData = {
      key,
      position: vector3(entry.position, [0, 0, 0]),
      yaw: clampNumber(entry.yaw, -Math.PI * 4, Math.PI * 4, 0),
      id: text(entry.id, '', 120),
      displayName: text(entry.displayName, '', 120),
      role: text(entry.role, '', 120),
      health: clampNumber(entry.health, 0, 100_000, 1),
    };
    if (typeof entry.dialogue === 'string') entity.dialogue = entry.dialogue.slice(0, 2_000);
    if (typeof entry.questId === 'string') entity.questId = text(entry.questId, '', 120);
    if (behavior) entity.behavior = behavior;
    if (entry.boss === true) entity.boss = true;
    entities.push(entity);
  }
  return entities;
}

function normalizeStack(raw: unknown): ItemStack | null {
  if (!isRecord(raw)) return null;
  const key = typeof raw.item === 'string' ? raw.item : '';
  const def = ITEM_BY_KEY.get(key);
  if (!def) return null;
  const count = clampInt(raw.count, 1, Math.min(MAX_INVENTORY_STACK, def.stack), 1);
  const stack: ItemStack = { item: key, count };
  if (typeof raw.durability === 'number' && Number.isFinite(raw.durability)) {
    stack.durability = clampNumber(raw.durability, 0, 1_000_000, def.durability ?? 0);
  } else if (def.durability) {
    stack.durability = def.durability;
  }
  return stack;
}

function normalizeSlots(raw: unknown, length: number): Array<ItemStack | null> {
  const slots: Array<ItemStack | null> = Array.from({ length }, () => null);
  if (!Array.isArray(raw)) return slots;
  for (let i = 0; i < Math.min(length, raw.length); i++) slots[i] = normalizeStack(raw[i]);
  return slots;
}

function normalizeStats(raw: unknown): GameStats {
  const stats = isRecord(raw) ? raw : {};
  return {
    kills: clampInt(stats.kills, 0, 1_000_000_000, 0),
    blocksMined: clampInt(stats.blocksMined, 0, 1_000_000_000, 0),
    blocksPlaced: clampInt(stats.blocksPlaced, 0, 1_000_000_000, 0),
    deaths: clampInt(stats.deaths, 0, 1_000_000_000, 0),
    damageDealt: clampNumber(stats.damageDealt, 0, 1_000_000_000_000, 0),
    distance: clampNumber(stats.distance, 0, 1_000_000_000_000, 0),
    playTime: clampNumber(stats.playTime, 0, 1_000_000_000_000, 0),
  };
}

function normalizeNumberMap(raw: unknown, maxKeys = MAX_COUNTER_KEYS): Record<string, number> {
  if (!isRecord(raw)) return {};
  const out: Record<string, number> = {};
  let count = 0;
  for (const key in raw) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    if (count++ >= maxKeys) break;
    const name = text(key, '', 120);
    const value = raw[key];
    if (!name || typeof value !== 'number' || !Number.isFinite(value)) continue;
    out[name] = clampNumber(value, 0, 1_000_000_000_000, 0);
  }
  return out;
}

function normalizeObjectives(raw: unknown): GameSaveData['objectives'] {
  if (!isRecord(raw)) return {};
  const out: GameSaveData['objectives'] = {};
  let count = 0;
  for (const key in raw) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    if (count++ >= MAX_OBJECTIVES) break;
    const id = text(key, '', 120);
    const value = raw[key];
    if (!id || !isRecord(value)) continue;
    out[id] = {
      progress: clampNumber(value.progress, 0, 1_000_000_000, 0),
      done: bool(value.done, false),
    };
  }
  return out;
}

function normalizeCounters(raw: unknown): CounterRecord {
  const source = isRecord(raw) ? raw : {};
  const counters = {} as CounterRecord;
  for (const key of COUNTER_KEYS) counters[key] = normalizeNumberMap(source[key]);
  return counters;
}

function normalizeQuests(raw: unknown): GameSaveData['quests'] {
  if (!isRecord(raw)) return {};
  const out: GameSaveData['quests'] = {};
  let count = 0;
  for (const key in raw) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    if (count++ >= MAX_QUESTS) break;
    const id = text(key, '', 120);
    const value = raw[key];
    if (!id || !isRecord(value)) continue;
    out[id] = {
      active: bool(value.active, false),
      complete: bool(value.complete, false),
      turnedIn: bool(value.turnedIn, false),
      objectives: normalizeNumberMap(value.objectives, MAX_OBJECTIVES),
    };
  }
  return out;
}

/**
 * Truncate the rule tree before the script normalizer walks it. Without this
 * a hostile file with a million rules would be fully mapped before any cap.
 */
function normalizeScripts(raw: unknown): ReturnType<typeof normalizeScriptProject> {
  if (!isRecord(raw)) return normalizeScriptProject(raw);
  const rules = Array.isArray(raw.rules)
    ? raw.rules.slice(0, MAX_SCRIPT_RULES).map((rule) => {
        if (!isRecord(rule)) return rule;
        return {
          ...rule,
          conditions: Array.isArray(rule.conditions) ? rule.conditions.slice(0, MAX_SCRIPT_STEPS) : rule.conditions,
          actions: Array.isArray(rule.actions) ? rule.actions.slice(0, MAX_SCRIPT_STEPS) : rule.actions,
        };
      })
    : raw.rules;
  const variables: Record<string, number> = {};
  if (isRecord(raw.variables)) {
    let count = 0;
    for (const key in raw.variables) {
      if (!Object.prototype.hasOwnProperty.call(raw.variables, key)) continue;
      if (count++ >= MAX_SCRIPT_VARIABLES) break;
      const value = raw.variables[key];
      if (typeof value === 'number' && Number.isFinite(value)) variables[key.slice(0, 120)] = value;
    }
  }
  return normalizeScriptProject({
    ...raw,
    rules,
    variables,
    source: typeof raw.source === 'string' ? raw.source.slice(0, MAX_SCRIPT_SOURCE) : raw.source,
  });
}

function normalizeStudio(raw: unknown): GameSaveData['studio'] {
  const source = isRecord(raw) ? raw : {};
  const props: StudioPropSave[] = [];
  if (Array.isArray(source.props)) {
    for (const entry of source.props.slice(0, MAX_STUDIO_PROPS)) {
      if (!isRecord(entry)) continue;
      const name = text(entry.name, 'Prop', 120);
      const prop: StudioPropSave = {
        id: text(entry.id, '', 120),
        name,
        position: vector3(entry.position, [0, 0, 0]),
        rotation: clampNumber(entry.rotation, -Math.PI * 4, Math.PI * 4, 0),
        scale: clampNumber(entry.scale, 0.1, 8, 1),
      };
      if (typeof entry.assetKey === 'string') prop.assetKey = text(entry.assetKey, '', 120);
      if (entry.source !== undefined) prop.source = entry.source;
      props.push(prop);
    }
  }
  const assets: StudioAssetSave[] = [];
  if (Array.isArray(source.assets)) {
    for (const entry of source.assets.slice(0, MAX_STUDIO_ASSETS)) {
      if (!isRecord(entry)) continue;
      const key = text(entry.key, '', 120);
      if (!key) continue;
      assets.push({
        key,
        name: text(entry.name, key, 120),
        source: entry.source,
      });
    }
  }
  return { props, assets };
}

/**
 * Rebuild a save from unknown JSON with safe defaults and hard bounds.
 * Returns `null` only when there is no usable template key.
 */
export function normalizeSaveData(raw: unknown): GameSaveData | null {
  if (!isRecord(raw)) return null;
  const templateKey = typeof raw.templateKey === 'string' ? raw.templateKey : '';
  if (!TEMPLATE_BY_KEY.has(templateKey as GameMode)) return null;
  const template = getTemplate(templateKey as GameMode);
  const now = Date.now();

  const playerRaw = isRecord(raw.player) ? raw.player : {};
  const inventoryRaw = isRecord(playerRaw.inventory) ? playerRaw.inventory : {};
  const stats = normalizeStats(raw.stats);
  const wavesRaw = isRecord(raw.waves) ? raw.waves : {};
  const vehicleRaw = isRecord(raw.vehicle) ? raw.vehicle : null;
  const created = raw.createdAt === undefined ? undefined : timestamp(raw.createdAt, now);
  const updated = raw.updatedAt === undefined ? undefined : timestamp(raw.updatedAt, now);

  const data: GameSaveData = {
    version: SAVE_VERSION,
    templateKey: template.key,
    templateName: text(raw.templateName, template.name, 120),
    seed: clampInt(raw.seed, 0, 0xffff_ffff, 0),
    baseY: clampInt(raw.baseY, 8, WORLD_HEIGHT - 8, template.heightMode === 'sky' ? template.skyBase ?? 49 : 32),
    rules: normalizeRules(raw.rules, template.rules),
    edits: normalizeEdits(raw.edits),
    entities: normalizeEntities(raw.entities),
    player: {
      position: vector3(playerRaw.position, [template.spawn[0] + 0.5, 64, template.spawn[1] + 0.5]),
      yaw: clampNumber(playerRaw.yaw, -Math.PI * 4, Math.PI * 4, template.spawnYaw ?? 0),
      pitch: clampNumber(playerRaw.pitch, -Math.PI / 2, Math.PI / 2, 0),
      health: clampNumber(playerRaw.health, 0, 200, 20),
      hunger: clampNumber(playerRaw.hunger, 0, 20, 20),
      air: clampNumber(playerRaw.air, 0, 10, 10),
      xp: clampInt(playerRaw.xp, 0, 1_000_000_000, 0),
      level: clampInt(playerRaw.level, 0, 10_000, 0),
      coins: clampInt(playerRaw.coins, 0, 1_000_000_000, 0),
      flying: bool(playerRaw.flying, false),
      inventory: {
        slots: normalizeSlots(inventoryRaw.slots, 36),
        armor: normalizeSlots(inventoryRaw.armor, 4),
        active: clampInt(inventoryRaw.active, 0, 8, 0),
      },
    },
    skyTime: clampNumber(raw.skyTime, 0, 24, template.timeOfDay),
    dayCount: clampInt(raw.dayCount, 1, 1_000_000, 1),
    stats,
    objectives: normalizeObjectives(raw.objectives),
    counters: normalizeCounters(raw.counters),
    quests: normalizeQuests(raw.quests),
    waves: {
      index: clampInt(wavesRaw.index, 0, 1_000_000, 0),
      cleared: clampInt(wavesRaw.cleared, 0, 1_000_000, 0),
      timer: clampNumber(wavesRaw.timer, 0, 3_600, template.waves.length > 0 ? 3 : 0),
      active: bool(wavesRaw.active, false),
    },
    checkpointIndex: clampInt(raw.checkpointIndex, -1, 1_000, -1),
    respawn: Array.isArray(raw.respawn) ? vector3(raw.respawn, [template.spawn[0] + 0.5, 64, template.spawn[1] + 0.5]) : null,
    studio: normalizeStudio(raw.studio),
    scripts: normalizeScripts(raw.scripts),
    victoryShown: bool(raw.victoryShown, false),
    savedAt: timestamp(raw.savedAt, now),
    projectName: text(raw.projectName, template.name, 120),
  };

  if (isCameraMode(raw.cameraMode)) data.cameraMode = raw.cameraMode as CameraMode;
  if (vehicleRaw) {
    data.vehicle = {
      enabled: bool(vehicleRaw.enabled, false),
      style: vehicleRaw.style === 'car' ? 'car' : 'kart',
    };
  }

  const projectId = text(raw.projectId, '', 120);
  if (projectId) data.projectId = projectId;
  if (created !== undefined) data.createdAt = created;
  if (updated !== undefined) data.updatedAt = updated;

  return data;
}
