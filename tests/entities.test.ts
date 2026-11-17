import assert from 'node:assert/strict';

// The asset catalog builds 2D portraits with a canvas at import time. Node has
// no DOM, so give it the tiny surface `humanoidPortrait` actually uses.
const gradient = { addColorStop: () => undefined };
const ctx = new Proxy<Record<string, unknown>>(
  { imageSmoothingEnabled: false, fillStyle: '' },
  {
    get(target, key) {
      if (key in target) return target[key as string];
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
      if (key === 'measureText') return () => ({ width: 0 });
      return () => undefined;
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  },
);
(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctx, toDataURL: () => 'data:image/png;base64,' }),
};

async function main(): Promise<void> {
  const { ASSETS } = await import('../src/content/Models');
  const {
    AI_BEHAVIOR_LABELS,
    ENTITY_BY_KEY,
    ENTITY_DEFS,
    ENTITY_PRESETS,
    entityDef,
  } = await import('../src/content/EntityTypes');

  const assetKeys = new Set(ASSETS.map((asset) => asset.key));

  // Every entity resolves, and every preset reuses a real rig.
  ENTITY_DEFS.forEach((def) => {
    assert.ok(def.assetKey, `${def.key} is missing its source asset`);
    assert.ok(assetKeys.has(def.assetKey), `${def.key} points at unknown asset "${def.assetKey}"`);
  });
  assert.equal(new Set(ENTITY_DEFS.map((def) => def.key)).size, ENTITY_DEFS.length, 'entity keys must be unique');

  // The four behavior archetypes and the two mounts.
  const expected: Array<[string, string]> = [
    ['creature:turret_sentry', 'turret'],
    ['creature:hopper_toad', 'hopper'],
    ['creature:boss_colossus', 'boss'],
    ['creature:mount_horse', 'mount'],
    ['creature:mount_glider', 'mount'],
  ];
  for (const [key, behavior] of expected) {
    const def = entityDef(key);
    assert.ok(def, `missing entity preset "${key}"`);
    assert.equal(def.behavior, behavior, `${key} should use ${behavior}`);
  }
  assert.equal(entityDef('creature:mount_horse')?.mount, 'ground');
  assert.equal(entityDef('creature:mount_glider')?.mount, 'air');

  // Presets must not leak their old hostile/boss traits.
  assert.equal(entityDef('creature:mount_horse')?.hostileToPlayer, false);
  assert.equal(entityDef('creature:mount_glider')?.boss, false);
  assert.equal(entityDef('creature:boss_colossus')?.boss, true);
  assert.equal(entityDef('creature:turret_sentry')?.speed, 0, 'turrets do not path');

  // Existing entities keep their original AI.
  assert.equal(entityDef('human:zombie_walker')?.behavior, 'hostile');
  assert.equal(entityDef('human:adventurer')?.behavior, 'wander');
  assert.equal(entityDef('human:robot_sentinel')?.behavior, 'ranged');

  // Every behavior has a readable label for the studio dropdown.
  ENTITY_DEFS.forEach((def) => assert.ok(AI_BEHAVIOR_LABELS[def.behavior], `${def.behavior} has no label`));
  assert.match(AI_BEHAVIOR_LABELS.turret, /Turret/);
  assert.match(AI_BEHAVIOR_LABELS.boss, /Boss/);

  // Preset keys are on the runtime map too.
  ENTITY_PRESETS.forEach((preset) => assert.equal(ENTITY_BY_KEY.get(preset.key)?.key, preset.key));

  console.log(`entity presets OK (${ENTITY_PRESETS.length} presets, ${ENTITY_DEFS.length} definitions)`);
}

void main();
