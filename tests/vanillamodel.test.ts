/**
 * Vanilla model import oracle: Java block/item JSON and Bedrock geometry both
 * become canonical `.bbmodel` documents without fetching Mojang textures.
 */
import assert from 'node:assert/strict';
import { parseBBModel, type BBBone, type BBModel } from '../src/engine/blockbench/BBModel';
import { modelStats } from '../src/engine/blockbench/BBModelEdit';
import { convertVanillaModel, detectVanillaModel } from '../src/engine/blockbench/VanillaModel';

const throws = (fn: () => unknown, pattern: RegExp) => {
  assert.throws(fn, (error: unknown) => error instanceof Error && pattern.test(error.message));
};

const rootBone = (model: BBModel): BBBone => {
  const root = model.outliner?.[0];
  assert.ok(root && typeof root === 'object', 'converted models have a root bone');
  return root;
};

const childBone = (bone: BBBone, name: string): BBBone => {
  const child = bone.children.find((entry): entry is BBBone => typeof entry === 'object' && entry.name === name);
  assert.ok(child, `${name} survives the hierarchy`);
  return child;
};

// ------------------------------------------------------------------- Java

const java = {
  format_version: '1.12.0',
  textures: { '0': 'block/stone', particle: 'block/stone', '1': 'block/dirt' },
  elements: [
    {
      name: 'body',
      from: [0, 0, 0],
      to: [4, 6, 8],
      rotation: { origin: [2, 3, 4], axis: 'Y', angle: 45 },
      faces: {
        north: { uv: [1, 2, 3, 4], texture: '#1', rotation: 90, cullface: 'north', tintindex: 2 },
        up: { uv: [0, 0, 4, 8], texture: 'block/stone' },
      },
    },
    {
      name: 'plain',
      from: [8, 0, 0],
      to: [12, 2, 4],
      inflate: -0.5,
    },
  ],
};

const javaConversion = convertVanillaModel(java, 'Stone Golem');
assert.equal(javaConversion.kind, 'java');
const convertedJava = javaConversion.model;
assert.equal(convertedJava.name, 'Stone Golem');
assert.equal(convertedJava.model_identifier, 'stone_golem');
assert.equal(convertedJava.meta?.source_format, 'java');
assert.deepEqual(convertedJava.resolution, { width: 16, height: 16 });
assert.equal(convertedJava.textures?.length, 2, 'the particle entry is not a cube texture');
assert.equal(convertedJava.textures?.[0]?.name, 'block/stone');
assert.equal(convertedJava.textures?.[1]?.name, 'block/dirt');
assert.equal(convertedJava.animations?.length, 0);

assert.equal(convertedJava.elements?.length, 2);
const bodyCube = convertedJava.elements!.find((el) => el.name === 'body');
assert.ok(bodyCube);
assert.deepEqual(bodyCube!.from, [0, 0, 0]);
assert.deepEqual(bodyCube!.to, [4, 6, 8]);
assert.deepEqual(bodyCube!.origin, [2, 3, 4]);
assert.deepEqual(bodyCube!.rotation, [0, 45, 0], 'a Java axis/angle rotation becomes a Euler tuple');
assert.deepEqual(Object.keys(bodyCube!.faces ?? {}).sort(), ['north', 'up'], 'missing Java faces stay missing');
assert.deepEqual(bodyCube!.faces?.north?.uv, [1, 2, 3, 4]);
assert.equal(bodyCube!.faces?.north?.texture, 1, 'named textures resolve to their slot');
assert.equal(bodyCube!.faces?.north?.rotation, 90);
assert.equal(bodyCube!.faces?.north?.cullface, 'north');
assert.equal(bodyCube!.faces?.north?.tint, 2);
assert.equal(bodyCube!.faces?.up?.texture, 0, 'a texture path resolves to its slot too');
assert.deepEqual(bodyCube!.faces?.up?.uv, [0, 0, 4, 8]);

const plainCube = convertedJava.elements!.find((el) => el.name === 'plain');
assert.ok(plainCube);
assert.equal(plainCube!.inflate, 0, 'negative inflate is clamped to zero');
assert.deepEqual(plainCube!.faces?.north?.uv, [0, 0, 4, 2]);
assert.deepEqual(plainCube!.faces?.east?.uv, [0, 0, 4, 2]);
assert.deepEqual(plainCube!.faces?.up?.uv, [0, 0, 4, 4], 'up/down span x and z');
assert.equal(plainCube!.faces?.up?.texture, 0);

const javaRoot = rootBone(convertedJava);
assert.equal(javaRoot.name, 'model_root');
assert.deepEqual(javaRoot.children, ['cube_0', 'cube_1'], 'all cubes are parented to the root');
assert.deepEqual(modelStats(convertedJava), { bones: 1, cubes: 2, clips: 0, textures: 2 });

