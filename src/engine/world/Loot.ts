import { hash3, mulberry32 } from '../core/Noise';
import { ITEM_BY_KEY } from '../../content/Recipes';
import type { BlockDef } from './Blocks';

/** Themed chest tables. Selection is deterministic from biome and depth. */
export type LootTableKey = 'ruins' | 'village' | 'dungeon' | 'cave' | 'nether';

export interface LootTableEntry {
  item: string;
  /** Relative pick weight inside its table. */
  weight: number;
  min: number;
  max: number;
}

export interface LootTable {
  key: LootTableKey;
  label: string;
  minPicks: number;
  maxPicks: number;
  entries: LootTableEntry[];
}

export interface LootRoll {
  item: string;
  count: number;
}

export interface ChestLootResult {
  theme: LootTableKey;
  rolls: LootRoll[];
}

/** A block can declare several independent weighted drops. */
export interface BlockDropDef {
  item: string;
  /** Probability this entry rolls at all (0..1). Defaults to 1. */
  chance?: number;
  /** Minimum count when it rolls. Defaults to 1. */
  min?: number;
  /** Maximum count when it rolls. Defaults to min. */
  max?: number;
}

export const LOOT_TABLES: Record<LootTableKey, LootTable> = {
  ruins: {
    key: 'ruins',
    label: 'Ruins',
    minPicks: 2,
    maxPicks: 3,
    entries: [
      { item: 'bread', weight: 14, min: 1, max: 2 },
      { item: 'coal', weight: 12, min: 1, max: 4 },
      { item: 'torch', weight: 10, min: 1, max: 3 },
      { item: 'arrow', weight: 10, min: 2, max: 6 },
      { item: 'iron_ingot', weight: 8, min: 1, max: 2 },
      { item: 'cooked_beef', weight: 6, min: 1, max: 2 },
      { item: 'gold_ingot', weight: 4, min: 1, max: 1 },
      { item: 'emerald', weight: 3, min: 1, max: 1 },
      { item: 'stone_pickaxe', weight: 3, min: 1, max: 1 },
    ],
  },
  village: {
    key: 'village',
    label: 'Village',
    minPicks: 2,
    maxPicks: 3,
    entries: [
      { item: 'bread', weight: 18, min: 1, max: 3 },
      { item: 'wheat', weight: 14, min: 1, max: 4 },
      { item: 'wheat_seeds', weight: 12, min: 1, max: 3 },
      { item: 'carrot', weight: 10, min: 1, max: 3 },
      { item: 'potato', weight: 10, min: 1, max: 3 },
      { item: 'apple', weight: 8, min: 1, max: 2 },
      { item: 'cooked_beef', weight: 6, min: 1, max: 2 },
      { item: 'emerald', weight: 4, min: 1, max: 1 },
      { item: 'iron_ingot', weight: 4, min: 1, max: 1 },
    ],
  },
  dungeon: {
    key: 'dungeon',
    label: 'Dungeon',
    minPicks: 2,
    maxPicks: 3,
    entries: [
      { item: 'bone', weight: 14, min: 1, max: 3 },
      { item: 'string', weight: 10, min: 1, max: 3 },
      { item: 'redstone', weight: 8, min: 1, max: 4 },
      { item: 'gunpowder', weight: 8, min: 1, max: 2 },
      { item: 'iron_ingot', weight: 8, min: 1, max: 3 },
      { item: 'gold_ingot', weight: 6, min: 1, max: 2 },
      { item: 'emerald', weight: 5, min: 1, max: 2 },
      { item: 'stone_sword', weight: 4, min: 1, max: 1 },
      { item: 'diamond', weight: 3, min: 1, max: 1 },
      { item: 'rune_stone', weight: 3, min: 1, max: 1 },
    ],
  },
  cave: {
    key: 'cave',
    label: 'Cave',
    minPicks: 2,
    maxPicks: 4,
    entries: [
      { item: 'coal', weight: 16, min: 2, max: 5 },
      { item: 'iron_ingot', weight: 12, min: 1, max: 3 },
      { item: 'torch', weight: 10, min: 1, max: 4 },
      { item: 'redstone', weight: 8, min: 1, max: 3 },
      { item: 'bone', weight: 6, min: 1, max: 2 },
      { item: 'gold_ingot', weight: 5, min: 1, max: 2 },
      { item: 'emerald', weight: 3, min: 1, max: 1 },
      { item: 'diamond', weight: 2, min: 1, max: 1 },
    ],
  },
  nether: {
    key: 'nether',
    label: 'Nether',
    minPicks: 2,
    maxPicks: 3,
    entries: [
      { item: 'magma_cream', weight: 12, min: 1, max: 3 },
      { item: 'gold_ingot', weight: 10, min: 1, max: 3 },
      { item: 'soul_shard', weight: 8, min: 1, max: 2 },
      { item: 'crystal_shard', weight: 8, min: 1, max: 3 },
      { item: 'gunpowder', weight: 8, min: 1, max: 3 },
      { item: 'cooked_beef', weight: 6, min: 1, max: 2 },
      { item: 'diamond', weight: 3, min: 1, max: 1 },
      { item: 'void_essence', weight: 3, min: 1, max: 1 },
    ],
  },
};

