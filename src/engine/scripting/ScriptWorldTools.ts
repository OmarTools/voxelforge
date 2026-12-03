import { BLOCK_BY_KEY } from '../world/Blocks';

/** Maximum cells a single script fill may touch. */
export const SCRIPT_FILL_LIMIT = 8192;
/** Scripts may address a wide but finite slice of the endless world. */
export const SCRIPT_COORD_LIMIT = 1_000_000;

export interface ScriptFillBox {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
}

/** Floor and clamp a script's X/Z coordinate so bad input cannot throw. */
export function clampScriptXZ(value: unknown): number {
  const n = Math.floor(Number(value) || 0);
  return Math.max(-SCRIPT_COORD_LIMIT, Math.min(SCRIPT_COORD_LIMIT, n));
}

/** Floor and clamp Y to the generated world slice. */
export function clampScriptY(value: unknown, worldHeight: number): number {
  const max = Math.max(0, Math.floor(worldHeight) - 1);
  const n = Math.floor(Number(value) || 0);
  return Math.max(0, Math.min(max, n));
}

/** Normalize two corners into an ordered, clamped box. */
export function normalizeFillBox(
  x1: unknown,
  y1: unknown,
  z1: unknown,
  x2: unknown,
  y2: unknown,
  z2: unknown,
  worldHeight: number,
): ScriptFillBox {
  const ax = clampScriptXZ(x1);
  const bx = clampScriptXZ(x2);
  const ay = clampScriptY(y1, worldHeight);
  const by = clampScriptY(y2, worldHeight);
  const az = clampScriptXZ(z1);
  const bz = clampScriptXZ(z2);
  return {
    x1: Math.min(ax, bx),
    y1: Math.min(ay, by),
    z1: Math.min(az, bz),
    x2: Math.max(ax, bx),
    y2: Math.max(ay, by),
    z2: Math.max(az, bz),
  };
}

/** How many cells a fill will visit, excluding the interior when hollow. */
export function fillCellCount(box: ScriptFillBox, hollow: boolean): number {
  const w = box.x2 - box.x1 + 1;
  const h = box.y2 - box.y1 + 1;
  const d = box.z2 - box.z1 + 1;
  const total = w * h * d;
  if (!hollow || w < 3 || h < 3 || d < 3) return total;
  return total - (w - 2) * (h - 2) * (d - 2);
}

/** Visit every cell in a (optionally hollow) fill box. */
export function forEachFillCell(
  box: ScriptFillBox,
  hollow: boolean,
  visit: (x: number, y: number, z: number) => void,
): number {
  let count = 0;
  for (let z = box.z1; z <= box.z2; z++) {
    for (let y = box.y1; y <= box.y2; y++) {
      for (let x = box.x1; x <= box.x2; x++) {
        if (hollow && x > box.x1 && x < box.x2 && y > box.y1 && y < box.y2 && z > box.z1 && z < box.z2) continue;
        visit(x, y, z);
        count += 1;
      }
    }
  }
  return count;
}

/** Normalize a user/script block key against the registry, or null. */
export function resolveScriptBlockKey(value: unknown): string | null {
  const key = String(value ?? '').trim().toLowerCase();
  return key && BLOCK_BY_KEY.has(key) ? key : null;
}

export interface ScriptRegionBox {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
}

/** Normalize a region's two corners, or null when the box is unusable. */
export function normalizeScriptRegionBox(box: unknown, worldHeight: number): ScriptRegionBox | null {
  if (!box || typeof box !== 'object') return null;
  const data = box as Record<string, unknown>;
  const values = ['x1', 'y1', 'z1', 'x2', 'y2', 'z2'].map((key) => Number(data[key]));
  if (values.some((value) => !Number.isFinite(value))) return null;
  return normalizeFillBox(values[0], values[1], values[2], values[3], values[4], values[5], worldHeight);
}

/** Split a visual-rule sidebar field into clean lines (pipe or newline separated). */
export function parseScriptLines(value: unknown, limit = 10): string[] {
  const source = Array.isArray(value) ? value : [value];
  const lines: string[] = [];
  for (const entry of source) {
    if (entry === null || entry === undefined) continue;
    for (const raw of String(entry).split(/\r?\n|\|/)) {
      const line = raw.trim().slice(0, 80);
      if (line) lines.push(line);
      if (lines.length >= limit) return lines;
    }
  }
  return lines;
}

/** Format a countdown as m:ss, rounding up so the first second is visible. */
export function formatScriptClock(seconds: number): string {
  const total = Math.max(0, Math.ceil(Number(seconds) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
