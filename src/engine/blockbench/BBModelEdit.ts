/**
 * Editing helpers for Blockbench `.bbmodel` documents.
 *
 * The studio keeps models in the same JSON shape Blockbench uses, so a model
 * can be loaded, edited in the browser and exported without a lossy conversion.
 * Everything here is DOM-free (the blank texture is an embedded data URL) so
 * the round-trip can be tested in Node.
 */
import {
  parseAnimations,
  type BBAnimation,
  type BBAnimator,
  type BBBone,
  type BBElement,
  type BBModel,
  type Vec3Tuple,
} from './BBModel';

/** 32x32 checker texture embedded as a data URL, used by blank rigs. */
export const BLANK_TEXTURE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAO0lEQVR42mM4ceocVrRl2y6siFT1DKMWjFowBCyglkG41I9aMGrBULBgtKgYtWDUgtH6YNSCUQuAFgAAqY0IiPWqJ5UAAAAASUVORK5CYII=';

const TEXTURE_SIZE = 32;
const SLUG = /[^a-z0-9]+/gi;

function slug(value: string, fallback = 'model'): string {
  return value.trim().replace(SLUG, '_').replace(/^_+|_+$/g, '').toLowerCase() || fallback;
}

function round(value: number): number {
  return Math.round(Number(value) * 1000) / 1000;
}

