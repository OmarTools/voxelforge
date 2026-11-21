/**
 * Optional import path for vanilla Minecraft model JSON.
 *
 * Java block/item models and Bedrock geometry files describe cubes in the same
 * 1/16-block units Blockbench uses, so they convert cleanly into the internal
 * `BBModel` document instead of adding a second renderer. Texture paths are
 * deliberately not fetched: unresolved textures use the existing placeholder
 * material, and no Mojang assets are copied.
 */
import { exportBBModel } from './BBModelEdit';
import type { BBBone, BBElement, BBFace, BBModel, BBTexture, Vec3Tuple } from './BBModel';

export type VanillaModelKind = 'java' | 'bedrock';

export interface VanillaConversion {
  kind: VanillaModelKind;
  model: BBModel;
}

const MAX_CUBES = 2_048;
const MAX_BONES = 512;
const COORD_LIMIT = 16_384;
const FACE_KEYS = ['north', 'south', 'east', 'west', 'up', 'down'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function num(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(-COORD_LIMIT, Math.min(COORD_LIMIT, parsed));
}

function vec3(value: unknown): Vec3Tuple | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  if (value.some((entry) => typeof entry !== 'number' || !Number.isFinite(entry))) return null;
  return [num(value[0]), num(value[1]), num(value[2])];
}

function text(value: unknown, fallback: string, max = 120): string {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback;
}

function slug(value: string): string {
  return value.trim().replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'imported_model';
}

function baseDocument(
  name: string,
  kind: VanillaModelKind,
  width: number,
  height: number,
  textures: BBTexture[],
): { model: BBModel; root: BBBone } {
  const root: BBBone = {
    uuid: 'bone_root',
    name: 'model_root',
    origin: [0, 0, 0],
    rotation: [0, 0, 0],
    children: [],
    visibility: true,
  };
  const model: BBModel = {
    meta: { format_version: '4.10', model_format: 'free', box_uv: false, source_format: kind },
    name,
    model_identifier: slug(name),
    resolution: { width, height },
    elements: [],
    outliner: [root],
    textures: textures.length ? textures : [{ name: 'placeholder', width, height, uv_width: width, uv_height: height }],
    animations: [],
  };
  return { model, root };
}

function fullFaces(size: Vec3Tuple = [16, 16, 16], texture = 0): Record<string, BBFace> {
  const faces: Record<string, BBFace> = {};
  for (const key of FACE_KEYS) {
    const [x, y, z] = size;
    const w = key === 'east' || key === 'west' ? z : x;
    const h = key === 'up' || key === 'down' ? z : y;
    faces[key] = { uv: [0, 0, w, h], texture };
  }
  return faces;
}

function readRotation(value: unknown): { origin: Vec3Tuple; rotation: Vec3Tuple } | null {
  const direct = vec3(value);
  if (direct) return { origin: [0, 0, 0], rotation: direct };
  if (!isRecord(value)) return null;
  const origin = vec3(value.origin) ?? vec3(value.pivot) ?? [0, 0, 0];
  const angle = num(value.angle, 0);
  const axis = typeof value.axis === 'string' ? value.axis.toLowerCase() : '';
  const rotation: Vec3Tuple = [
    axis === 'x' ? angle : 0,
    axis === 'y' ? angle : 0,
    axis === 'z' ? angle : 0,
  ];
  return { origin, rotation };
}

// ------------------------------------------------------------------- Java

function javaTextures(raw: Record<string, unknown>): {
  textures: BBTexture[];
  index: Map<string, number>;
} {
  const source = isRecord(raw.textures) ? raw.textures : {};
  const textures: BBTexture[] = [];
  const index = new Map<string, number>();
  for (const [key, value] of Object.entries(source)) {
    if (key === 'particle') continue;
    const slot = textures.length;
    index.set(key, slot);
    index.set(`#${key}`, slot);
    if (typeof value === 'string') index.set(value, slot);
    textures.push({
      name: typeof value === 'string' ? value : key,
      width: 16,
      height: 16,
      uv_width: 16,
      uv_height: 16,
    });
  }
  if (!textures.length) {
    textures.push({ name: 'placeholder', width: 16, height: 16, uv_width: 16, uv_height: 16 });
    index.set('0', 0);
    index.set('#0', 0);
  }
  return { textures, index };
}

