/**
 * Save normalization oracle: every entry point (latest mirror, IndexedDB,
 * imported project) goes through normalizeSaveData before Game.start().
 */
import assert from 'node:assert/strict';
import { BLOCK_BY_KEY } from '../src/engine/world/Blocks';
import { ITEM_BY_KEY } from '../src/content/Recipes';
import { SAVE_VERSION, normalizeSaveData } from '../src/engine/game/SaveData';

const stone = BLOCK_BY_KEY.get('stone');
assert.ok(stone, 'stone block exists');
const stoneItem = ITEM_BY_KEY.get('stone');
assert.ok(stoneItem, 'stone item exists');

const baseRules = {
  keepInventory: false,
  mobSpawning: true,
  hunger: true,
  allowFlight: false,
  invulnerable: false,
  naturalRegen: true,
  dayCycle: true,
  fallDamage: true,
  blockBreaking: true,
  blockPlacing: true,
  dropItems: true,
  pvp: false,
};

// 1. A full save normalizes, clamps and keeps its good data.
const full = normalizeSaveData({
  version: 3,
  templateKey: 'creative',
  templateName: '  My Creative World  ',
  seed: 42,
  baseY: 32,
  rules: { ...baseRules, allowFlight: true, pvp: 'yes' },
  edits: [
    [1, 2, 3, stone.id, 1],
    [0, 200, 0, stone.id], // y outside the world
    [0, 1, 0, 999_999], // unknown block id
    ['nope', 1, 2, stone.id], // non-numeric x is clamped, not rejected
  ],
  entities: [
    { key: 'zombie', position: [1, 2, 3], yaw: 0.5, id: 'e1', displayName: 'Zed', role: 'Monster', health: 12, behavior: 'hostile' },
    { key: '', position: [0, 0, 0], yaw: 0, id: 'bad', displayName: '', role: '', health: 1 },
    { key: 'zombie', position: [1, 2], yaw: 0, id: 'bad2', displayName: '', role: '', health: 1, behavior: 'not-a-behavior' },
  ],
  player: {
    position: [10, 40, -10],
    yaw: 1,
    pitch: 99,
    health: 99,
    hunger: 50,
    air: 50,
    xp: -5,
    level: 3,
    coins: 12,
    flying: true,
    inventory: {
      slots: [
        { item: 'stone', count: 99_999 },
        { item: 'not_a_real_item', count: 1 },
        null,
      ],
      armor: [],
      active: 99,
    },
  },
  skyTime: 100,
  dayCount: 0,
  stats: { kills: -1, blocksMined: 5, blocksPlaced: 2, deaths: 0, damageDealt: -3, distance: 4, playTime: 10 },
  objectives: { gather: { progress: -2, done: true }, broken: 'yes' },
  counters: { kills: { zombie: 4, bad: -1 }, crafts: {}, unknown: { x: 1 } },
  quests: { intro: { active: true, complete: false, turnedIn: false, objectives: { talk: 2 } } },
  waves: { index: -2, cleared: 1.9, timer: 99_999, active: true },
  checkpointIndex: 99_999,
  respawn: [0, 40, 0],
  studio: {
    props: [
      { id: 'p1', name: 'Crate', position: [1, 2, 3], rotation: 0, scale: 99, assetKey: 'crate' },
      { id: 'p2', name: 'Broken', position: [1, 2], rotation: 0, scale: 1 },
    ],
    assets: [
      { key: 'model:test', name: 'Test', source: { cubes: [] } },
      { key: '', name: 'No key', source: null },
    ],
  },
  scripts: { version: 1, enabled: true, rules: [], variables: { score: 4 }, source: 'score = 4', updatedAt: 12 },
  cameraMode: 'isometric',
  vehicle: { enabled: true, style: 'car' },
  victoryShown: true,
  savedAt: 1234,
  projectName: '  My Creative World  ',
  projectId: '  project-123  ',
  createdAt: 100,
  updatedAt: 200,
});

assert.ok(full, 'full save normalizes');
assert.equal(full.version, SAVE_VERSION);
assert.equal(full.templateKey, 'creative');
assert.equal(full.templateName, 'My Creative World');
assert.equal(full.projectName, 'My Creative World');
assert.equal(full.projectId, 'project-123');
assert.equal(full.createdAt, 100);
assert.equal(full.updatedAt, 200);
assert.equal(full.rules.allowFlight, true, 'known rule survives');
assert.equal(full.rules.pvp, baseRules.pvp, 'non-boolean rule keeps the template default');

assert.equal(full.edits.length, 2, 'invalid edits are dropped');
assert.deepEqual(full.edits[0], [1, 2, 3, stone.id], 'valid edit survives');
assert.deepEqual(full.edits[1], [0, 1, 2, stone.id], 'non-numeric x is clamped to 0');

assert.equal(full.entities.length, 2, 'entities need a key');
assert.equal(full.entities[0].health, 12);
assert.equal(full.entities[0].behavior, 'hostile');
assert.equal(full.entities[1].behavior, undefined, 'unknown behavior is dropped');
assert.deepEqual(full.entities[1].position, [1, 2, 0], 'short positions get a z default');