/** A deterministic RNG stream for one chest or block position. */
export function lootRng(seed: number, x: number, y: number, z: number): () => number {
  return mulberry32(Math.floor(hash3(x, y, z, seed) * 4294967296) >>> 0);
}

/**
 * Pick a chest theme from the biome and depth. Surface plains/savanna chests
 * read as village caches, other surface chests as ruins, shallow underground
 * chests as caves, deep chests as dungeons and ashlands chests as nether.
 */
export function chestLootTheme(biomeKey: string, y: number): LootTableKey {
  const biome = String(biomeKey ?? '').trim().toLowerCase();
  if (biome === 'ashlands') return 'nether';
  if (y < 18) return 'dungeon';
  if (y < 26) return 'cave';
  if (biome === 'plains' || biome === 'savanna') return 'village';
  return 'ruins';
}

/** Weighted choice over entries with a positive weight. */
export function weightedPick<T extends { weight: number }>(
  entries: readonly T[],
  rng: () => number,
): T | null {
  let total = 0;
  for (const entry of entries) total += Math.max(0, entry.weight);
  if (!(total > 0)) return null;
  let roll = rng() * total;
  for (const entry of entries) {
    roll -= Math.max(0, entry.weight);
    if (roll < 0) return entry;
  }
  return entries[entries.length - 1] ?? null;
}

/**
 * Roll one table. Invalid item keys are filtered out before picking, and
 * duplicate picks merge into a single stack. Exposed so tests and future
 * structure-specific tables share the exact same roll rules.
 */
export function rollLootTable(table: LootTable, rng: () => number): LootRoll[] {
  const valid = table.entries.filter((entry) => ITEM_BY_KEY.has(entry.item));
  const picks = table.minPicks + Math.floor(rng() * (table.maxPicks - table.minPicks + 1));
  const totals = new Map<string, number>();
  for (let i = 0; i < picks; i++) {
    const entry = weightedPick(valid, rng);
    if (!entry) break;
    const min = Math.max(0, Math.floor(entry.min));
    const max = Math.max(min, Math.floor(entry.max));
    const count = min + Math.floor(rng() * (max - min + 1));
    if (count > 0) totals.set(entry.item, (totals.get(entry.item) ?? 0) + count);
  }
  return [...totals].map(([item, count]) => ({ item, count }));
}

/**
 * Roll one chest. The same world seed and position always produce the same
 * theme and items, regardless of how many times the world is reloaded.
 */
export function rollChestLoot(
  seed: number,
  x: number,
  y: number,
  z: number,
  biomeKey = 'plains',
): ChestLootResult {
  const theme = chestLootTheme(biomeKey, y);
  return { theme, rolls: rollLootTable(LOOT_TABLES[theme], lootRng(seed, x, y, z)) };
}

export type BlockDropSource = Pick<BlockDef, 'key' | 'drop' | 'drops'>;

/**
 * Roll a block's drops. A block without a `drops` table keeps the historical
 * single `drop` string (falling back to its own key), and `drop: 'none'`
 * means no drop at all. Unknown item keys are filtered out here so callers
 * never hand invalid items to the inventory or the drop renderer.
 */
export function rollBlockDrops(def: BlockDropSource, rng: () => number = Math.random): LootRoll[] {
  if (def.drops?.length) {
    const rolls: LootRoll[] = [];
    for (const entry of def.drops) {
      if (!entry || !ITEM_BY_KEY.has(entry.item)) continue;
      const chance = Math.max(0, Math.min(1, entry.chance ?? 1));
      if (chance <= 0) continue;
      if (chance < 1 && rng() > chance) continue;
      const min = Math.max(0, Math.floor(entry.min ?? 1));
      const max = Math.max(min, Math.floor(entry.max ?? min));
      const count = min + Math.floor(rng() * (max - min + 1));
      if (count > 0) rolls.push({ item: entry.item, count });
    }
    return rolls;
  }
  if (def.drop === 'none') return [];
  const key = def.drop && def.drop !== 'none' ? def.drop : def.key;
  if (!ITEM_BY_KEY.has(key)) return [];
  return [{ item: key, count: 1 }];
}