function javaFace(rawFace: unknown, textureIndex: Map<string, number>, fallbackTexture: number): BBFace | null {
  if (!isRecord(rawFace)) return null;
  const rawUv = rawFace.uv;
  const uv: [number, number, number, number] = Array.isArray(rawUv) && rawUv.length >= 4
    ? [num(rawUv[0]), num(rawUv[1]), num(rawUv[2]), num(rawUv[3])]
    : [0, 0, 16, 16];
  let texture = fallbackTexture;
  if (typeof rawFace.texture === 'string') {
    texture = textureIndex.get(rawFace.texture) ?? textureIndex.get(rawFace.texture.replace(/^#/, '')) ?? fallbackTexture;
  } else if (typeof rawFace.texture === 'number') {
    texture = Math.max(0, Math.round(num(rawFace.texture)));
  }
  const face: BBFace = { uv, texture };
  if (typeof rawFace.rotation === 'number') face.rotation = num(rawFace.rotation);
  if (typeof rawFace.cullface === 'string') face.cullface = rawFace.cullface.slice(0, 40);
  if (typeof rawFace.tintindex === 'number') face.tint = num(rawFace.tintindex);
  return face;
}

function convertJava(raw: Record<string, unknown>, name: string): VanillaConversion {
  const source = Array.isArray(raw.elements) ? raw.elements : [];
  if (!source.length) throw new Error('This Java model has no elements.');
  const { textures, index } = javaTextures(raw);
  const { model, root } = baseDocument(name, 'java', 16, 16, textures);
  let cubes = 0;

  for (const entry of source) {
    if (cubes >= MAX_CUBES) break;
    if (!isRecord(entry)) continue;
    const from = vec3(entry.from);
    const to = vec3(entry.to);
    if (!from || !to) continue;
    const size: Vec3Tuple = [Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]), Math.abs(to[2] - from[2])];
    const rotation = readRotation(entry.rotation);
    const faces: Record<string, BBFace> = {};
    if (isRecord(entry.faces)) {
      for (const key of FACE_KEYS) {
        const face = javaFace(entry.faces[key], index, 0);
        if (face) faces[key] = face;
      }
    }
    if (!Object.keys(faces).length) Object.assign(faces, fullFaces(size));
    const uuid = `cube_${cubes}`;
    const element: BBElement = {
      uuid,
      name: text(entry.name, `cube_${cubes + 1}`),
      type: 'cube',
      from,
      to,
      origin: rotation?.origin ?? [0, 0, 0],
      rotation: rotation?.rotation ?? [0, 0, 0],
      inflate: Math.max(0, num(entry.inflate, 0)),
      faces,
      visibility: true,
      export: true,
    };
    model.elements!.push(element);
    root.children.push(uuid);
    cubes += 1;
  }

  if (!cubes) throw new Error('This Java model has no usable cubes.');
  return { kind: 'java', model: exportBBModel(model) };
}

// ---------------------------------------------------------------- Bedrock

function bedrockGeometry(raw: Record<string, unknown>): Record<string, unknown> | null {
  const geometry = raw['minecraft:geometry'];
  if (Array.isArray(geometry)) return isRecord(geometry[0]) ? geometry[0] : null;
  return isRecord(geometry) ? geometry : null;
}

