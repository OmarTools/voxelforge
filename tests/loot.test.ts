import assert from 'node:assert/strict';
import { BLOCK_BY_KEY } from '../src/engine/world/Blocks';
import { ITEM_BY_KEY } from '../src/content/Recipes';
import {
  LOOT_TABLES,
  chestLootTheme,
  lootRng,
  rollBlockDrops,
  rollChestLoot,
  rollLootTable,
  weightedPick,
  type BlockDropDef,
  type LootTableKey,
} from '../src/engine/world/Loot';

function sequence(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)] ?? 0;
}

const THEMES: LootTableKey[] = ['ruins', 'village', 'dungeon', 'cave', 'nether'];

// Every shipped table is valid: known items, positive weights, sane counts.
for (const theme of THEMES) {
  const table = LOOT_TABLES[theme];
  assert.equal(table.key, theme);
  assert.ok(table.entries.length >= 6, `${theme} has a useful pool`);
  assert.ok(table.minPicks >= 1 && table.minPicks <= table.maxPicks);
  for (const entry of table.entries) {
    assert.ok(ITEM_BY_KEY.has(entry.item), `${theme} references known item ${entry.item}`);
    assert.ok(entry.weight > 0, `${theme}/${entry.item} has weight`);
    assert.ok(entry.min >= 1 && entry.min <= entry.max, `${theme}/${entry.item} count range`);
  }
}

// Theme selection is deterministic and uses the world's own biome/depth data.
assert.equal(chestLootTheme('ashlands', 40), 'nether');
assert.equal(chestLootTheme('plains', 34), 'village');
assert.equal(chestLootTheme('savanna', 34), 'village');
assert.equal(chestLootTheme('forest', 34), 'ruins');
assert.equal(chestLootTheme('snowy', 34), 'ruins');
assert.equal(chestLootTheme('forest', 24), 'cave');
assert.equal(chestLootTheme('forest', 10), 'dungeon');

// The same seed and chest position always produce the same rolls.
const first = rollChestLoot(123456, 10, 33, -7, 'plains');
const second = rollChestLoot(123456, 10, 33, -7, 'plains');
assert.deepEqual(first, second);
assert.equal(first.theme, 'village');
assert.ok(first.rolls.length >= 1 && first.rolls.length <= 3);
for (const roll of first.rolls) {
  assert.ok(ITEM_BY_KEY.has(roll.item));
  assert.ok(roll.count >= 1);
}

// Different chests do not all share the same result.
const outputs = new Set<string>();
for (let i = 0; i < 16; i++) {
  outputs.add(JSON.stringify(rollChestLoot(424242, i * 13 - 40, 33, i * -7 + 19, 'forest')));
}
assert.ok(outputs.size > 4, 'chest rolls vary by position');

// Every table is reachable and only emits known items within its count caps.
const themeCases: Array<{ theme: LootTableKey; biome: string; y: number }> = [
  { theme: 'ruins', biome: 'forest', y: 34 },
  { theme: 'village', biome: 'plains', y: 34 },
  { theme: 'dungeon', biome: 'forest', y: 10 },
  { theme: 'cave', biome: 'forest', y: 24 },
  { theme: 'nether', biome: 'ashlands', y: 34 },
];
for (const { theme, biome, y } of themeCases) {
  const table = LOOT_TABLES[theme];
  const bounds = new Map(table.entries.map((entry) => [entry.item, entry]));
  for (let i = 0; i < 40; i++) {
    const result = rollChestLoot(9000 + i, i * 31 - 200, y, i * -17 + 12, biome);
    assert.equal(result.theme, theme);
    assert.ok(result.rolls.length >= 1, `${theme} chest ${i} has loot`);
    for (const roll of result.rolls) {
      const entry = bounds.get(roll.item);
      assert.ok(entry, `${theme} emitted ${roll.item}`);
      assert.ok(roll.count >= entry.min, `${theme}/${roll.item} reaches its minimum`);
      assert.ok(roll.count <= entry.max * table.maxPicks, `${theme}/${roll.item} respects its cap`);
    }
  }
}

