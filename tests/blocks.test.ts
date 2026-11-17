import assert from 'node:assert/strict';
import { BLOCKS, BLOCK_BY_KEY, blockTraits, type BlockDef } from '../src/engine/world/Blocks';

function must(key: string): BlockDef {
  const def = BLOCK_BY_KEY.get(key);
  assert.ok(def, `block registry is missing "${key}"`);
  return def;
}

// The registry stays dense and stable: ids are array indices.
BLOCKS.forEach((def, index) => assert.equal(def.id, index, `block ${def.key} has a non-dense id`));
assert.equal(new Set(BLOCKS.map((b) => b.key)).size, BLOCKS.length, 'block keys must be unique');

// Gameplay traits.
const bounce = must('bounce_pad');
assert.ok((bounce.bounce ?? 0) > 8, 'bounce pad launches higher than a jump');
assert.equal(bounce.solid, true, 'bounce pad is a solid landing');
assert.ok(blockTraits(bounce).some((t) => t.key === 'bounce'));

const turbo = must('speed_pad');
assert.ok((turbo.speedMultiplier ?? 1) > 1.5, 'turbo strip meaningfully boosts speed');
assert.ok((turbo.friction ?? 1) >= 1, 'turbo strip keeps grip');
assert.ok(blockTraits(turbo).some((t) => t.key === 'boost'));

const save = must('checkpoint_pad');
assert.equal(save.checkpoint, true, 'checkpoint pad is flagged for respawns');
assert.ok(blockTraits(save).some((t) => t.key === 'save'));

const spikes = must('spike_block');
assert.ok((spikes.damagePerSecond ?? 0) > 0, 'spikes deal contact damage');
assert.ok(blockTraits(spikes).some((t) => t.key === 'hazard'));

const ice = must('ice');
assert.ok((ice.friction ?? 1) < 0.5, 'ice is slippery');
assert.ok((ice.speedMultiplier ?? 1) > 1, 'ice lets you carry speed');

// Plain blocks report no gameplay traits.
assert.equal(blockTraits(must('stone')).length, 0, 'stone has no gameplay traits');
assert.deepEqual(
  blockTraits(must('torch')).map((t) => t.key),
  ['light'],
  'torches report their light trait',
);

console.log(`block traits OK (${BLOCKS.length} blocks, ${BLOCKS.filter((b) => blockTraits(b).length).length} with traits)`);