// Direct rotation arrays keep the model origin at zero.
const direct = convertVanillaModel({
  elements: [{ from: [0, 0, 0], to: [2, 2, 2], rotation: [0, 90, 0] }],
  textures: {},
});
assert.deepEqual(direct.model.elements?.[0]?.origin, [0, 0, 0]);
assert.deepEqual(direct.model.elements?.[0]?.rotation, [0, 90, 0]);

// A Java model can be detected through its display block alone.
const displayOnly = { elements: [{ from: [0, 0, 0], to: [1, 1, 1], faces: { north: { uv: [0, 0, 1, 1], texture: '#0' } } }], display: {} };
assert.equal(detectVanillaModel(displayOnly), 'java');
const displayCube = convertVanillaModel(displayOnly).model.elements?.[0];
assert.equal(displayCube?.faces?.north?.texture, 0, 'a missing texture reference falls back to the placeholder slot');
assert.equal(detectVanillaModel(convertedJava), null, 'converted output is a plain .bbmodel');

// The caps keep hostile files finite.
const huge = {
  textures: {},
  elements: Array.from({ length: 2050 }, (_, index) => ({
    from: [index, 0, 0],
    to: [index + 1, 1, 1],
  })),
};
const capped = convertVanillaModel(huge).model;
assert.equal(capped.elements?.length, 2048, 'cube count is capped');

const clamped = convertVanillaModel({
  elements: [{ from: [-99999, 0, 0], to: [99999, 1, 1] }],
  textures: {},
}).model.elements?.[0];
assert.equal(clamped?.from[0], -16384);
assert.equal(clamped?.to[0], 16384);

// ----------------------------------------------------------------- Bedrock

const bedrock = {
  format_version: '1.12.0',
  'minecraft:geometry': [{
    description: { identifier: 'geometry.test', texture_width: 64, texture_height: 32 },
    bones: [
      {
        name: 'body',
        pivot: [0, 0, 0],
        rotation: [0, 10, 0],
        cubes: [{ origin: [-4, 0, -4], size: [8, 8, 8], uv: [0, 0] }],
      },
      {
        name: 'head',
        parent: 'body',
        pivot: [0, 8, 0],
        cubes: [{
          origin: [-2, 8, -2],
          size: [4, 4, 4],
          pivot: [0, 10, 0],
          rotation: [0, 45, 0],
          uv: {
            south: { uv: [10, 4], uv_size: [4, 4], uv_rotation: 90 },
            up: { uv: [18, 4], uv_size: [4, 4] },
            down: { uv: [2, 2] },
          },
        }],
      },
      {
        name: 'arm',
        parent: 'missing',
        pivot: [5, 4, 0],
        cubes: [{ origin: [4, 2, -1], size: [2, 6, 2], uv: [32, 0] }],
      },
      { name: 'camera_anchor', pivot: [0, 20, 0] },
    ],
  }],
};

const bedrockConversion = convertVanillaModel(bedrock, 'Test Mob');
assert.equal(bedrockConversion.kind, 'bedrock');
const convertedBedrock = bedrockConversion.model;
assert.equal(convertedBedrock.name, 'Test Mob');
assert.equal(convertedBedrock.meta?.source_format, 'bedrock');
assert.deepEqual(convertedBedrock.resolution, { width: 64, height: 32 });
assert.equal(convertedBedrock.textures?.length, 1);
assert.equal(convertedBedrock.textures?.[0]?.width, 64);
assert.equal(convertedBedrock.textures?.[0]?.height, 32);

assert.equal(convertedBedrock.elements?.length, 3);
const bodyBedrock = convertedBedrock.elements!.find((el) => el.uuid === 'cube_0');
assert.ok(bodyBedrock);
assert.deepEqual(bodyBedrock!.from, [-4, 0, -4]);
assert.deepEqual(bodyBedrock!.to, [4, 8, 4], 'origin plus size gives the far corner');
assert.deepEqual(bodyBedrock!.faces?.east?.uv, [0, 8, 8, 16]);
assert.deepEqual(bodyBedrock!.faces?.north?.uv, [8, 8, 16, 16]);
assert.deepEqual(bodyBedrock!.faces?.west?.uv, [16, 8, 24, 16]);
assert.deepEqual(bodyBedrock!.faces?.south?.uv, [24, 8, 32, 16]);
assert.deepEqual(bodyBedrock!.faces?.up?.uv, [8, 0, 16, 8]);
assert.deepEqual(bodyBedrock!.faces?.down?.uv, [16, 0, 24, 8]);

const headCube = convertedBedrock.elements!.find((el) => el.uuid === 'cube_1');
assert.ok(headCube);
assert.deepEqual(headCube!.origin, [0, 10, 0], 'the cube pivot drives rotation');
assert.deepEqual(headCube!.rotation, [0, 45, 0]);
assert.deepEqual(headCube!.faces?.south?.uv, [10, 4, 14, 8]);
assert.equal(headCube!.faces?.south?.rotation, 90);
assert.deepEqual(headCube!.faces?.up?.uv, [18, 4, 22, 8]);
assert.deepEqual(headCube!.faces?.down?.uv, [2, 2, 6, 6], 'uv_size falls back to the face size');
assert.deepEqual(Object.keys(headCube!.faces ?? {}).sort(), ['down', 'south', 'up']);

