import assert from 'node:assert/strict';
import { boxFaceUVRects, parseBBModel, parseAnimations, type BBElement, type BBModel } from '../src/engine/blockbench/BBModel';
import {
  BLANK_TEXTURE,
  addAnimationClip,
  addBone,
  addCube,
  createBlankModel,
  duplicateCube,
  exportBBModel,
  modelStats,
  outlinerTree,
  removeCube,
} from '../src/engine/blockbench/BBModelEdit';

// A blank rig is a bone, a paintable texture and no cubes.
const blank = createBlankModel('Round Trip');
assert.equal(blank.elements?.length, 0);
assert.equal(blank.outliner?.length, 1);
assert.match(String(blank.textures?.[0]?.source), /^data:image\/png;base64,/);
assert.notEqual(blank.textures?.[0]?.source, undefined);
assert.equal(BLANK_TEXTURE, blank.textures?.[0]?.source);

// Build a two-bone rig with cubes, a duplicate and a clip.
const body = String((blank.outliner?.[0] as { name?: string })?.name);
const head = addBone(blank, String((blank.outliner?.[0] as { uuid?: string })?.uuid), 'head');
const bodyCube = addCube(blank, body, 'torso');
const headCube = addCube(blank, head.uuid, 'head_cube');
assert.deepEqual(head.origin, [0, 8, 0], 'child bones start one cube above the parent');
assert.equal(blank.elements?.length, 2);
assert.deepEqual(bodyCube.from, [-4, 0, -4]);
assert.deepEqual(bodyCube.to, [4, 8, 4]);
assert.deepEqual(headCube.from, [-4, 8, -4]);

const copy = duplicateCube(blank, headCube.uuid!);
assert.ok(copy);
assert.equal(blank.elements?.length, 3);
assert.equal(copy!.from[0], headCube.from[0] + 9);

const clip = addAnimationClip(blank, 'wave');
assert.equal(clip.length, 1);
assert.equal(clip.loop, 'loop');
assert.equal(blank.animations?.length, 1);

const stats = modelStats(blank);
assert.deepEqual(stats, { bones: 2, cubes: 3, clips: 1, textures: 1 });

const tree = outlinerTree(blank);
assert.equal(tree.length, 1);
assert.equal(tree[0].kind, 'bone');
assert.equal(tree[0].children.length, 2, 'the torso cube and the head bone');
assert.equal(tree[0].children.filter((node) => node.kind === 'bone').length, 1);

// Serializer: round-trip through parseBBModel without losing bones, UVs or clips.
const exported = exportBBModel(blank);
assert.deepEqual(blank.elements?.length, 3, 'export must not mutate the working model');
const reparsed = parseBBModel(JSON.parse(JSON.stringify(exported)));
assert.equal(reparsed.name, 'Round Trip');
assert.equal(reparsed.elements?.length, 3);
assert.equal(reparsed.outliner?.length, 1);

const exportedHead = reparsed.elements?.find((el) => el.name === 'head_cube');
assert.ok(exportedHead, 'head cube survives the round trip');
assert.deepEqual(exportedHead!.from, [-4, 8, -4]);
assert.deepEqual(exportedHead!.to, [4, 16, 4]);
assert.deepEqual(exportedHead!.faces?.up?.uv, [0, 0, 8, 8]);
assert.deepEqual(exportedHead!.faces?.west?.uv, [8, 8, 16, 16]);
assert.equal(exportedHead!.faces?.up?.texture, 0);

const reparsedBones = outlinerTree(reparsed);
assert.equal(reparsedBones[0].name, 'root');
const headNode = reparsedBones[0].children.find((node) => node.name === 'head');
assert.ok(headNode, 'child bone survives the round trip');
assert.deepEqual(headNode!.bone?.origin, [0, 8, 0]);
assert.equal(headNode!.children.length, 2, 'both head cubes stay under the head bone');

const parsedClips = parseAnimations(reparsed);
assert.equal(parsedClips.length, 1);
assert.equal(parsedClips[0].name, 'wave');
assert.equal(parsedClips[0].length, 1);
assert.equal(parsedClips[0].loop, 'loop');
const channel = parsedClips[0].channels.get('root');
assert.ok(channel?.rotation, 'the clip keeps its rotation channel');
assert.deepEqual(channel!.rotation!.map((point) => point.t), [0, 0.5, 1]);
assert.deepEqual(channel!.rotation!.map((point) => point.value[0]), [0, 12, 0]);

// Deleting a cube removes it from the tree and the element list.
assert.equal(removeCube(blank, copy!.uuid!), true);
assert.equal(blank.elements?.length, 2);
assert.equal(outlinerTree(blank)[0].children.length, 2);
assert.equal(removeCube(blank, 'missing'), false);

