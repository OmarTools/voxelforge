import assert from 'node:assert/strict';
import { ScriptRuntime, type ScriptHost, type ScriptPlayerSnapshot } from '../src/engine/scripting/ScriptRuntime';
import { SCRIPT_ACTIONS } from '../src/engine/scripting/ScriptTypes';
import {
  SCRIPT_FILL_LIMIT,
  clampScriptXZ,
  clampScriptY,
  fillCellCount,
  forEachFillCell,
  normalizeFillBox,
  resolveScriptBlockKey,
} from '../src/engine/scripting/ScriptWorldTools';

type Call = [string, ...Array<string | number | boolean>];

const snapshot: ScriptPlayerSnapshot = {
  x: 10,
  y: 32,
  z: -4,
  yaw: 0,
  pitch: 0,
  health: 20,
  hunger: 20,
  coins: 0,
  xp: 0,
  onGround: true,
  vehicle: false,
  camera: 'first',
};

const calls: Call[] = [];
const host: ScriptHost = {
  toast: (message, kind) => calls.push(['toast', message, kind ?? 'info']),
  getScriptPlayer: () => snapshot,
  scriptGiveItem: (item, count) => calls.push(['give', item, count]),
  scriptSpawnEntity: (entity, x, y, z) => {
    calls.push(['spawn', entity, x, y, z]);
    return true;
  },
  scriptGetBlock: (x, y, z) => {
    calls.push(['getBlock', clampScriptXZ(x), clampScriptY(y, 96), clampScriptXZ(z)]);
    return 'stone';
  },
  scriptHeight: (x, z) => {
    calls.push(['height', clampScriptXZ(x), clampScriptXZ(z)]);
    return 33;
  },
  scriptBiome: (x, z) => {
    calls.push(['biome', clampScriptXZ(x), clampScriptXZ(z)]);
    return 'Forest';
  },
  scriptSetBlock: (x, y, z, block) => {
    calls.push(['setBlock', clampScriptXZ(x), clampScriptY(y, 96), clampScriptXZ(z), block]);
    return true;
  },
  scriptFill: (x1, y1, z1, x2, y2, z2, block, hollow) => {
    const box = normalizeFillBox(x1, y1, z1, x2, y2, z2, 96);
    const cells = fillCellCount(box, hollow);
    calls.push(['fill', box.x1, box.y1, box.z1, box.x2, box.y2, box.z2, block, hollow, cells]);
    return cells;
  },
  scriptExplode: (x, y, z, radius) => {
    calls.push(['explode', clampScriptXZ(x), clampScriptY(y, 96), clampScriptXZ(z), radius]);
    return true;
  },
  scriptSetCamera: (mode) => calls.push(['camera', mode]),
  scriptSetVehicle: (enabled, style) => calls.push(['vehicle', enabled, style ?? 'kart']),
  scriptSetTime: (hour) => calls.push(['time', hour]),
  scriptSetWeather: (weather) => calls.push(['weather', weather]),
  scriptWin: (message) => calls.push(['win', message]),
  scriptLose: (message) => calls.push(['lose', message]),
  scriptTeleport: (x, y, z) => calls.push(['teleport', x, y, z]),
  scriptPlaySound: (name) => calls.push(['sound', name]),
  scriptApplyEffect: (effect, amount) => calls.push(['effect', effect, amount]),
  scriptSetObjective: (id, progress) => calls.push(['objective', id, progress]),
  scriptSetRule: (rule, value) => calls.push(['rule', rule, value]),
  scriptBoost: (amount) => calls.push(['boost', amount]),
  scriptInventoryCount: () => 0,
  scriptNearestEntityDistance: () => Infinity,
  scriptTime: () => 12,
  scriptScore: () => 0,
};

// Coordinate and fill helpers are the shared contract Game uses for every edit.
assert.equal(clampScriptY(-5, 96), 0);
assert.equal(clampScriptY(500, 96), 95);
assert.equal(clampScriptY(3.9, 96), 3);
assert.equal(clampScriptXZ(-3.2), -4);
assert.equal(clampScriptXZ(2_000_000), 1_000_000);
assert.equal(resolveScriptBlockKey(' Oak_Planks '), 'oak_planks');
assert.equal(resolveScriptBlockKey('not_a_block'), null);

const solidBox = normalizeFillBox(4, 50, 4, 0, -5, 0, 96);
assert.deepEqual(solidBox, { x1: 0, y1: 0, z1: 0, x2: 4, y2: 50, z2: 4 });
assert.equal(fillCellCount(solidBox, false), 5 * 51 * 5);
assert.equal(fillCellCount({ x1: 0, y1: 0, z1: 0, x2: 2, y2: 2, z2: 2 }, true), 26);
assert.equal(fillCellCount({ x1: 0, y1: 0, z1: 0, x2: 0, y2: 0, z2: 0 }, true), 1);
assert.ok(fillCellCount({ x1: 0, y1: 0, z1: 0, x2: 40, y2: 40, z2: 40 }, false) > SCRIPT_FILL_LIMIT);