const armCube = convertedBedrock.elements!.find((el) => el.uuid === 'cube_2');
assert.ok(armCube);
assert.deepEqual(armCube!.faces?.east?.uv, [32, 2, 34, 8]);
assert.deepEqual(armCube!.faces?.north?.uv, [34, 2, 36, 8]);
assert.deepEqual(armCube!.faces?.west?.uv, [36, 2, 38, 8]);
assert.deepEqual(armCube!.faces?.south?.uv, [38, 2, 40, 8]);
assert.deepEqual(armCube!.faces?.up?.uv, [34, 0, 36, 2]);
assert.deepEqual(armCube!.faces?.down?.uv, [36, 0, 38, 2]);

const bedrockRoot = rootBone(convertedBedrock);
assert.equal(bedrockRoot.name, 'model_root');
assert.deepEqual(
  bedrockRoot.children.map((child) => (typeof child === 'object' ? child.name : child)),
  ['body', 'arm', 'camera_anchor'],
  'unparented bones and bones with a missing parent sit under the root',
);
const bodyBone = childBone(bedrockRoot, 'body');
assert.deepEqual(bodyBone.origin, [0, 0, 0]);
assert.deepEqual(bodyBone.rotation, [0, 10, 0]);
assert.equal(bodyBone.children.length, 2, 'the head bone and the body cube');
assert.equal(bodyBone.children[1], 'cube_0');
const headBone = childBone(bodyBone, 'head');
assert.deepEqual(headBone.origin, [0, 8, 0]);
assert.deepEqual(headBone.children, ['cube_1']);
assert.deepEqual(modelStats(convertedBedrock), { bones: 5, cubes: 3, clips: 0, textures: 1 });

// Geometry can also be a single object, and texture height defaults to 16.
const objectGeometry = convertVanillaModel({
  'minecraft:geometry': {
    description: { texture_width: 32 },
    bones: [{ name: 'solo', cubes: [{ origin: [0, 0, 0], size: [1, 1, 1] }] }],
  },
}).model;
assert.deepEqual(objectGeometry.resolution, { width: 32, height: 16 });
assert.equal(objectGeometry.elements?.length, 1);
assert.deepEqual(objectGeometry.elements?.[0]?.to, [1, 1, 1]);

// Parent cycles must not recurse; one edge is dropped and both bones stay visible.
const cycle = convertVanillaModel({
  'minecraft:geometry': [{
    bones: [
      { name: 'a', parent: 'b', cubes: [{ origin: [0, 0, 0], size: [1, 1, 1] }] },
      { name: 'b', parent: 'a' },
    ],
  }],
}).model;
const cycleRoot = rootBone(cycle);
assert.equal(cycleRoot.children.length, 2, 'both sides of the cycle become root children');
assert.deepEqual(
  cycleRoot.children.map((child) => (typeof child === 'object' ? child.name : child)),
  ['a', 'b'],
);
assert.equal(modelStats(cycle).bones, 3);

// ---------------------------------------------------------------- errors

assert.equal(detectVanillaModel(null), null);
assert.equal(detectVanillaModel({ elements: [], outliner: [] }), null, 'plain .bbmodel output is not vanilla');

throws(() => convertVanillaModel({ elements: [], textures: {} }), /This Java model has no elements\./);
throws(() => convertVanillaModel({ elements: [{ name: 'bad' }], textures: {} }), /This Java model has no usable cubes\./);
throws(() => convertVanillaModel({ 'minecraft:geometry': null }), /This Bedrock file has no minecraft:geometry section\./);
throws(
  () => convertVanillaModel({ 'minecraft:geometry': [{ description: { texture_width: 16, texture_height: 16 } }] }),
  /This Bedrock geometry has no bones or cubes\./,
);
throws(
  () => convertVanillaModel({ 'minecraft:geometry': [{ bones: [{ name: 'body' }] }] }),
  /This Bedrock geometry has no cubes\./,
);
throws(() => convertVanillaModel({ hello: 'world' }), /Unsupported model format/);
throws(() => convertVanillaModel('nope'), /Unsupported model format/);

// A converted document loads through the normal parser and survives JSON.
const roundTrip = parseBBModel(JSON.parse(JSON.stringify(convertedBedrock)));
assert.equal(roundTrip.name, 'Test Mob');
assert.equal(roundTrip.elements?.length, 3);
assert.equal(roundTrip.outliner?.length, 1);
assert.equal(roundTrip.meta?.source_format, 'bedrock');

console.log('vanilla model import OK (Java faces/rotations, Bedrock bones/UVs, caps and errors)');