assert.equal(full.player.position[0], 10);
assert.equal(full.player.pitch, Math.PI / 2, 'pitch clamps to straight down');
assert.equal(full.player.health, 99, 'raised max health is preserved');
assert.equal(full.player.hunger, 20);
assert.equal(full.player.air, 10);
assert.equal(full.player.xp, 0);
assert.equal(full.player.flying, true);
assert.equal(full.player.inventory.slots.length, 36);
assert.equal(full.player.inventory.armor.length, 4);
assert.equal(full.player.inventory.active, 8);
assert.equal(full.player.inventory.slots[0]?.item, 'stone');
assert.equal(full.player.inventory.slots[0]?.count, Math.min(9_999, stoneItem.stack));
assert.equal(full.player.inventory.slots[1], null, 'unknown items are dropped');

assert.equal(full.skyTime, 24);
assert.equal(full.dayCount, 1);
assert.equal(full.stats.kills, 0);
assert.equal(full.stats.damageDealt, 0);
assert.equal(full.stats.playTime, 10);
assert.deepEqual(full.objectives.gather, { progress: 0, done: true });
assert.equal(full.objectives.broken, undefined);
assert.equal(full.counters.kills.zombie, 4);
assert.equal(full.counters.kills.bad, 0);
assert.equal(full.counters.crafts.unknown, undefined);
assert.equal(full.quests.intro.objectives.talk, 2);
assert.equal(full.waves.index, 0);
assert.equal(full.waves.cleared, 1);
assert.equal(full.waves.timer, 3_600);
assert.equal(full.waves.active, true);
assert.equal(full.checkpointIndex, 1_000);
assert.deepEqual(full.respawn, [0, 40, 0]);
assert.equal(full.studio.props.length, 2);
assert.equal(full.studio.props[0].scale, 8);
assert.deepEqual(full.studio.props[1].position, [1, 2, 0]);
assert.equal(full.studio.assets.length, 1, 'assets need a key');
assert.equal(full.studio.assets[0].key, 'model:test');
assert.equal(full.scripts?.variables.score, 4);
assert.equal(full.cameraMode, 'isometric');
assert.deepEqual(full.vehicle, { enabled: true, style: 'car' });
assert.equal(full.savedAt, 1234);

// 2. Missing optional sections become safe defaults instead of throwing.
const sparse = normalizeSaveData({ templateKey: 'creative' });
assert.ok(sparse, 'only a template key is required');
assert.equal(sparse.edits.length, 0);
assert.equal(sparse.entities.length, 0);
assert.equal(sparse.player.health, 20);
assert.equal(sparse.player.inventory.slots.length, 36);
assert.equal(sparse.dayCount, 1);
assert.equal(sparse.checkpointIndex, -1);
assert.equal(sparse.respawn, null);
assert.equal(sparse.studio.props.length, 0);
assert.equal(sparse.scripts?.source, '');
assert.equal(sparse.cameraMode, undefined);
assert.equal(sparse.vehicle, undefined);
assert.equal(sparse.projectId, undefined);
assert.equal(sparse.objectives.gather, undefined);

// 3. Unknown or missing templates are rejected.
assert.equal(normalizeSaveData(null), null);
assert.equal(normalizeSaveData([]), null);
assert.equal(normalizeSaveData('creative'), null);
assert.equal(normalizeSaveData({}), null);
assert.equal(normalizeSaveData({ templateKey: 'not_a_template' }), null);

// 4. Collection caps keep a hostile file from freezing the loader.
const edits = Array.from({ length: 200_005 }, (_, i) => [i, 1, 0, stone.id]);
const entities = Array.from({ length: 2_005 }, (_, i) => ({
  key: 'zombie', position: [0, 1, 0], yaw: 0, id: `e${i}`, displayName: '', role: '', health: 1,
}));
const capped = normalizeSaveData({ templateKey: 'creative', edits, entities });
assert.ok(capped);
assert.equal(capped.edits.length, 200_000);
assert.equal(capped.entities.length, 2_000);

// Scripts are truncated before the script normalizer maps the rule tree.
const scriptRules = Array.from({ length: 600 }, (_, i) => ({
  id: `r${i}`, name: 'Rule', enabled: true, event: { type: 'start', params: {} }, conditions: [], actions: [],
}));
const scriptCapped = normalizeSaveData({
  templateKey: 'creative',
  scripts: {
    version: 1,
    enabled: true,
    rules: scriptRules,
    variables: Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`v${i}`, i])),
    source: 'x'.repeat(250_000),
    updatedAt: 1,
  },
});
assert.ok(scriptCapped);
assert.equal(scriptCapped.scripts?.rules.length, 500);
assert.equal(Object.keys(scriptCapped.scripts?.variables ?? {}).length, 500);
assert.equal(scriptCapped.scripts?.source.length, 200_000);

console.log(`save normalization OK (${SAVE_VERSION}, ${full.edits.length} edits, ${full.entities.length} entities)`);
