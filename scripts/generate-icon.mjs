/**
 * Generate the VoxelForge app icon (PNG + Windows ICO) from procedural vector
 * shapes. No image libraries are required: everything is rasterised with a tiny
 * supersampled canvas and encoded as PNG with Node's zlib.
 *
 *   node scripts/generate-icon.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(root, 'build');

function hex(value, alpha = 1) {
  const clean = value.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
    alpha,
  ];
}

function clamp01(n) {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function insidePolygon(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const hit = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

function roundedRectSdf(px, py) {
  const half = 0.5 - 0.035;
  const radius = 0.215;
  const qx = Math.abs(px - 0.5) - (half - radius);
  const qy = Math.abs(py - 0.5) - (half - radius);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - radius;
}

function bicubicStar(cx, cy, outer, inner, points = 4) {
  const poly = [];
  const rotation = -Math.PI / 2;
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rotation + (i * Math.PI) / points;
    poly.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return poly;
}

function renderIcon(size) {
  const ss = size <= 64 ? 6 : 3;
  const W = size * ss;
  const H = size * ss;
  const rgb = new Float32Array(W * H * 3);
  const mask = new Float32Array(W * H);

  // Background: rounded dark panel with a soft emerald glow behind the cube.
  const bgTop = hex('#132832');
  const bgBottom = hex('#070c12');
  const glow = hex('#2e8f58');
  const glowCenter = { x: 0.5, y: 0.47, r: 0.43 };
  for (let py = 0; py < H; py++) {
    const y = (py + 0.5) / H;
    for (let px = 0; px < W; px++) {
      const x = (px + 0.5) / W;
      const index = py * W + px;
      const inside = roundedRectSdf(x, y) <= 0;
      mask[index] = inside ? 1 : 0;
      if (!inside) continue;
      let color = mix(bgTop, bgBottom, clamp01((y - 0.03) / 0.94));
      const dist = Math.hypot(x - glowCenter.x, y - glowCenter.y) / glowCenter.r;
      const glowAlpha = Math.pow(clamp01(1 - dist), 2.1) * 0.34;
      color = mix(color, glow, glowAlpha);
      rgb[index * 3] = color[0];
      rgb[index * 3 + 1] = color[1];
      rgb[index * 3 + 2] = color[2];
    }
  }

  function blend(index, color, alpha) {
    if (alpha <= 0) return;
    const inv = 1 - alpha;
    rgb[index * 3] = color[0] * alpha + rgb[index * 3] * inv;
    rgb[index * 3 + 1] = color[1] * alpha + rgb[index * 3 + 1] * inv;
    rgb[index * 3 + 2] = color[2] * alpha + rgb[index * 3 + 2] * inv;
  }

  function fillPolygon(points, colorTop, colorBottom, opacity = 1, sample = null) {
    const ys = points.map((p) => p[1]);
    const xs = points.map((p) => p[0]);
    const x0 = clamp01(Math.min(...xs));
    const x1 = clamp01(Math.max(...xs));
    const y0 = clamp01(Math.min(...ys));
    const y1 = clamp01(Math.max(...ys));
    const startX = Math.max(0, Math.floor(x0 * W) - 1);
    const endX = Math.min(W - 1, Math.ceil(x1 * W) + 1);
    const startY = Math.max(0, Math.floor(y0 * H) - 1);
    const endY = Math.min(H - 1, Math.ceil(y1 * H) + 1);
    for (let py = startY; py <= endY; py++) {
      const y = (py + 0.5) / H;
      for (let px = startX; px <= endX; px++) {
        const x = (px + 0.5) / W;
        if (!insidePolygon(points, x, y)) continue;
        const index = py * W + px;
        if (!mask[index]) continue;
        const t = clamp01((y - y0) / Math.max(1e-6, y1 - y0));
        const color = sample ? sample(x, y) : mix(colorTop, colorBottom, t);
        blend(index, color, opacity * (color[3] ?? 1));
      }
    }
  }

  function fillCircle(cx, cy, radius, color, opacity = 1, falloff = 1) {
    const startX = Math.max(0, Math.floor((cx - radius) * W));
    const endX = Math.min(W - 1, Math.ceil((cx + radius) * W));
    const startY = Math.max(0, Math.floor((cy - radius) * H));
    const endY = Math.min(H - 1, Math.ceil((cy + radius) * H));
    for (let py = startY; py <= endY; py++) {
      const y = (py + 0.5) / H;
      for (let px = startX; px <= endX; px++) {
        const x = (px + 0.5) / W;
        const d = Math.hypot(x - cx, y - cy) / radius;
        if (d > 1) continue;
        const index = py * W + px;
        if (!mask[index]) continue;
        blend(index, color, opacity * Math.pow(1 - d, falloff));
      }
    }
  }

  function strokeSegment(a, b, width, color, opacity = 1) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (width / 2);
    const ny = (dx / len) * (width / 2);
    fillPolygon(
      [
        [a[0] + nx, a[1] + ny],
        [b[0] + nx, b[1] + ny],
        [b[0] - nx, b[1] - ny],
        [a[0] - nx, a[1] - ny],
      ],
      color,
      color,
      opacity,
    );
  }

  function shrink(points, factor) {
    const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
    const cy = points.reduce((sum, p) => sum + p[1], 0) / points.length;
    return points.map(([x, y]) => [cx + (x - cx) * factor, cy + (y - cy) * factor]);
  }

  // Ground shadow beneath the cube.
  {
    const cx = 0.5;
    const cy = 0.865;
    const rx = 0.36;
    const ry = 0.075;
    const startX = Math.max(0, Math.floor((cx - rx) * W));
    const endX = Math.min(W - 1, Math.ceil((cx + rx) * W));
    const startY = Math.max(0, Math.floor((cy - ry) * H));
    const endY = Math.min(H - 1, Math.ceil((cy + ry) * H));
    for (let py = startY; py <= endY; py++) {
      const y = (py + 0.5) / H;
      for (let px = startX; px <= endX; px++) {
        const x = (px + 0.5) / W;
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d > 1) continue;
        const index = py * W + px;
        if (!mask[index]) continue;
        blend(index, [0, 0, 0], 0.5 * Math.pow(1 - d, 1.6));
      }
    }
  }

  // Isometric cube — the VoxelForge brand mark, slightly beveled and lit.
  const T = [0.5, 0.13];
  const R = [0.83, 0.315];
  const C = [0.5, 0.5];
  const L = [0.17, 0.315];
  const Btm = [0.5, 0.885];
  const LL = [0.17, 0.7];
  const LR = [0.83, 0.7];

  fillPolygon([C, R, LR, Btm], hex('#348f47'), hex('#143f28'));
  fillPolygon([L, C, Btm, LL], hex('#5dbc4f'), hex('#2a7a35'));
  fillPolygon([T, R, C, L], hex('#d2ffab'), hex('#7fe660'));

  // Top-face sheen + crisp lit edges.
  const innerTop = shrink([T, R, C, L], 0.78);
  const sheen = hex('#ffffff', 0.14);
  fillPolygon(innerTop, sheen, sheen, 1);
  const edgeColor = hex('#dcffc0');
  strokeSegment(T, R, 0.011, edgeColor, 0.42);
  strokeSegment(R, C, 0.009, edgeColor, 0.3);
  strokeSegment(C, L, 0.009, edgeColor, 0.3);
  strokeSegment(L, T, 0.011, edgeColor, 0.42);

  // Soft vertical highlight on the left face.
  const leftSheen = hex('#c7ffad', 0.16);
  fillPolygon(
    [
      [0.225, 0.36],
      [0.315, 0.41],
      [0.315, 0.75],
      [0.225, 0.685],
    ],
    leftSheen,
    leftSheen,
    1,
  );

  // Forge embers tucked into the top-right corner.
  const emberGlow = hex('#ff9f45');
  fillCircle(0.815, 0.19, 0.15, emberGlow, 0.22, 1.7);
  const emberTop = hex('#fff0b5');
  const emberBottom = hex('#ff8a36');
  fillPolygon(bicubicStar(0.815, 0.185, 0.085, 0.026), emberTop, emberBottom);
  fillPolygon(bicubicStar(0.89, 0.295, 0.048, 0.015), emberTop, emberBottom);
  fillPolygon(bicubicStar(0.735, 0.095, 0.04, 0.013), emberTop, emberBottom);

  // Thin brand-green rim light on the panel edge.
  const rim = hex('#7ed957');
  for (let py = 0; py < H; py++) {
    const y = (py + 0.5) / H;
    for (let px = 0; px < W; px++) {
      const x = (px + 0.5) / W;
      const index = py * W + px;
      if (!mask[index]) continue;
      const d = roundedRectSdf(x, y);
      if (d < -0.014) continue;
      const alpha = clamp01(1 - Math.abs(d + 0.006) / 0.007) * 0.34;
      blend(index, rim, alpha);
    }
  }

  // Downsample (box filter) to the requested size; straight-alpha RGBA output.
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const index = (y * ss + sy) * W + (x * ss + sx);
          const alpha = mask[index];
          r += rgb[index * 3] * alpha;
          g += rgb[index * 3 + 1] * alpha;
          b += rgb[index * 3 + 2] * alpha;
          a += alpha;
        }
      }
      const count = ss * ss;
      const alpha = a / count;
      const o = (y * size + x) * 4;
      if (alpha > 0.0001) {
        out[o] = Math.round((r / a) * 255);
        out[o + 1] = Math.round((g / a) * 255);
        out[o + 2] = Math.round((b / a) * 255);
        out[o + 3] = Math.round(alpha * 255);
      }
    }
  }
  return Buffer.from(out);
}

function resizePng(rgba, sourceSize, targetSize) {
  if (sourceSize === targetSize) return rgba;
  const out = Buffer.alloc(targetSize * targetSize * 4);
  const scale = sourceSize / targetSize;
  for (let y = 0; y < targetSize; y++) {
    const sy0 = y * scale;
    const sy1 = (y + 1) * scale;
    for (let x = 0; x < targetSize; x++) {
      const sx0 = x * scale;
      const sx1 = (x + 1) * scale;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let weightSum = 0;
      for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;
        for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0) continue;
          const w = wx * wy;
          const o = (sy * sourceSize + sx) * 4;
          const alpha = rgba[o + 3] / 255;
          r += rgba[o] * alpha * w;
          g += rgba[o + 1] * alpha * w;
          b += rgba[o + 2] * alpha * w;
          a += alpha * w;
          weightSum += w;
        }
      }
      const alpha = a / weightSum;
      const o = (y * targetSize + x) * 4;
      if (alpha > 0.0001) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
        out[o + 3] = Math.round(alpha * 255);
      }
    }
  }
  return out;
}

// --------------------------------------------------------------------- PNG / ICO

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(rgba, size) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const directory = Buffer.alloc(entries.length * 16);
  let offset = 6 + directory.length;
  entries.forEach((entry, i) => {
    const base = i * 16;
    directory[base] = entry.size >= 256 ? 0 : entry.size;
    directory[base + 1] = entry.size >= 256 ? 0 : entry.size;
    directory[base + 2] = 0;
    directory[base + 3] = 0;
    directory.writeUInt16LE(1, base + 4);
    directory.writeUInt16LE(32, base + 6);
    directory.writeUInt32LE(entry.png.length, base + 8);
    directory.writeUInt32LE(offset, base + 12);
    offset += entry.png.length;
  });
  return Buffer.concat([header, directory, ...entries.map((entry) => entry.png)]);
}

const baseSize = 512;
const base = renderIcon(baseSize);
await mkdir(buildDir, { recursive: true });

const png512 = encodePng(base, baseSize);
await writeFile(path.join(buildDir, 'icon.png'), png512);

const icoSizes = [256, 128, 64, 48, 32, 16];
const icoEntries = icoSizes.map((size) => ({
  size,
  png: encodePng(resizePng(base, baseSize, size), size),
}));
await writeFile(path.join(buildDir, 'icon.ico'), encodeIco(icoEntries));

console.log(`icon: build/icon.png (512x512, ${(png512.length / 1024).toFixed(1)} KB), build/icon.ico (${icoSizes.join(', ')} px)`);
