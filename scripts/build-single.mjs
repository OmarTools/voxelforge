/**
 * Build a single, double-clickable HTML file from the Vite production build.
 *
 *   npm run build:single
 *   -> release/VoxelForge-<version>.html
 *
 * The app bundle, stylesheet and standalone player runtime are all inlined, so
 * the file works from file:// with no server, no network and no sibling assets.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

function attr(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i'));
  return match ? match[1] : null;
}

function resolveDistFile(url) {
  if (!url || /^(?:[a-z]+:)?\/\//i.test(url) || url.startsWith('data:')) {
    throw new Error(`Cannot inline external or empty URL: ${url}`);
  }
  const clean = url.replace(/^\.\//, '').replace(/^\/+/, '').split(/[?#]/)[0];
  const resolved = path.resolve(dist, clean);
  if (resolved !== dist && !resolved.startsWith(dist + path.sep)) {
    throw new Error(`Refusing to inline a file outside dist/: ${url}`);
  }
  return resolved;
}

let html = await readFile(path.join(dist, 'index.html'), 'utf8');

const linkTags = [...html.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]);
const styleTags = linkTags.filter((tag) => /\brel\s*=\s*["']stylesheet["']/i.test(tag));
if (styleTags.length !== 1) throw new Error(`Expected 1 stylesheet in dist/index.html, found ${styleTags.length}`);
const styleTag = styleTags[0];
const cssFile = resolveDistFile(attr(styleTag, 'href'));
const css = await readFile(cssFile, 'utf8');
if (/<\/style/i.test(css)) throw new Error('Stylesheet contains a closing </style> tag and cannot be inlined safely.');

const scriptTags = [...html.matchAll(/<script\b[^>]*><\/script>/gi)].map((match) => match[0]);
const moduleTags = scriptTags.filter((tag) => /\btype\s*=\s*["']module["']/i.test(tag) && attr(tag, 'src'));
if (moduleTags.length !== 1) throw new Error(`Expected 1 module entry script in dist/index.html, found ${moduleTags.length}`);
const moduleTag = moduleTags[0];
const jsFile = resolveDistFile(attr(moduleTag, 'src'));
const js = (await readFile(jsFile, 'utf8')).replace(/<\/script/gi, '<\\/script');

const runtimeFile = path.join(dist, 'engine', 'voxelforge-runtime.js');
const runtime = await readFile(runtimeFile, 'utf8');
if (runtime.length < 4096) throw new Error('The standalone runtime looks empty. Run "npm run build" first.');

// Safe JavaScript string literal: no raw "<" means no "</script>" can terminate
// the tag, and U+2028/U+2029 are escaped for older parsers.
const runtimeLiteral = JSON.stringify(runtime).replace(/[<\u2028\u2029]/g, (char) => {
  if (char === '<') return '\\u003c';
  return char === '\u2028' ? '\\u2028' : '\\u2029';
});
const runtimeTag = `<script data-voxelforge-runtime>window.__VOXELFORGE_RUNTIME_SOURCE__=${runtimeLiteral};</script>`;

const shell = html.replace(styleTag, '').replace(moduleTag, '');
if (/<script\b[^>]*\bsrc=/i.test(shell) || /<link\b[^>]*\brel=["']stylesheet["']/i.test(shell)) {
  throw new Error('dist/index.html still contains another linked script or stylesheet.');
}

// Function replacers keep "$&" / "$'" sequences in the bundle from being
// interpreted as String.replace substitution patterns.
html = html.replace(styleTag, () => `<style data-voxelforge-inline>\n${css}\n</style>`);
html = html.replace(
  moduleTag,
  () => `${runtimeTag}\n<script type="module" data-voxelforge-inline>\n${js}\n</script>`,
);
if (html.includes(styleTag) || html.includes(moduleTag)) {
  throw new Error('Failed to inline the stylesheet or module script.');
}

const banner = `<!-- VoxelForge ${pkg.version} - single-file build. Open in Chrome, Edge or Firefox. No install or server needed. -->\n`;
const outDir = path.join(root, 'release');
const outFile = path.join(outDir, `VoxelForge-${pkg.version}.html`);
await mkdir(outDir, { recursive: true });
await writeFile(outFile, banner + html, 'utf8');

const sizeMb = (Buffer.byteLength(banner + html) / (1024 * 1024)).toFixed(2);
console.log(`Single-file build: ${path.relative(root, outFile)} (${sizeMb} MB)`);