function bedrockBoxUv(u: number, v: number, size: Vec3Tuple): Record<string, [number, number, number, number]> {
  const [x, y, z] = size;
  return {
    east: [u, v + z, u + z, v + z + y],
    north: [u + z, v + z, u + z + x, v + z + y],
    west: [u + z + x, v + z, u + z + x + z, v + z + y],
    south: [u + z + x + z, v + z, u + z + x + z + x, v + z + y],
    up: [u + z, v, u + z + x, v + z],
    down: [u + z + x, v, u + z + x + x, v + z],
  };
}

function bedrockFaceSize(face: string, size: Vec3Tuple): [number, number] {
  const [x, y, z] = size;
  if (face === 'up' || face === 'down') return [x, z];
  if (face === 'east' || face === 'west') return [z, y];
  return [x, y];
}

function bedrockFaces(value: unknown, size: Vec3Tuple): Record<string, BBFace> {
  const faces: Record<string, BBFace> = {};
  if (Array.isArray(value) && value.length >= 2) {
    const box = bedrockBoxUv(num(value[0]), num(value[1]), size);
    for (const key of FACE_KEYS) faces[key] = { uv: box[key], texture: 0 };
    return faces;
  }
  if (isRecord(value)) {
    for (const key of FACE_KEYS) {
      const entry = value[key];
      if (!isRecord(entry)) continue;
      const uvStart = Array.isArray(entry.uv) && entry.uv.length >= 2
        ? [num(entry.uv[0]), num(entry.uv[1])] as [number, number]
        : [0, 0] as [number, number];
      const fallback = bedrockFaceSize(key, size);
      const uvSize = Array.isArray(entry.uv_size) && entry.uv_size.length >= 2
        ? [Math.abs(num(entry.uv_size[0], fallback[0])), Math.abs(num(entry.uv_size[1], fallback[1]))] as [number, number]
        : fallback;
      const face: BBFace = {
        uv: [uvStart[0], uvStart[1], uvStart[0] + uvSize[0], uvStart[1] + uvSize[1]],
        texture: 0,
      };
      if (typeof entry.uv_rotation === 'number') face.rotation = num(entry.uv_rotation);
      else if (typeof entry.rotation === 'number') face.rotation = num(entry.rotation);
      faces[key] = face;
    }
  }
  if (!Object.keys(faces).length) Object.assign(faces, fullFaces(size));
  return faces;
}

