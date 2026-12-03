import assert from 'node:assert/strict';
import { ScriptRuntime, type ScriptHost, type ScriptPlayerSnapshot } from '../src/engine/scripting/ScriptRuntime';
import { SCRIPT_ACTIONS } from '../src/engine/scripting/ScriptTypes';
import {
  SCRIPT_FILL_LIMIT,
  clampScriptXZ,
  clampScriptY,
  fillCellCount,
  forEachFillCell,
  formatScriptClock,
  normalizeFillBox,
  normalizeScriptRegionBox,
  parseScriptLines,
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
let clearOverlays = 0;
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
  scriptTitle: (text, subtitle, seconds) => calls.push(['title', text ?? 'null', subtitle, seconds]),
  scriptBossBar: (label, value, max) => calls.push(['bossbar', label ?? 'null', value, max]),
  scriptSidebar: (title, lines) => calls.push(['sidebar', title ?? 'null', lines.join('|')]),
  scriptTimer: (text) => calls.push(['timer', text ?? 'null']),
  scriptClearOverlay: () => { clearOverlays += 1; },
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

assert.equal(formatScriptClock(0), '0:00');
assert.equal(formatScriptClock(5), '0:05');
assert.equal(formatScriptClock(65), '1:05');
assert.equal(formatScriptClock(60.2), '1:01');
assert.deepEqual(parseScriptLines('Wave: 1 | Score: 0'), ['Wave: 1', 'Score: 0']);
assert.deepEqual(parseScriptLines(['one', '', 'two']), ['one', 'two']);
assert.equal(parseScriptLines('a|b|c|d', 3).length, 3);
assert.deepEqual(normalizeScriptRegionBox({ x1: 4, y1: 50, z1: 4, x2: 0, y2: -5, z2: 0 }, 96), {
  x1: 0, y1: 0, z1: 0, x2: 4, y2: 50, z2: 4,
});
assert.equal(normalizeScriptRegionBox({ x1: 0, y1: 0 }, 96), null);
assert.equal(normalizeScriptRegionBox(null, 96), null);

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

// Presentation API and regions: title/bossbar/sidebar/timer plus 10 Hz region triggers.
snapshot.x = 10;
snapshot.y = 32;
snapshot.z = -4;
const presentation = new ScriptRuntime(host);
const presentationStart = calls.length;
const clearsBefore = clearOverlays;
presentation.load({
  rules: [],
  variables: {},
  source: `title('Arena', 'Wave 1', 5);
    bossbar('Stability', 25, 100);
    sidebar('Arena', 'Wave: 1 | Score: 0');
    timer(5);
    region('zone', { x1: 0, y1: 0, z1: 0, x2: 2, y2: 2, z2: 2 }, {
      enter: () => say('enter', 'good'),
      leave: () => say('leave', 'warn'),
      inside: () => addVar('insideTicks', 1),
    });`,
});
assert.equal(presentation.getCompileError(), '');
assert.equal(clearOverlays, clearsBefore + 1, 'load clears stale presentation');
const presentationCalls = calls.slice(presentationStart);
assert.deepEqual(presentationCalls[0], ['title', 'Arena', 'Wave 1', 5]);
assert.deepEqual(presentationCalls[1], ['bossbar', 'Stability', 25, 100]);
assert.deepEqual(presentationCalls[2], ['sidebar', 'Arena', 'Wave: 1|Score: 0']);
assert.deepEqual(presentationCalls[3], ['timer', '0:05']);

presentation.update(0.11);
assert.equal(presentation.getVariable('insideTicks'), 0);
snapshot.x = 1;
snapshot.y = 1;
snapshot.z = 1;
presentation.update(0.11);
assert.equal(presentation.getVariable('insideTicks'), 1);
presentation.update(0.11);
assert.equal(presentation.getVariable('insideTicks'), 2);
snapshot.x = 100;
presentation.update(0.11);
assert.deepEqual(
  calls.slice(presentationStart).filter((call) => call[0] === 'toast'),
  [['toast', 'enter', 'good'], ['toast', 'leave', 'warn']],
);
presentation.update(1);
assert.deepEqual(calls[calls.length - 1], ['timer', '0:04']);

// Reloading clears regions and presentation; explicit nulls hide each overlay.
presentation.load({ rules: [], variables: {}, source: `title(null); bossbar(null); sidebar(null); timer(null);` });
const hideCalls = calls.slice(-4);
assert.deepEqual(hideCalls[0], ['title', 'null', '', 3]);
assert.deepEqual(hideCalls[1], ['bossbar', 'null', 100, 100]);
assert.deepEqual(hideCalls[2], ['sidebar', 'null', '']);
assert.deepEqual(hideCalls[3], ['timer', 'null']);
snapshot.x = 1;
presentation.update(0.11);
assert.equal(calls.filter((call) => call[0] === 'toast' && call[1] === 'enter').length, 1, 'regions clear on reload');

// Visual rules execute through the same host methods, with relative and absolute coords.
snapshot.x = 10;
snapshot.y = 32;
snapshot.z = -4;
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
      { id: 'a4', type: 'title', params: { text: 'Boss', subtitle: 'Incoming', seconds: 4, hide: false } },
      { id: 'a5', type: 'bossbar', params: { label: 'HP', value: 25, max: 100, hide: false } },
      { id: 'a6', type: 'sidebar', params: { title: 'Arena', lines: 'Wave 1|Score 0', hide: false } },
      { id: 'a7', type: 'timer', params: { text: '5', hide: false } },
      { id: 'a8', type: 'title', params: { text: 'Boss', subtitle: '', seconds: 3, hide: true } },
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
assert.deepEqual(ruleCalls[3], ['title', 'Boss', 'Incoming', 4]);
assert.deepEqual(ruleCalls[4], ['bossbar', 'HP', 25, 100]);
assert.deepEqual(ruleCalls[5], ['sidebar', 'Arena', 'Wave 1|Score 0']);
assert.deepEqual(ruleCalls[6], ['timer', '0:05']);
assert.deepEqual(ruleCalls[7], ['title', 'null', '', 3]);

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
for (const value of ['title', 'bossbar', 'sidebar', 'timer']) {
  const entry = SCRIPT_ACTIONS.find((action) => action.value === value);
  assert.ok(entry, `catalog entry ${value}`);
  assert.ok(entry.params.some((param) => param.key === 'hide' && param.type === 'checkbox'), `${value} can hide`);
}

console.log('scripting OK (timers, world tools, presentation, regions and catalog entries)');