// Newer Blockbench files keep the time on the keyframe, not the data point.
const keyframed: BBModel = {
  name: 'Keyframe Timing',
  elements: [{ uuid: 'cube1', name: 'cube1', from: [0, 0, 0], to: [4, 4, 4] }],
  outliner: [{
    uuid: 'bone1',
    name: 'body',
    origin: [0, 0, 0],
    children: ['cube1'],
  }],
  animations: [{
    name: 'nod',
    length: 1,
    animators: {
      body: {
        name: 'body',
        type: 'bone',
        keyframes: [
          { channel: 'rotation', time: 0, data_points: [{ x: 0, y: 0, z: 0 }] },
          { channel: 'rotation', time: 0.75, data_points: [{ x: 20, y: 0, z: 0 }] },
        ],
      },
    },
  }],
};
const timed = parseAnimations(parseBBModel(keyframed));
assert.deepEqual(timed[0].channels.get('body')?.rotation?.map((p) => p.t), [0, 0.75]);

// The serializer normalizes an imported clip to keyframe maps that load again.
const normalized = exportBBModel(keyframed);
const normalizedAnimator = normalized.animations?.[0]?.animators?.body;
assert.ok(normalizedAnimator);
const normalizedRotation = normalizedAnimator!.rotation as Record<string, [number, number, number]>;
assert.deepEqual(normalizedRotation['0'], [0, 0, 0]);
assert.deepEqual(normalizedRotation['0.75'], [20, 0, 0]);

// Box UV: the standard Blockbench unwrap for a 4 x 6 x 2 cube at the origin.
const boxCube: BBElement = {
  uuid: 'box_cube',
  name: 'box_cube',
  type: 'cube',
  from: [0, 0, 0],
  to: [4, 6, 2],
  uv_offset: [0, 0],
  faces: {},
};
const boxRects = boxFaceUVRects(boxCube);
assert.deepEqual(boxRects.east, [0, 2, 2, 8]);
assert.deepEqual(boxRects.north, [2, 2, 6, 8]);
assert.deepEqual(boxRects.west, [6, 2, 8, 8]);
assert.deepEqual(boxRects.south, [8, 2, 12, 8]);
assert.deepEqual(boxRects.up, [2, 0, 6, 2]);
assert.deepEqual(boxRects.down, [6, 2, 10, 0]);

const mirroredRects = boxFaceUVRects({ ...boxCube, mirror_uv: true });
assert.deepEqual(mirroredRects.east, [8, 2, 6, 8], 'east samples the flipped west rectangle');
assert.deepEqual(mirroredRects.west, [2, 2, 0, 8]);
assert.deepEqual(mirroredRects.north, [6, 2, 2, 8]);
assert.deepEqual(mirroredRects.south, [12, 2, 8, 8]);
assert.deepEqual(mirroredRects.up, [6, 0, 2, 2]);
assert.deepEqual(mirroredRects.down, [10, 2, 6, 0]);

// A box-UV model does not need per-face UV rectangles at all.
const boxModel: BBModel = {
  meta: { box_uv: true },
  name: 'Box UV',
  elements: [boxCube],
  outliner: ['box_cube'],
  textures: [{ width: 16, height: 16 }],
};
const parsedBox = parseBBModel(JSON.parse(JSON.stringify(boxModel)));
assert.deepEqual(parsedBox.elements?.[0].uv_offset, [0, 0]);
assert.equal(parsedBox.meta?.box_uv, true);

// Free-form mesh elements keep their vertices, per-vertex UVs and topology.
const mesh: BBElement = {
  uuid: 'mesh1',
  name: 'mesh1',
  type: 'mesh',
  from: [0, 0, 0],
  to: [0, 0, 0],
  vertices: {
    a: [0, 0, 0],
    b: [8, 0, 0],
    c: [8, 0, 8],
    d: [0, 0, 8],
  },
  faces: {
    up: {
      vertices: ['a', 'b', 'c', 'd'],
      uv: { a: [0, 0], b: [8, 0], c: [8, 8], d: [0, 8] },
      texture: 0,
    },
  },
};
const meshModel: BBModel = {
  name: 'Mesh',
  elements: [mesh],
  outliner: ['mesh1'],
  textures: [{ width: 16, height: 16 }],
};
const parsedMesh = parseBBModel(JSON.parse(JSON.stringify(meshModel)));
const parsedMeshEl = parsedMesh.elements?.[0];
assert.equal(parsedMeshEl?.type, 'mesh');
assert.deepEqual(parsedMeshEl?.vertices?.b, [8, 0, 0]);
assert.deepEqual(parsedMeshEl?.faces?.up?.vertices, ['a', 'b', 'c', 'd']);

const exportedMesh = exportBBModel(parsedMesh);
const exportedMeshEl = exportedMesh.elements?.[0];
assert.equal(exportedMeshEl?.type, 'mesh');
assert.deepEqual(exportedMeshEl?.vertices?.c, [8, 0, 8]);
assert.deepEqual(exportedMeshEl?.faces?.up?.uv, { a: [0, 0], b: [8, 0], c: [8, 8], d: [0, 8] });

console.log('bbmodel workbench OK (blank rig, cubes, bones, UVs, box/mirror UVs, meshes and clips round-trip)');