// A table entry that is not in the item registry is ignored, not rolled.
assert.deepEqual(
  rollLootTable({
    key: 'ruins',
    label: 'test',
    minPicks: 1,
    maxPicks: 1,
    entries: [
      { item: 'not_in_registry', weight: 50, min: 1, max: 1 },
      { item: 'coal', weight: 1, min: 1, max: 1 },
    ],
  }, sequence([0, 0.99, 0])),
  [{ item: 'coal', count: 1 }],
);

// Weighted helpers.
assert.equal(weightedPick([], () => 0.5), null);
assert.equal(weightedPick([{ weight: 0 }, { weight: 1, id: 'b' }], () => 0.5)?.id, 'b');
assert.equal(weightedPick([{ weight: 1, id: 'a' }, { weight: 1, id: 'b' }], () => 0.99)?.id, 'b');
assert.equal(weightedPick([{ weight: 1, id: 'a' }, { weight: 1, id: 'b' }], () => 0)?.id, 'a');

// The position-seeded RNG is reproducible and position-sensitive.
const rngA = lootRng(7, 3, 40, -2);
const rngB = lootRng(7, 3, 40, -2);
const rngC = lootRng(7, 4, 40, -2);
const streamA = [rngA(), rngA(), rngA()];
const streamB = [rngB(), rngB(), rngB()];
const streamC = [rngC(), rngC(), rngC()];
assert.deepEqual(streamA, streamB);
assert.notDeepEqual(streamA, streamC);

// Backward-compatible single drop strings.
assert.deepEqual(rollBlockDrops({ key: 'stone' }, () => 0.5), [{ item: 'stone', count: 1 }]);
assert.deepEqual(rollBlockDrops({ key: 'stone', drop: 'cobblestone' }, () => 0.5), [{ item: 'cobblestone', count: 1 }]);
assert.deepEqual(rollBlockDrops({ key: 'chest', drop: 'none' }, () => 0.5), []);
assert.deepEqual(rollBlockDrops({ key: 'mystery', drop: 'not_an_item' }, () => 0.5), []);
assert.deepEqual(rollBlockDrops({ key: 'mystery' }, () => 0.5), []);

// Weighted drops: chance gate, count range, invalid entries and empty tables.
const table: BlockDropDef[] = [
  { item: 'coal', chance: 1, min: 2, max: 4 },
  { item: 'bone', chance: 0 },
  { item: 'not_an_item', chance: 1 },
  { item: 'gravel', chance: 0.5, min: 1, max: 1 },
];
assert.deepEqual(
  rollBlockDrops({ key: 'test', drops: table }, sequence([0.99, 0.5, 0])),
  [{ item: 'coal', count: 4 }, { item: 'gravel', count: 1 }],
);
assert.deepEqual(
  rollBlockDrops({ key: 'test', drops: [{ item: 'coal', chance: 0.25 }] }, sequence([0.9])),
  [],
);
assert.deepEqual(
  rollBlockDrops({ key: 'test', drops: [{ item: 'coal', min: 5, max: 2 }] }, () => 0.99),
  [{ item: 'coal', count: 5 }],
);
assert.deepEqual(rollBlockDrops({ key: 'test', drops: [{ item: 'missing' }] }, () => 0), []);
assert.deepEqual(rollBlockDrops({ key: 'stone', drops: [] }, () => 0), [{ item: 'stone', count: 1 }]);

// Shipped blocks demonstrate fixed and chance-based drops.
const coalOre = BLOCK_BY_KEY.get('coal_ore');
assert.ok(coalOre?.drops?.length);
assert.deepEqual(rollBlockDrops(coalOre, sequence([0.99])), [{ item: 'coal', count: 3 }]);
const redstoneOre = BLOCK_BY_KEY.get('redstone_ore');
assert.ok(redstoneOre?.drops?.length);
assert.deepEqual(rollBlockDrops(redstoneOre, sequence([0.0])), [{ item: 'redstone', count: 2 }]);
const gravel = BLOCK_BY_KEY.get('gravel');
assert.ok(gravel?.drops?.some((drop) => drop.chance !== undefined && drop.chance < 1));

console.log('loot OK (themed deterministic chests, weighted drops and legacy drop strings)');