let counter = 0;
function uid(prefix: string): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}`;
}

/** Six-face UV layout inside the blank 32x32 texture. */
function blankFaces(): Record<string, { uv: [number, number, number, number]; texture: number }> {
  return {
    up: { uv: [0, 0, 8, 8], texture: 0 },
    down: { uv: [8, 0, 16, 8], texture: 0 },
    north: { uv: [16, 0, 24, 8], texture: 0 },
    south: { uv: [24, 0, 32, 8], texture: 0 },
    east: { uv: [0, 8, 8, 16], texture: 0 },
    west: { uv: [8, 8, 16, 16], texture: 0 },
  };
}

/** A rig with a single root bone, no cubes and a paintable 32x32 texture. */
export function createBlankModel(name = 'Untitled Model'): BBModel {
  const id = slug(name);
  return {
    meta: { format_version: '4.10', model_format: 'free', box_uv: false },
    name,
    model_identifier: id,
    resolution: { width: TEXTURE_SIZE, height: TEXTURE_SIZE },
    elements: [],
    outliner: [{
      uuid: `bone_${id}_root`,
      name: 'root',
      origin: [0, 0, 0],
      rotation: [0, 0, 0],
      children: [],
      visibility: true,
    }],
    textures: [{
      name: `${id}_texture`,
      source: BLANK_TEXTURE,
      width: TEXTURE_SIZE,
      height: TEXTURE_SIZE,
      uv_width: TEXTURE_SIZE,
      uv_height: TEXTURE_SIZE,
    }],
    animations: [],
  };
}

/** A deep, JSON-safe copy of a model document. */
export function cloneModel(model: BBModel): BBModel {
  return JSON.parse(JSON.stringify(model)) as BBModel;
}

/** Assign stable ids so the outliner, animations and exporter agree. */
export function ensureIds(model: BBModel): BBModel {
  model.elements = Array.isArray(model.elements) ? model.elements : [];
  model.outliner = Array.isArray(model.outliner) ? model.outliner : [];
  model.textures = Array.isArray(model.textures) ? model.textures : [];
  model.animations = Array.isArray(model.animations) ? model.animations : [];
  const base = slug(model.name ?? 'model');
  model.elements.forEach((el, index) => {
    el.uuid = el.uuid || `el_${base}_${index}`;
    el.name = el.name || `cube_${index + 1}`;
    if (el.type !== 'mesh') {
      el.from = el.from ?? [0, 0, 0];
      el.to = el.to ?? [1, 1, 1];
    }
    el.inflate = Number(el.inflate ?? 0);
    el.visibility = el.visibility !== false;
    el.export = el.export !== false;
    el.faces = el.faces ?? {};
  });
  const seenBones = new Set<string>();
  const walk = (node: BBBone | string) => {
    if (!node || typeof node === 'string') return;
    if (!node.uuid || seenBones.has(node.uuid)) node.uuid = uid('bone');
    seenBones.add(node.uuid);
    node.name = node.name || 'bone';
    node.origin = node.origin ?? [0, 0, 0];
    node.children = Array.isArray(node.children) ? node.children : [];
    node.children.forEach(walk);
  };
  model.outliner.forEach(walk);
  (model.animations ?? []).forEach((anim, index) => {
    anim.name = anim.name || `clip_${index + 1}`;
    anim.uuid = anim.uuid || `anim_${base}_${index}`;
  });
  return model;
}

export function allBones(model: BBModel): BBBone[] {
  const bones: BBBone[] = [];
  const walk = (node: BBBone | string) => {
    if (!node || typeof node === 'string') return;
    bones.push(node);
    node.children.forEach(walk);
  };
  model.outliner?.forEach(walk);
  return bones;
}

export function findBone(model: BBModel, idOrName: string): BBBone | null {
  return allBones(model).find((bone) => bone.uuid === idOrName || bone.name === idOrName) ?? null;
}

export function findElement(model: BBModel, idOrName: string): BBElement | null {
  return model.elements?.find((el) => el.uuid === idOrName || el.name === idOrName) ?? null;
}

export function boneContaining(model: BBModel, element: BBElement): BBBone | null {
  const match = (child: string | BBBone): boolean => typeof child === 'string' && (child === element.uuid || child === element.name);
  for (const bone of allBones(model)) {
    if (bone.children.some(match)) return bone;
  }
  return null;
}

function uniqueBoneName(model: BBModel, wanted: string): string {
  const names = new Set(allBones(model).map((bone) => bone.name));
  if (!names.has(wanted)) return wanted;
  let index = 2;
  while (names.has(`${wanted}_${index}`)) index += 1;
  return `${wanted}_${index}`;
}

/** Add a bone, as a child of `parentId` or as a new root. */
export function addBone(model: BBModel, parentId?: string, wantedName = 'bone'): BBBone {
  const parent = parentId ? findBone(model, parentId) : null;
  const origin: Vec3Tuple = parent
    ? [parent.origin[0], parent.origin[1] + 8, parent.origin[2]]
    : [0, 0, 0];
  const bone: BBBone = {
    uuid: uid('bone'),
    name: uniqueBoneName(model, wantedName),
    origin,
    rotation: [0, 0, 0],
    children: [],
    visibility: true,
  };
  model.outliner = Array.isArray(model.outliner) ? model.outliner : [];
  if (parent) parent.children.push(bone);
  else model.outliner.push(bone);
  return bone;
}

function uniqueCubeName(model: BBModel, wanted: string): string {
  const names = new Set((model.elements ?? []).map((el) => el.name));
  if (!names.has(wanted)) return wanted;
  let index = 2;
  while (names.has(`${wanted}_${index}`)) index += 1;
  return `${wanted}_${index}`;
}

/**
 * Add a cube to a bone. Cubes are placed above the bone origin and offset in
 * a 9-unit grid when the bone already owns cubes, so they never overlap.
 */
export function addCube(model: BBModel, boneId?: string, wantedName = 'cube'): BBElement {
  ensureIds(model);
  let bone = boneId ? findBone(model, boneId) : null;
  if (!bone) bone = allBones(model)[0] ?? addBone(model, undefined, 'root');
  const used = bone.children.filter((child) => typeof child === 'string').length;
  const offsetX = (used % 4) * 9;
  const offsetZ = Math.floor(used / 4) * 9;
  const [ox, oy, oz] = bone.origin;
  const element: BBElement = {
    uuid: uid('el'),
    name: uniqueCubeName(model, wantedName),
    type: 'cube',
    from: [ox - 4 + offsetX, oy, oz - 4 + offsetZ],
    to: [ox + 4 + offsetX, oy + 8, oz + 4 + offsetZ],
    origin: [ox, oy, oz],
    rotation: [0, 0, 0],
    inflate: 0,
    faces: blankFaces(),
    visibility: true,
    export: true,
  };
  model.elements!.push(element);
  bone.children.push(element.uuid!);
  return element;
}

/** Deep-copy a cube, offsetting it so the copy is visible. */
export function duplicateCube(model: BBModel, id: string): BBElement | null {
  const source = findElement(model, id);
  if (!source) return null;
  const copy = JSON.parse(JSON.stringify(source)) as BBElement;
  copy.uuid = uid('el');
  copy.name = uniqueCubeName(model, `${source.name ?? 'cube'}_copy`);
  copy.from = [source.from[0] + 9, source.from[1], source.from[2]];
  copy.to = [source.to[0] + 9, source.to[1], source.to[2]];
  if (copy.origin) copy.origin = [copy.origin[0] + 9, copy.origin[1], copy.origin[2]];
  model.elements!.push(copy);
  const bone = boneContaining(model, source);
  if (bone) bone.children.push(copy.uuid!);
  else model.outliner!.push(copy.uuid!);
  return copy;
}

export function removeCube(model: BBModel, id: string): boolean {
  const element = findElement(model, id);
  if (!element) return false;
  model.elements = (model.elements ?? []).filter((el) => el !== element);
  const strip = (node: BBBone | string) => {
    if (typeof node === 'string') return;
    node.children = node.children.filter((child) => child !== element.uuid && child !== element.name);
    node.children.forEach(strip);
  };
  (model.outliner ?? []).forEach(strip);
  return true;
}

/** Named clip with a visible 1 s nod on the rig's first bone. */
export function addAnimationClip(model: BBModel, wantedName = 'clip'): BBAnimation {
  ensureIds(model);
  const names = new Set((model.animations ?? []).map((anim) => anim.name));
  let name = wantedName;
  let index = 2;
  while (names.has(name)) {
    name = `${wantedName}_${index}`;
    index += 1;
  }
  const bone = allBones(model)[0];
  const animators: Record<string, BBAnimator> = {};
  if (bone) {
    animators[bone.name] = {
      name: bone.name,
      type: 'bone',
      rotation: {
        '0': [0, 0, 0],
        '0.5': [12, 0, 0],
        '1': [0, 0, 0],
      },
    };
  }
  const animation: BBAnimation = {
    uuid: uid('anim'),
    name,
    loop: 'loop',
    length: 1,
    animators,
  };
  model.animations = Array.isArray(model.animations) ? model.animations : [];
  model.animations.push(animation);
  return animation;
}

// ---------------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------------

function normalizeBone(
  node: BBBone,
  elementIds: Map<string, string>,
  seen: Set<string>,
  depth = 0,
): BBBone | null {
  if (!node || typeof node !== 'object') return null;
  const uuid = node.uuid || uid('bone');
  if (seen.has(uuid)) return null;
  seen.add(uuid);
  const children: Array<string | BBBone> = [];
  for (const child of node.children ?? []) {
    if (typeof child === 'string') {
      const id = elementIds.get(child);
      if (id && !children.includes(id)) children.push(id);
    } else {
      const bone = normalizeBone(child, elementIds, seen, depth + 1);
      if (bone) children.push(bone);
    }
  }
  return {
    uuid,
    name: node.name || `bone_${depth + 1}`,
    origin: [round(node.origin?.[0] ?? 0), round(node.origin?.[1] ?? 0), round(node.origin?.[2] ?? 0)],
    rotation: [round(node.rotation?.[0] ?? 0), round(node.rotation?.[1] ?? 0), round(node.rotation?.[2] ?? 0)],
    children,
    ...(node.visibility === false ? { visibility: false } : {}),
  };
}

function normalizeElement(el: BBElement, fallbackName: string): BBElement {
  if (el.type === 'mesh') {
    return {
      ...el,
      uuid: el.uuid ?? uid('el'),
      name: el.name || fallbackName,
      type: 'mesh',
      faces: el.faces ?? {},
      vertices: el.vertices ?? {},
      visibility: el.visibility !== false,
      export: el.export !== false,
    };
  }
  const faces: BBElement['faces'] = {};
  for (const [key, face] of Object.entries(el.faces ?? {})) {
    if (!face) continue;
    const uv = Array.isArray(face.uv) && face.uv.length >= 4
      ? face.uv.slice(0, 4).map((v) => round(Number(v))) as [number, number, number, number]
      : [0, 0, 8, 8];
    faces[key] = {
      uv,
      texture: Math.max(0, Math.round(Number(face.texture ?? 0))),
      ...(face.rotation ? { rotation: round(Number(face.rotation)) } : {}),
      ...(face.cullface ? { cullface: face.cullface } : {}),
      ...(face.tint !== undefined ? { tint: Number(face.tint) } : {}),
      ...(face.mirror ? { mirror: true } : {}),
    };
  }
  return {
    uuid: el.uuid ?? uid('el'),
    name: el.name || fallbackName,
    type: 'cube',
    from: [round(el.from?.[0] ?? 0), round(el.from?.[1] ?? 0), round(el.from?.[2] ?? 0)],
    to: [round(el.to?.[0] ?? 1), round(el.to?.[1] ?? 1), round(el.to?.[2] ?? 1)],
    origin: [round(el.origin?.[0] ?? 0), round(el.origin?.[1] ?? 0), round(el.origin?.[2] ?? 0)],
    rotation: [round(el.rotation?.[0] ?? 0), round(el.rotation?.[1] ?? 0), round(el.rotation?.[2] ?? 0)],
    inflate: round(Number(el.inflate ?? 0)),
    faces,
    visibility: el.visibility !== false,
    export: el.export !== false,
    ...(el.box_uv !== undefined ? { box_uv: el.box_uv } : {}),
    ...(el.uv_offset ? { uv_offset: [round(Number(el.uv_offset[0] ?? 0)), round(Number(el.uv_offset[1] ?? 0))] as [number, number] } : {}),
    ...(el.mirror_uv ? { mirror_uv: true } : {}),
  };
}

function channelMap(points: Array<{ t: number; value: Vec3Tuple }> | undefined): Record<string, Vec3Tuple> | null {
  if (!points?.length) return null;
  const out: Record<string, Vec3Tuple> = {};
  for (const point of points) {
    out[String(round(point.t))] = [round(point.value[0]), round(point.value[1]), round(point.value[2])];
  }
  return out;
}

/**
 * Produce a canonical Blockbench document. Bones keep their hierarchy, cubes
 * keep their UVs, and animation channels are written as Blockbench keyframe
 * maps keyed by bone name (with `name` for readers that key by UUID).
 */
export function exportBBModel(source: BBModel): BBModel {
  const model = cloneModel(source);
  const base = slug(model.name ?? 'model');
  model.meta = {
    format_version: '4.10',
    model_format: 'free',
    box_uv: false,
    ...(model.meta ?? {}),
  };
  model.name = model.name || 'Untitled Model';
  model.model_identifier = model.model_identifier || base;
  const width = Math.max(1, Number(model.resolution?.width ?? TEXTURE_SIZE));
  const height = Math.max(1, Number(model.resolution?.height ?? TEXTURE_SIZE));
  model.resolution = { width, height };

  const textures = (model.textures ?? []).filter((tex) => tex && typeof tex === 'object');
  if (!textures.length) textures.push({ name: `${base}_texture`, source: BLANK_TEXTURE });
  model.textures = textures.map((tex, index) => {
    const w = Math.max(1, Number(tex.uv_width ?? tex.width ?? width));
    const h = Math.max(1, Number(tex.uv_height ?? tex.height ?? height));
    return {
      ...tex,
      name: tex.name || `${base}_texture_${index + 1}`,
      width: w,
      height: h,
      uv_width: w,
      uv_height: h,
      ...(tex.source ? { source: tex.source } : {}),
    };
  });

  const elements = (model.elements ?? []).map((el, index) => normalizeElement(el, `cube_${index + 1}`));
  const elementIds = new Map<string, string>();
  for (let i = 0; i < elements.length; i++) {
    const original = model.elements![i];
    elementIds.set(elements[i].uuid!, elements[i].uuid!);
    if (original.uuid) elementIds.set(original.uuid, elements[i].uuid!);
    if (original.name) elementIds.set(original.name, elements[i].uuid!);
    elementIds.set(elements[i].name!, elements[i].uuid!);
  }
  model.elements = elements;

  const seen = new Set<string>();
  const outliner: Array<string | BBBone> = [];
  for (const node of model.outliner ?? []) {
    if (typeof node === 'string') {
      const id = elementIds.get(node);
      if (id) outliner.push(id);
    } else {
      const bone = normalizeBone(node, elementIds, seen);
      if (bone) outliner.push(bone);
    }
  }

  // Elements that were never attached to a bone still belong in the document.
  const attached = new Set<string>();
  const collect = (node: string | BBBone) => {
    if (typeof node === 'string') attached.add(node);
    else node.children.forEach(collect);
  };
  outliner.forEach(collect);
  const orphans = elements.map((el) => el.uuid!).filter((id) => !attached.has(id));
  if (orphans.length) {
    const firstBone = outliner.find((node): node is BBBone => typeof node === 'object');
    if (firstBone) firstBone.children.push(...orphans);
    else outliner.push(...orphans);
  }
  model.outliner = outliner;

  const bones = allBones(model);
  const byName = new Map(bones.map((bone) => [bone.name.toLowerCase(), bone]));
  const animations: BBAnimation[] = [];
  let animationIndex = 0;
  for (const parsed of parseAnimations(model)) {
    const animators: Record<string, BBAnimator> = {};
    for (const [key, channel] of parsed.channels) {
      const bone = bones.find((entry) => entry.uuid === key || entry.name === key)
        ?? byName.get(key.toLowerCase());
      const animator: BBAnimator = {
        name: bone?.name ?? key,
        type: 'bone',
      };
      const rotation = channelMap(channel.rotation);
      const position = channelMap(channel.position);
      const scale = channelMap(channel.scale);
      if (rotation) animator.rotation = rotation;
      if (position) animator.position = position;
      if (scale) animator.scale = scale;
      animators[bone?.name ?? key] = animator;
    }
    let length = round(parsed.length);
    for (const animator of Object.values(animators)) {
      for (const channel of [animator.rotation, animator.position, animator.scale]) {
        if (!channel || Array.isArray(channel)) continue;
        for (const time of Object.keys(channel as Record<string, Vec3Tuple>)) {
          length = Math.max(length, Number(time) || 0);
        }
      }
    }
    animations.push({
      uuid: `anim_${base}_${animationIndex}_${slug(parsed.name, 'clip')}`,
      name: parsed.name,
      loop: parsed.loop,
      length: Math.max(0.001, length),
      animators,
    });
    animationIndex += 1;
  }
  model.animations = animations;
  return model;
}

export interface OutlinerNode {
  kind: 'bone' | 'cube';
  id: string;
  name: string;
  depth: number;
  bone?: BBBone;
  element?: BBElement;
  children: OutlinerNode[];
}

/** Bone → cube tree for the outliner UI. */
export function outlinerTree(model: BBModel): OutlinerNode[] {
  const elements = model.elements ?? [];
  const byId = new Map<string, BBElement>();
  for (const el of elements) {
    if (el.uuid) byId.set(el.uuid, el);
    if (el.name) byId.set(el.name, el);
  }
  const walk = (child: string | BBBone, depth: number): OutlinerNode | null => {
    if (typeof child === 'string') {
      const el = byId.get(child);
      if (!el) return null;
      return {
        kind: 'cube',
        id: el.uuid ?? el.name ?? child,
        name: el.name ?? 'cube',
        depth,
        element: el,
        children: [],
      };
    }
    if (!child || typeof child !== 'object') return null;
    const children: OutlinerNode[] = [];
    for (const nested of child.children ?? []) {
      const node = walk(nested, depth + 1);
      if (node) children.push(node);
    }
    return {
      kind: 'bone',
      id: child.uuid ?? child.name,
      name: child.name,
      depth,
      bone: child,
      children,
    };
  };
  const roots: OutlinerNode[] = [];
  for (const node of model.outliner ?? []) {
    const entry = walk(node, 0);
    if (entry) roots.push(entry);
  }
  return roots;
}

export function modelStats(model: BBModel): { bones: number; cubes: number; clips: number; textures: number } {
  return {
    bones: allBones(model).length,
    cubes: model.elements?.length ?? 0,
    clips: model.animations?.length ?? 0,
    textures: model.textures?.length ?? 0,
  };
}