function convertBedrock(raw: Record<string, unknown>, name: string): VanillaConversion {
  const geometry = bedrockGeometry(raw);
  if (!geometry) throw new Error('This Bedrock file has no minecraft:geometry section.');
  const description = isRecord(geometry.description) ? geometry.description : {};
  const width = Math.max(1, Math.round(num(description.texture_width, 16)));
  const height = Math.max(1, Math.round(num(description.texture_height, 16)));
  const { model, root } = baseDocument(name, 'bedrock', width, height, [
    { name: 'placeholder', width, height, uv_width: width, uv_height: height },
  ]);

  const rawBones = Array.isArray(geometry.bones) ? geometry.bones : [];
  if (!rawBones.length) throw new Error('This Bedrock geometry has no bones or cubes.');

  interface BoneEntry {
    raw: Record<string, unknown>;
    bone: BBBone;
    parentName: string;
  }
  const entries: BoneEntry[] = [];
  const byName = new Map<string, BoneEntry>();
  for (const rawBone of rawBones.slice(0, MAX_BONES)) {
    if (!isRecord(rawBone)) continue;
    const boneName = text(rawBone.name, `bone_${entries.length + 1}`);
    const pivot = vec3(rawBone.pivot) ?? [0, 0, 0];
    const rotation = vec3(rawBone.rotation) ?? [0, 0, 0];
    const bone: BBBone = {
      uuid: `bone_${entries.length}`,
      name: boneName,
      origin: pivot,
      rotation,
      children: [],
      visibility: rawBone.visibility !== false,
    };
    const entry: BoneEntry = {
      raw: rawBone,
      bone,
      parentName: typeof rawBone.parent === 'string' ? rawBone.parent : '',
    };
    entries.push(entry);
    if (!byName.has(boneName)) byName.set(boneName, entry);
  }

  const hasCycle = (entry: BoneEntry): boolean => {
    const seen = new Set<string>([entry.bone.name]);
    let parentName = entry.parentName;
    while (parentName) {
      if (seen.has(parentName)) return true;
      seen.add(parentName);
      const parent = byName.get(parentName);
      if (!parent) return false;
      parentName = parent.parentName;
    }
    return false;
  };

  for (const entry of entries) {
    const parent = entry.parentName ? byName.get(entry.parentName) : undefined;
    if (parent && parent !== entry && !hasCycle(entry)) parent.bone.children.push(entry.bone);
    else root.children.push(entry.bone);
  }

  let cubes = 0;
  for (const entry of entries) {
    const rawCubes = Array.isArray(entry.raw.cubes) ? entry.raw.cubes : [];
    for (const rawCube of rawCubes) {
      if (cubes >= MAX_CUBES) break;
      if (!isRecord(rawCube)) continue;
      const origin = vec3(rawCube.origin);
      const size = vec3(rawCube.size);
      if (!origin || !size) continue;
      const normalizedSize: Vec3Tuple = [Math.abs(size[0]), Math.abs(size[1]), Math.abs(size[2])];
      const to: Vec3Tuple = [origin[0] + normalizedSize[0], origin[1] + normalizedSize[1], origin[2] + normalizedSize[2]];
      const pivot = vec3(rawCube.pivot) ?? entry.bone.origin;
      const rawRotation = rawCube.rotation;
      const rotation = readRotation(rawRotation);
      const rotationOrigin = Array.isArray(rawRotation) ? pivot : (rotation?.origin ?? pivot);
      const uuid = `cube_${cubes}`;
      const element: BBElement = {
        uuid,
        name: text(rawCube.name, `cube_${cubes + 1}`),
        type: 'cube',
        from: origin,
        to,
        origin: rotationOrigin,
        rotation: rotation?.rotation ?? [0, 0, 0],
        inflate: Math.max(0, num(rawCube.inflate, 0)),
        faces: bedrockFaces(rawCube.uv, normalizedSize),
        visibility: true,
        export: true,
      };
      model.elements!.push(element);
      entry.bone.children.push(uuid);
      cubes += 1;
    }
  }

  if (!cubes) throw new Error('This Bedrock geometry has no cubes.');
  return { kind: 'bedrock', model: exportBBModel(model) };
}

// ---------------------------------------------------------------- public

/** Return the vanilla format for a parsed JSON document, or null for `.bbmodel`. */
export function detectVanillaModel(raw: unknown): VanillaModelKind | null {
  if (!isRecord(raw)) return null;
  if ('minecraft:geometry' in raw) return 'bedrock';
  if (!Array.isArray(raw.elements)) return null;
  if (isRecord(raw.textures) && !Array.isArray(raw.textures)) return 'java';
  if (isRecord(raw.display) && !Array.isArray(raw.outliner)) return 'java';
  const javaFaces = raw.elements.some((entry) => {
    if (!isRecord(entry) || !isRecord(entry.faces)) return false;
    return Object.values(entry.faces).some((face) => isRecord(face) && typeof face.texture === 'string');
  });
  return javaFaces ? 'java' : null;
}

/**
 * Convert Java or Bedrock JSON into a canonical `.bbmodel` document.
 * Throws a readable error when the file is the wrong shape or has no cubes.
 */
export function convertVanillaModel(raw: unknown, name = 'Imported Model'): VanillaConversion {
  const kind = detectVanillaModel(raw);
  if (!kind) throw new Error('Unsupported model format. Expected .bbmodel, Java JSON or Bedrock .geo.json.');
  if (!isRecord(raw)) throw new Error('The model file is empty.');
  const clean = text(name, 'Imported Model');
  return kind === 'java' ? convertJava(raw, clean) : convertBedrock(raw, clean);
}
