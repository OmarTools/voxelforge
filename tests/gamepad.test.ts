/**
 * Gamepad mapping oracle: standard-layout sticks, triggers and buttons become
 * the same actions the keyboard/mouse path uses.
 */
import assert from 'node:assert/strict';
import { PAD_DEADZONE, padStick, readGamepad } from '../src/engine/core/Gamepad';

const near = (actual: number, expected: number, message: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message} (${actual} != ${expected})`);

// Radial deadzone is exact and re-scales the remaining travel to 0..1.
assert.deepEqual(padStick(0, 0), { x: 0, y: 0 });
assert.deepEqual(padStick(PAD_DEADZONE * 0.9, 0), { x: 0, y: 0 });
near(padStick(0, -1).y, -1, 'full up stays full');
near(padStick(1, 0).x, 1, 'full right stays full');
const diagonal = padStick(1, 1);
near(Math.hypot(diagonal.x, diagonal.y), 1, 'full diagonal clamps to the unit circle');

const noPad = readGamepad(null);
assert.equal(noPad.connected, false);
assert.equal(noPad.active, false);
assert.equal(noPad.jump, false);

const neutral = readGamepad({ axes: [0, 0, 0, 0], buttons: [] });
assert.equal(neutral.connected, true);
assert.equal(neutral.active, false);
assert.equal(neutral.moveX, 0);
assert.equal(neutral.moveY, 0);
assert.equal(neutral.lookX, 0);

const moving = readGamepad({ axes: [0.75, -0.5, -0.25, 0.4], buttons: [] });
near(moving.moveX, padStick(0.75, -0.5).x, 'left stick x');
near(moving.moveY, padStick(0.75, -0.5).y, 'left stick y');
near(moving.lookX, padStick(-0.25, 0.4).x, 'right stick x');
near(moving.lookY, padStick(-0.25, 0.4).y, 'right stick y');
assert.equal(moving.active, true);

const b = (value = 1) => ({ pressed: value > 0.5, value });
const buttons = (overrides: Record<number, { pressed?: boolean; value?: number }>) => {
  const list = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  for (const [index, value] of Object.entries(overrides)) list[Number(index)] = value;
  return list;
};

const face = readGamepad({
  axes: [0, 0, 0, 0],
  buttons: buttons({ 0: b(), 2: b(), 3: b() }),
});
assert.equal(face.jump, true);
assert.equal(face.inventory, true);
assert.equal(face.pick, true);
assert.equal(face.place, false);

const shoulders = readGamepad({
  axes: [0, 0, 0, 0],
  buttons: buttons({ 4: b(), 5: b(), 8: b(), 9: b() }),
});
assert.equal(shoulders.prevSlot, true);
assert.equal(shoulders.nextSlot, true);
assert.equal(shoulders.camera, true);
assert.equal(shoulders.pause, true);

const triggers = readGamepad({
  axes: [0, 0, 0, 0],
  buttons: buttons({ 6: b(1), 7: b(0.7) }),
});
assert.equal(triggers.mine, true, 'left trigger mines');
assert.equal(triggers.place, true, 'right trigger places');

const analogFace = readGamepad({
  axes: [0, 0, 0, 0],
  buttons: buttons({ 0: { pressed: false, value: 0.75 }, 1: { pressed: false, value: 0.25 } }),
});
assert.equal(analogFace.jump, true, 'analog buttons count above the press threshold');
assert.equal(analogFace.place, false, 'analog buttons below the threshold stay off');

const dpad = readGamepad({ axes: [0, 0, 0, 0], buttons: buttons({ 12: b(), 13: b() }) });
assert.equal(dpad.prevSlot, true);
assert.equal(dpad.nextSlot, true);

const sparse = readGamepad({ axes: [Number.NaN], buttons: [] });
assert.equal(sparse.active, false, 'NaN axes are ignored');
assert.equal(sparse.connected, true);

console.log('gamepad mapping OK (deadzone, sticks, triggers, buttons)');