const visited: string[] = [];
const visitedCount = forEachFillCell({ x1: 0, y1: 0, z1: 0, x2: 2, y2: 2, z2: 2 }, true, (x, y, z) => {
  visited.push(`${x},${y},${z}`);
});
assert.equal(visitedCount, 26);
assert.ok(!visited.includes('1,1,1'), 'hollow fill skips the interior');
assert.ok(visited.includes('0,0,0') && visited.includes('2,2,2'));

// World-tool API: coordinates are floored/clamped by the host, fill options forward.
const runtime = new ScriptRuntime(host);
runtime.load({
  rules: [],
  variables: {},
  source: `onStart(() => {
    setBlock(1.9, -5, 2.2, 'stone');
    const cell = getBlock(-7.4, 200, 3.8);
    const ground = height(2.5, -3.5);
    const zone = biome(-10, 12);
    fill(-1, 0, -1, 1, 2, 1, 'glass', { hollow: true });
    explode(4, 5, 6, 2.5);
    say(cell + ':' + ground + ':' + zone, 'info');
  });`,
});
assert.equal(runtime.getCompileError(), '');
runtime.start();

assert.deepEqual(calls[0], ['setBlock', 1, 0, 2, 'stone']);
assert.deepEqual(calls[1], ['getBlock', -8, 95, 3]);
assert.deepEqual(calls[2], ['height', 2, -4]);
assert.deepEqual(calls[3], ['biome', -10, 12]);
assert.deepEqual(calls[4], ['fill', -1, 0, -1, 1, 2, 1, 'glass', true, 26]);
assert.deepEqual(calls[5], ['explode', 4, 5, 6, 2.5]);
assert.deepEqual(calls[6], ['toast', 'stone:33:Forest', 'info']);

// after() is one-shot, cancellable and cleared when a new source is loaded.
const timers = new ScriptRuntime(host);
timers.load({
  rules: [],
  variables: {},
  source: `onStart(() => {
    after(2, () => say('late', 'good'));
    const cancel = after(1, () => say('cancelled', 'warn'));
    cancel();
  });`,
});
timers.start();
timers.update(1.5);
assert.ok(!calls.some((call) => call[0] === 'toast' && call[1] === 'late'));
timers.update(0.6);
assert.equal(calls.filter((call) => call[0] === 'toast' && call[1] === 'late').length, 1);
assert.ok(!calls.some((call) => call[0] === 'toast' && call[1] === 'cancelled'));
timers.update(10);
assert.equal(calls.filter((call) => call[0] === 'toast' && call[1] === 'late').length, 1);

timers.load({ rules: [], variables: {}, source: '' });
timers.update(10);
assert.equal(calls.filter((call) => call[0] === 'toast' && call[1] === 'late').length, 1);

// Visual rules execute through the same host methods, with relative and absolute coords.
const ruleRuntime = new ScriptRuntime(host);
const ruleStart = calls.length;
ruleRuntime.load({
  rules: [{
    id: 'build', name: 'Build', enabled: true,
    event: { type: 'start', params: {} },
    conditions: [],
    actions: [
      { id: 'a1', type: 'set_block', params: { block: 'gold_block', x: 1.2, y: 2.9, z: -0.4, relative: true } },
      { id: 'a2', type: 'fill_blocks', params: { block: 'glass', x1: -1, y1: 0, z1: -1, x2: 1, y2: 2, z2: 1, hollow: true, relative: false } },
      { id: 'a3', type: 'explode', params: { x: -12, y: 40, z: -12, radius: 2.5, relative: false } },
    ],
  }],
  variables: {},
  source: `onEvent('place', (event) => say('place:' + event.x + ',' + event.y + ',' + event.z, 'info'));`,
});
assert.equal(ruleRuntime.getCompileError(), '');
ruleRuntime.start();
const ruleCalls = calls.slice(ruleStart);
assert.deepEqual(ruleCalls[0], ['setBlock', 11, 34, -5, 'gold_block']);
assert.deepEqual(ruleCalls[1], ['fill', -1, 0, -1, 1, 2, 1, 'glass', true, 26]);
assert.deepEqual(ruleCalls[2], ['explode', -12, 40, -12, 2.5]);

ruleRuntime.emit('place', { block: 'gold_block', x: 3, y: 4, z: 5 });
assert.deepEqual(calls[calls.length - 1], ['toast', 'place:3,4,5', 'info']);

// The visual-rule catalog exposes the same tools with block/hollow/relative params.
for (const value of ['set_block', 'fill_blocks', 'explode']) {
  const entry = SCRIPT_ACTIONS.find((action) => action.value === value);
  assert.ok(entry, `catalog entry ${value}`);
  assert.ok(entry.params.some((param) => param.key === 'block' || param.key === 'radius'), `${value} has a target param`);
}
const fillAction = SCRIPT_ACTIONS.find((action) => action.value === 'fill_blocks');
assert.ok(fillAction?.params.some((param) => param.key === 'hollow' && param.type === 'checkbox'));
assert.ok(fillAction?.params.some((param) => param.key === 'relative' && param.type === 'checkbox'));
const setAction = SCRIPT_ACTIONS.find((action) => action.value === 'set_block');
assert.ok(setAction?.params.some((param) => param.key === 'relative' && param.type === 'checkbox'));

console.log('scripting OK (after timers, world tools, fill clamp and catalog entries)');
