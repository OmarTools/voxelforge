import * as THREE from 'three';
import { ASSETS, buildAssetModel, findAssets } from '../../content/Models';
import type { BBAnimation, BBBone, BBElement, BBModel, ParsedAnimation } from '../blockbench/BBModel';
import { textureUVSize } from '../blockbench/BBModel';
import { loadBlockbenchModel, type LoadedModel } from '../blockbench/BBModelLoader';
import {
  BLANK_TEXTURE,
  addAnimationClip,
  addBone,
  addCube,
  boneContaining,
  cloneModel,
  createBlankModel,
  duplicateCube,
  ensureIds,
  exportBBModel,
  findElement,
  modelStats,
  outlinerTree,
  removeCube,
  type OutlinerNode,
} from '../blockbench/BBModelEdit';
import { downloadFile, escapeHtml, uuid } from '../core/Utils';
import type { Game, StudioAsset } from './Game';

export interface ModelWorkbenchCallbacks {
  onClose: () => void;
  onPlace: (key: string) => void;
}

const MOVE_KEYS = ['from', 'to', 'origin', 'rotation'] as const;
type VectorKey = typeof MOVE_KEYS[number];

function isModelSource(source: unknown): source is BBModel {
  if (!source || typeof source !== 'object') return false;
  const model = source as BBModel;
  return Array.isArray(model.elements) || Array.isArray(model.outliner);
}

function fmt(value: number | undefined): string {
  const n = Number(value ?? 0);
  return String(Number(n.toFixed(2)));
}

function vecField(key: VectorKey, values: [number, number, number], step = 1, label: string = key): string {
  return `
    <div class="mb-vec">
      <label>${label}</label>
      <div class="mb-vec-inputs">
        ${values.map((value, index) => `<input class="input" type="number" step="${step}" data-field="${key}.${index}" value="${fmt(value)}" aria-label="${label} ${'XYZ'[index]}">`).join('')}
      </div>
    </div>`;
}

/**
 * In-browser Blockbench-style model editor.
 *
 * It edits a `.bbmodel` JSON document directly and runs its own small
 * Three.js turntable so the world view can stay untouched behind it.
 */
export class ModelWorkbench {
  private readonly game: Game;
  private readonly callbacks: ModelWorkbenchCallbacks;
  private readonly root: HTMLDivElement;
  private readonly nameInput: HTMLInputElement;
  private readonly dirtyPill: HTMLElement;
  private readonly libraryEl: HTMLElement;
  private readonly libCount: HTMLElement;
  private readonly searchInput: HTMLInputElement;
  private readonly outlinerEl: HTMLElement;
  private readonly outCount: HTMLElement;
  private readonly inspectorEl: HTMLElement;
  private readonly clipsEl: HTMLElement;
  private readonly viewport: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly statsEl: HTMLElement;
  private readonly emptyEl: HTMLElement;
  private readonly paintCanvas: HTMLCanvasElement;
  private readonly paintSizeEl: HTMLElement;
  private readonly paintColor: HTMLInputElement;
  private readonly paintBrush: HTMLSelectElement;
  private readonly paintTexture: HTMLSelectElement;
  private readonly turntableButton: HTMLElement;

  private model: BBModel = createBlankModel();
  private name = 'Untitled Model';
  private assetKey: string | null = null;
  private dirty = false;
  private visible = false;
  private libraryQuery = '';
  private selection: { kind: 'bone' | 'cube'; id: string } | null = null;
  private activeClip: string | null = null;
  private clipTime = 0;
  private clipPlaying = false;
  private scrubbing = false;
  private turntable = true;
  private paintIndex = 0;
  private paintDirty = false;
  private paintToken = 0;
  private painting = false;
  private lastPaint: { x: number; y: number } | null = null;
  private paintTimer: number | undefined;

  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.01, 200);
  private readonly turntableGroup = new THREE.Group();
  private loaded: LoadedModel | null = null;
  private highlight: THREE.BoxHelper | null = null;
  private grid: THREE.GridHelper | null = null;
  private rest = new Map<THREE.Group, { p: THREE.Vector3; r: THREE.Euler; s: THREE.Vector3 }>();
  private viewYaw = 0.72;
  private viewPitch = 0.3;
  private viewDistance = 3;
  private orbit: { x: number; y: number; moved: number } | null = null;
  private frame = 0;
  private lastFrame = 0;
  private clipUiTimer = 0;

  constructor(game: Game, host: HTMLElement, callbacks: ModelWorkbenchCallbacks) {
    this.game = game;
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'mb-overlay hidden';
    this.root.innerHTML = `
      <header class="mb-head">
        <div class="mb-head-left">
          <span class="mb-kicker">Model workbench</span>
          <input class="input mb-name" data-mb-name aria-label="Model name" spellcheck="false" value="Untitled Model">
          <span class="mb-dirty hidden" data-mb-dirty>Unsaved</span>
        </div>
        <div class="mb-head-actions">
          <button class="btn ghost small" data-mb-new type="button">+ Blank rig</button>
          <button class="btn ghost small" data-mb-save type="button">Save model</button>
          <button class="btn ghost small" data-mb-export type="button">Export .bbmodel</button>
          <button class="btn primary small" data-mb-place type="button">Place in world</button>
          <button class="btn ghost small" data-mb-close type="button">Done</button>
        </div>
      </header>
      <div class="mb-body">
        <aside class="mb-col mb-left">
          <div class="panel-section mb-grow">
            <div class="panel-title">Library <span class="spacer"></span><span data-mb-lib-count>0</span></div>
            <input class="input mb-search" data-mb-search placeholder="Search built-in rigs…" aria-label="Search built-in rigs">
            <div class="mb-lib" data-mb-library></div>
          </div>
          <div class="panel-section">
            <div class="panel-title">Outliner <span class="spacer"></span><span data-mb-out-count>0</span></div>
            <div class="mb-outliner" data-mb-outliner></div>
            <div class="mb-row-actions">
              <button class="btn ghost small" data-mb-add-cube type="button">+ Cube</button>
              <button class="btn ghost small" data-mb-add-bone type="button">+ Bone</button>
            </div>
          </div>
        </aside>
        <section class="mb-stage">
          <div class="mb-viewport" data-mb-viewport>
            <canvas data-mb-canvas></canvas>
            <div class="mb-view-tools">
              <button class="studio-chip active" data-mb-turntable type="button">Turntable</button>
              <button class="studio-chip" data-mb-reset type="button">Reset view</button>
              <span class="mb-stats" data-mb-stats>0 bones · 0 cubes</span>
            </div>
            <div class="mb-empty hidden" data-mb-empty>
              <b>Empty rig</b>
              <span>Add a cube in the outliner to start modelling.</span>
            </div>
          </div>
        </section>
        <aside class="mb-col mb-right">
          <div class="panel-section">
            <div class="panel-title">Cube inspector</div>
            <div data-mb-inspector></div>
          </div>
          <div class="panel-section">
            <div class="panel-title">Animation clips <span class="spacer"></span><button class="mb-mini" data-mb-add-clip type="button">+ Clip</button></div>
            <div data-mb-clips></div>
          </div>
          <div class="panel-section">
            <div class="panel-title">Texture painter <span class="spacer"></span><span data-mb-paint-size>32×32</span></div>
            <div class="mb-paint-tools">
              <input type="color" data-mb-color value="#7ed957" aria-label="Paint colour">
              <select class="input" data-mb-brush aria-label="Brush size">
                <option value="1">1 px</option>
                <option value="2" selected>2 px</option>
                <option value="4">4 px</option>
              </select>
              <button class="btn ghost small" data-mb-fill type="button">Fill</button>
              <select class="input" data-mb-texture aria-label="Texture"></select>
            </div>
            <canvas class="mb-paint" data-mb-paint width="32" height="32"></canvas>
            <div class="muted tiny mb-paint-hint">Paint the texture at 1:1 pixels · the model updates as you draw.</div>
          </div>
        </aside>
      </div>
    `;
    host.appendChild(this.root);

    this.nameInput = this.must<HTMLInputElement>('[data-mb-name]');
    this.dirtyPill = this.must('[data-mb-dirty]');
    this.libraryEl = this.must('[data-mb-library]');
    this.libCount = this.must('[data-mb-lib-count]');
    this.searchInput = this.must<HTMLInputElement>('[data-mb-search]');
    this.outlinerEl = this.must('[data-mb-outliner]');
    this.outCount = this.must('[data-mb-out-count]');
    this.inspectorEl = this.must('[data-mb-inspector]');
    this.clipsEl = this.must('[data-mb-clips]');
    this.viewport = this.must('[data-mb-viewport]');
    this.canvas = this.must<HTMLCanvasElement>('[data-mb-canvas]');
    this.statsEl = this.must('[data-mb-stats]');
    this.emptyEl = this.must('[data-mb-empty]');
    this.paintCanvas = this.must<HTMLCanvasElement>('[data-mb-paint]');
    this.paintSizeEl = this.must('[data-mb-paint-size]');
    this.paintColor = this.must<HTMLInputElement>('[data-mb-color]');
    this.paintBrush = this.must<HTMLSelectElement>('[data-mb-brush]');
    this.paintTexture = this.must<HTMLSelectElement>('[data-mb-texture]');
    this.turntableButton = this.must('[data-mb-turntable]');

    this.bindStatic();
    this.nameInput.value = this.name;
  }

  get isOpen(): boolean {
    return this.visible;
  }

  /** The document currently being edited (live reference). */
  get document(): BBModel {
    return this.model;
  }

  // ------------------------------------------------------------------ open/close

  open(): void {
    if (this.visible) return;
    this.visible = true;
    this.root.classList.remove('hidden');
    this.ensureRenderer();
    this.resize();
    this.nameInput.value = this.name;
    this.rebuild(false);
    this.renderAll();
    this.resetPainter();
    this.lastFrame = 0;
    this.startLoop();
  }

  close(): void {
    if (!this.visible) return;
    if (this.paintDirty) this.commitTexture();
    this.visible = false;
    this.root.classList.add('hidden');
    this.stopLoop();
    this.orbit = null;
    this.scrubbing = false;
  }

  /** Rebuild the "Blockbench" library after imports or project loads. */
  refreshLibrary(): void {
    if (this.visible) this.renderLibrary();
  }

  /** Load a document into the editor (used by the library and QA hooks). */
  load(source: BBModel, name: string, key: string | null = null): void {
    this.model = ensureIds(cloneModel(source));
    this.assetKey = key;
    this.name = name || this.model.name || 'Untitled Model';
    this.nameInput.value = this.name;
    this.selection = null;
    this.activeClip = this.model.animations?.[0]?.name ?? null;
    this.clipTime = 0;
    this.clipPlaying = Boolean(this.activeClip);
    this.dirty = false;
    this.updateDirty();
    this.paintIndex = 0;
    this.rebuild(false);
    this.renderAll();
    this.resetPainter();
  }

  newBlank(): void {
    this.load(createBlankModel('Untitled Model'), 'Untitled Model');
    this.game.toast('Blank rig ready. Add a cube in the outliner.', 'info');
  }

  // ------------------------------------------------------------------ actions

  private saveToProject(announce = true): string | null {
    const exported = exportBBModel(this.model);
    exported.name = this.name;
    this.model = ensureIds(exported);
    const key = this.assetKey ?? `model:${uuid()}`;
    this.game.studioSaveModel({ key, name: this.name, source: this.model });
    this.assetKey = key;
    this.dirty = false;
    this.updateDirty();
    this.renderLibrary();
    this.renderStats();
    this.renderInspector();
    if (announce) this.game.toast(`Saved "${this.name}" to the project.`, 'good');
    return key;
  }

  private exportDocument(): void {
    const exported = exportBBModel(this.model);
    exported.name = this.name;
    const safe = this.name.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'model';
    downloadFile(`${safe}.bbmodel`, JSON.stringify(exported, null, 2));
    this.game.toast(`Exported ${safe}.bbmodel`, 'good');
  }

  private placeInWorld(): void {
    if (!(this.model.elements?.length)) {
      this.game.toast('Add at least one cube before placing the model.', 'warn');
      return;
    }
    const key = this.saveToProject(false);
    if (!key) return;
    const player = this.game.player;
    if (!player) return;
    const position = player.position.clone().addScaledVector(player.flatForward, 3.2);
    const ground = this.game.world.getNearestGround(position.x, position.z, Math.ceil(position.y + 4));
    if (ground >= 0) position.y = ground;
    const prop = this.game.studioAddProp(key, position);
    if (!prop) {
      this.game.toast('The model could not be placed.', 'bad');
      return;
    }
    this.game.toast(`Placed "${this.name}" in the world.`, 'good');
    this.close();
    this.callbacks.onPlace(key);
  }

  private placeAsset(key: string): void {
    const player = this.game.player;
    if (!player) return;
    const position = player.position.clone().addScaledVector(player.flatForward, 3.2);
    const ground = this.game.world.getNearestGround(position.x, position.z, Math.ceil(position.y + 4));
    if (ground >= 0) position.y = ground;
    const prop = this.game.studioAddProp(key, position);
    if (prop) this.game.toast(`Placed ${prop.name}.`, 'good');
    else this.game.toast('The model could not be placed.', 'bad');
  }

  private downloadAsset(asset: StudioAsset): void {
    const safe = asset.name.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'model';
    downloadFile(`${safe}.bbmodel`, JSON.stringify(exportBBModel(asset.source as BBModel), null, 2));
    this.game.toast(`Exported ${safe}.bbmodel`, 'good');
  }

  // ------------------------------------------------------------------ structure edits

  private markDirty(): void {
    this.dirty = true;
    this.updateDirty();
  }

  private updateDirty(): void {
    this.dirtyPill.classList.toggle('hidden', !this.dirty);
  }

  private selectedNode(nodes = outlinerTree(this.model)): OutlinerNode | null {
    if (!this.selection) return null;
    const id = this.selection.id;
    const walk = (list: OutlinerNode[]): OutlinerNode | null => {
      for (const node of list) {
        if (node.id === id) return node;
        const nested = walk(node.children);
        if (nested) return nested;
      }
      return null;
    };
    return walk(nodes);
  }

  private selectedBoneId(): string | undefined {
    const node = this.selectedNode();
    if (!node) return undefined;
    if (node.kind === 'bone') return node.id;
    if (node.element) return boneContaining(this.model, node.element)?.uuid;
    return undefined;
  }

  private addCube(): void {
    const cube = addCube(this.model, this.selectedBoneId());
    this.selection = { kind: 'cube', id: cube.uuid! };
    this.markDirty();
    this.rebuild(false);
    this.renderAll();
  }

  private addBone(): void {
    const bone = addBone(this.model, this.selectedBoneId(), 'bone');
    this.selection = { kind: 'bone', id: bone.uuid! };
    this.markDirty();
    this.renderAll();
  }

  private duplicateSelection(): void {
    const node = this.selectedNode();
    if (!node?.element) return;
    const copy = duplicateCube(this.model, node.element.uuid!);
    if (!copy) return;
    this.selection = { kind: 'cube', id: copy.uuid! };
    this.markDirty();
    this.rebuild(false);
    this.renderAll();
  }

  private deleteSelection(): void {
    const node = this.selectedNode();
    if (!node?.element) return;
    removeCube(this.model, node.element.uuid!);
    this.selection = null;
    this.markDirty();
    this.rebuild(false);
    this.renderAll();
  }

  private applyField(field: string, input: HTMLInputElement | HTMLTextAreaElement): void {
    const node = this.selectedNode();
    if (!node) return;
    if (field === 'name' && node.kind === 'cube' && node.element) {
      node.element.name = input.value.trim() || node.element.name;
      this.markDirty();
      this.renderOutliner();
      return;
    }
    if (field === 'visibility') {
      const visible = (input as HTMLInputElement).checked;
      if (node.kind === 'cube' && node.element) node.element.visibility = visible;
      if (node.kind === 'bone' && node.bone) node.bone.visibility = visible;
      this.markDirty();
      this.scheduleRebuild(0);
      this.renderOutliner();
      return;
    }
    if (field === 'inflate' && node.kind === 'cube' && node.element) {
      node.element.inflate = Number(input.value) || 0;
      this.markDirty();
      this.scheduleRebuild(120);
      return;
    }
    const [key, axisText] = field.split('.');
    const axis = Number(axisText) as 0 | 1 | 2;
    const value = Number(input.value);
    if (!Number.isFinite(value) || !['0', '1', '2'].includes(axisText)) return;
    if (node.kind === 'cube' && node.element) {
      const el = node.element;
      if (key === 'from') el.from[axis] = value;
      else if (key === 'to') el.to[axis] = value;
      else if (key === 'origin') (el.origin ??= [0, 0, 0])[axis] = value;
      else if (key === 'rotation') (el.rotation ??= [0, 0, 0])[axis] = value;
    } else if (node.kind === 'bone' && node.bone) {
      if (key === 'origin') (node.bone.origin ??= [0, 0, 0])[axis] = value;
      else if (key === 'rotation') (node.bone.rotation ??= [0, 0, 0])[axis] = value;
    }
    this.markDirty();
    this.scheduleRebuild(140);
    this.renderStats();
  }

  private addClip(): void {
    const clip = addAnimationClip(this.model, 'clip');
    this.activeClip = clip.name;
    this.clipTime = 0;
    this.clipPlaying = true;
    this.markDirty();
    this.rebuild(false);
    this.renderClips();
    this.renderStats();
  }

  private removeClip(name: string): void {
    this.model.animations = (this.model.animations ?? []).filter((clip) => clip.name !== name);
    if (this.activeClip === name) {
      this.activeClip = this.model.animations[0]?.name ?? null;
      this.clipTime = 0;
      this.clipPlaying = Boolean(this.activeClip);
    }
    this.markDirty();
    this.rebuild(false);
    this.renderClips();
    this.renderStats();
  }

  // ------------------------------------------------------------------ preview

  private ensureRenderer(): void {
    if (this.renderer) return;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);

    this.scene.add(new THREE.HemisphereLight(0xd8f0ff, 0x1a2418, 1.25));
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(4, 7, 5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9be86f, 0.85);
    rim.position.set(-5, 3, -4);
    this.scene.add(rim);
    this.scene.add(this.turntableGroup);
    window.addEventListener('resize', this.onResize);
  }

  private resize(): void {
    if (!this.renderer) return;
    const width = this.viewport.clientWidth;
    const height = this.viewport.clientHeight;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  private onResize = (): void => {
    if (this.visible) this.resize();
  };

  private startLoop(): void {
    if (this.frame) return;
    this.lastFrame = 0;
    const loop = (now: number) => {
      if (!this.visible) {
        this.frame = 0;
        return;
      }
      this.frame = requestAnimationFrame(loop);
      const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 1 / 60;
      this.lastFrame = now;
      this.tick(dt);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private stopLoop(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** Advance and draw one frame. Kept public so QA can step without rAF. */
  tick(dt: number): void {
    if (!this.visible || !this.renderer) return;
    if (this.turntable) this.turntableGroup.rotation.y += dt * 0.55;
    this.applyAnimation(dt);
    this.updateCamera();
    this.highlight?.update();
    this.renderer.render(this.scene, this.camera);
    this.clipUiTimer += dt;
    if (this.clipUiTimer > 0.08) {
      this.clipUiTimer = 0;
      this.syncClipUi();
    }
  }

  private rebuild(keepView: boolean): void {
    const source = exportBBModel(this.model);
    this.disposeLoaded();
    const loaded = loadBlockbenchModel(source, { name: this.name });
    this.loaded = loaded;
    this.turntableGroup.clear();
    this.turntableGroup.rotation.y = 0;
    this.turntableGroup.add(loaded.root);

    const box = new THREE.Box3().setFromObject(loaded.root);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    if (Number.isFinite(center.x) && Number.isFinite(size.y)) {
      loaded.root.position.sub(center);
    }
    const radius = Math.max(0.6, size.length() * 0.5);
    if (!keepView) {
      this.viewYaw = 0.72;
      this.viewPitch = 0.3;
      this.viewDistance = Math.max(1.8, radius * 2.9);
    }

    this.rest.clear();
    for (const bone of loaded.bonesByName.values()) {
      this.rest.set(bone, {
        p: bone.position.clone(),
        r: bone.rotation.clone(),
        s: bone.scale.clone(),
      });
    }

    if (this.grid) {
      this.grid.removeFromParent();
      this.grid.geometry.dispose();
      (this.grid.material as THREE.Material).dispose();
      this.grid = null;
    }
    const span = Math.max(2, Math.ceil(Math.max(size.x, size.z) + 2));
    this.grid = new THREE.GridHelper(span, Math.max(4, Math.round(span * 2)), 0x3f5f4a, 0x223441);
    this.grid.position.y = -(size.y / 2) - 0.015;
    this.turntableGroup.add(this.grid);

    this.emptyEl.classList.toggle('hidden', (this.model.elements?.length ?? 0) > 0);
    this.updateHighlight();
    this.renderStats();
  }

  private scheduleRebuild(delay: number): void {
    if (this.rebuildTimer) window.clearTimeout(this.rebuildTimer);
    this.rebuildTimer = window.setTimeout(() => {
      this.rebuildTimer = undefined;
      this.rebuild(true);
    }, Math.max(0, delay));
  }

  private rebuildTimer: number | undefined;

  private disposeLoaded(): void {
    if (!this.loaded) return;
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.loaded.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.geometry) geometries.add(mesh.geometry);
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      list.forEach((material) => materials.add(material));
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => {
      const map = (material as THREE.MeshLambertMaterial).map;
      if (map) map.dispose();
      material.dispose();
    });
    this.loaded.root.removeFromParent();
    this.loaded = null;
  }

  private updateCamera(): void {
    const cos = Math.cos(this.viewPitch);
    this.camera.position.set(
      Math.sin(this.viewYaw) * cos * this.viewDistance,
      Math.sin(this.viewPitch) * this.viewDistance,
      Math.cos(this.viewYaw) * cos * this.viewDistance,
    );
    this.camera.lookAt(0, 0, 0);
  }

  private applyAnimation(dt: number): void {
    const loaded = this.loaded;
    if (!loaded) return;
    for (const [bone, rest] of this.rest) {
      bone.rotation.copy(rest.r);
      bone.position.copy(rest.p);
      bone.scale.copy(rest.s);
    }
    const animation = this.activeClip ? loaded.animations.get(this.activeClip) : undefined;
    if (!animation) return;
    if (this.clipPlaying && !this.scrubbing) {
      this.clipTime = (this.clipTime + dt) % Math.max(0.001, animation.length);
    }
    this.applyChannels(loaded, animation, this.clipTime);
  }

  private applyChannels(loaded: LoadedModel, animation: ParsedAnimation, time: number): void {
    for (const [key, channel] of animation.channels) {
      const bone = loaded.bonesByName.get(key) ?? loaded.bonesByUuid.get(key);
      if (!bone) continue;
      const rest = this.rest.get(bone);
      if (!rest) continue;
      if (channel.rotation) {
        const value = samplePoints(channel.rotation, time);
        if (value) bone.rotation.set(
          rest.r.x + THREE.MathUtils.degToRad(value[0]),
          rest.r.y + THREE.MathUtils.degToRad(value[1]),
          rest.r.z + THREE.MathUtils.degToRad(value[2]),
        );
      }
      if (channel.position) {
        const value = samplePoints(channel.position, time);
        if (value) bone.position.set(rest.p.x + value[0], rest.p.y + value[1], rest.p.z + value[2]);
      }
      if (channel.scale) {
        const value = samplePoints(channel.scale, time);
        if (value) {
          const sx = Math.abs(value[0]) > 8 ? value[0] / 100 : value[0];
          const sy = Math.abs(value[1]) > 8 ? value[1] / 100 : value[1];
          const sz = Math.abs(value[2]) > 8 ? value[2] / 100 : value[2];
          bone.scale.set(rest.s.x * sx, rest.s.y * sy, rest.s.z * sz);
        }
      }
    }
  }

  private updateHighlight(): void {
    if (this.highlight) {
      this.highlight.removeFromParent();
      this.highlight.geometry.dispose();
      (this.highlight.material as THREE.Material).dispose();
      this.highlight = null;
    }
    const node = this.selectedNode();
    if (node?.kind !== 'cube' || !node.element || !this.loaded) return;
    let target: THREE.Object3D | null = null;
    this.loaded.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!target && mesh.isMesh && mesh.name === node.element!.name) target = mesh;
    });
    if (!target) return;
    this.highlight = new THREE.BoxHelper(target, 0xffd66b);
    this.scene.add(this.highlight);
  }

  private raycastSelection(clientX: number, clientY: number): void {
    if (!this.loaded) return;
    const bounds = this.canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((clientX - bounds.left) / Math.max(1, bounds.width)) * 2 - 1,
      -((clientY - bounds.top) / Math.max(1, bounds.height)) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, this.camera);
    const hits = raycaster.intersectObject(this.loaded.root, true);
    for (const hit of hits) {
      const mesh = hit.object as THREE.Mesh;
      if (!mesh.isMesh) continue;
      const element = this.model.elements?.find((el) => el.name === mesh.name) ?? null;
      if (element) {
        this.selection = { kind: 'cube', id: element.uuid! };
        this.renderOutliner();
        this.renderInspector();
        this.updateHighlight();
        return;
      }
    }
  }

  // ------------------------------------------------------------------ painter

  private resetPainter(): void {
    this.paintIndex = Math.min(this.paintIndex, Math.max(0, (this.model.textures?.length ?? 1) - 1));
    this.paintTexture.innerHTML = (this.model.textures ?? []).map((texture, index) =>
      `<option value="${index}" ${index === this.paintIndex ? 'selected' : ''}>${escapeHtml(texture.name ?? `texture_${index + 1}`)}</option>`).join('');
    this.loadTextureIntoCanvas();
  }

  private loadTextureIntoCanvas(): void {
    const index = this.paintIndex;
    const [width, height] = textureUVSize(this.model, index);
    this.paintCanvas.width = width;
    this.paintCanvas.height = height;
    const ctx = this.paintCanvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, width, height);
    const source = this.model.textures?.[index]?.source || BLANK_TEXTURE;
    const token = ++this.paintToken;
    const image = new Image();
    image.onload = () => {
      if (token !== this.paintToken) return;
      const target = this.paintCanvas.getContext('2d');
      if (!target) return;
      target.imageSmoothingEnabled = false;
      target.clearRect(0, 0, width, height);
      target.drawImage(image, 0, 0, width, height);
    };
    image.src = source;
    this.paintSizeEl.textContent = `${width}×${height}`;
    this.paintDirty = false;
  }

  private paintAt(clientX: number, clientY: number): void {
    const ctx = this.paintCanvas.getContext('2d');
    if (!ctx) return;
    const bounds = this.paintCanvas.getBoundingClientRect();
    const x = Math.floor(((clientX - bounds.left) / Math.max(1, bounds.width)) * this.paintCanvas.width);
    const y = Math.floor(((clientY - bounds.top) / Math.max(1, bounds.height)) * this.paintCanvas.height);
    const point = {
      x: Math.max(0, Math.min(this.paintCanvas.width - 1, x)),
      y: Math.max(0, Math.min(this.paintCanvas.height - 1, y)),
    };
    const previous = this.lastPaint;
    if (previous) this.paintLine(ctx, previous, point);
    else this.paintPixel(ctx, point);
    this.lastPaint = point;
    this.paintDirty = true;
    this.queueTextureCommit();
  }

  private paintPixel(ctx: CanvasRenderingContext2D, point: { x: number; y: number }): void {
    const size = Math.max(1, Number(this.paintBrush.value) || 1);
    ctx.fillStyle = this.paintColor.value;
    ctx.fillRect(point.x - Math.floor(size / 2), point.y - Math.floor(size / 2), size, size);
  }

  private paintLine(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }): void {
    const distance = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
    for (let step = 0; step <= distance; step++) {
      const t = distance > 0 ? step / distance : 0;
      this.paintPixel(ctx, {
        x: Math.round(from.x + (to.x - from.x) * t),
        y: Math.round(from.y + (to.y - from.y) * t),
      });
    }
  }

  private queueTextureCommit(): void {
    if (this.paintTimer) window.clearTimeout(this.paintTimer);
    this.paintTimer = window.setTimeout(() => {
      this.paintTimer = undefined;
      this.commitTexture();
    }, 150);
  }

  private commitTexture(): void {
    if (this.paintTimer) window.clearTimeout(this.paintTimer);
    this.paintTimer = undefined;
    if (!this.paintDirty) return;
    const texture = this.model.textures?.[this.paintIndex];
    if (!texture) return;
    texture.source = this.paintCanvas.toDataURL('image/png');
    texture.width = this.paintCanvas.width;
    texture.height = this.paintCanvas.height;
    texture.uv_width = this.paintCanvas.width;
    texture.uv_height = this.paintCanvas.height;
    this.paintDirty = false;
    this.markDirty();
    this.rebuild(true);
  }

  private fillTexture(): void {
    const ctx = this.paintCanvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = this.paintColor.value;
    ctx.fillRect(0, 0, this.paintCanvas.width, this.paintCanvas.height);
    this.paintDirty = true;
    this.commitTexture();
  }

  // ------------------------------------------------------------------ rendering

  private renderAll(): void {
    this.renderLibrary();
    this.renderOutliner();
    this.renderInspector();
    this.renderClips();
    this.renderStats();
    this.updateDirty();
  }

  private renderStats(): void {
    const stats = modelStats(this.model);
    this.statsEl.textContent = `${stats.bones} bones · ${stats.cubes} cubes · ${stats.clips} clips`;
    this.libCount.textContent = `${this.game.studioAssets.length}`;
    this.outCount.textContent = `${stats.bones + stats.cubes}`;
  }

  private renderLibrary(): void {
    const custom = this.game.studioAssets.filter((asset) => isModelSource(asset.source));
    const builtins = findAssets(this.libraryQuery);
    const rows: string[] = [];
    rows.push(`<div class="mb-lib-head">Your models <span>${custom.length}</span></div>`);
    if (custom.length) {
      for (const asset of custom) {
        rows.push(`
          <div class="mb-lib-row ${asset.key === this.assetKey ? 'active' : ''}" data-lib-load="${escapeHtml(asset.key)}" role="button" tabindex="0" title="Edit ${escapeHtml(asset.name)}">
            <span class="mb-lib-glyph">◈</span>
            <span class="mb-lib-name">${escapeHtml(asset.name)}</span>
            <button class="mb-icon" data-lib-place="${escapeHtml(asset.key)}" title="Place in world" type="button">＋</button>
            <button class="mb-icon" data-lib-export="${escapeHtml(asset.key)}" title="Export .bbmodel" type="button">⇩</button>
          </div>`);
      }
    } else {
      rows.push('<div class="mb-empty-row">Saved models appear here. New rigs are created from scratch.</div>');
    }
    rows.push(`<div class="mb-lib-head">Built-in rigs <span>${builtins.length}</span></div>`);
    rows.push('<div class="mb-lib-grid">');
    for (const asset of builtins) {
      const glyph = asset.kind === 'character' ? '☺' : asset.kind === 'creature' ? '✦' : '❖';
      rows.push(`
        <button class="mb-rig" data-lib-builtin="${escapeHtml(asset.key)}" type="button" title="Load a copy of ${escapeHtml(asset.name)}">
          <span class="mb-rig-glyph">${glyph}</span>
          <span class="mb-rig-name">${escapeHtml(asset.name)}</span>
          <span class="mb-rig-kind">${asset.kind}</span>
        </button>`);
    }
    rows.push('</div>');
    if (!builtins.length) rows.push('<div class="mb-empty-row">No built-in rig matches that search.</div>');
    this.libraryEl.innerHTML = rows.join('');
    this.libCount.textContent = `${custom.length}`;
  }

  private renderOutliner(): void {
    const tree = outlinerTree(this.model);
    const rows: string[] = [];
    const walk = (nodes: OutlinerNode[]) => {
      for (const node of nodes) {
        const cube = node.element;
        const bone = node.bone;
        const hidden = node.kind === 'cube' ? node.element?.visibility === false : node.bone?.visibility === false;
        const selected = this.selection?.id === node.id;
        const dims = cube
          ? `${fmt(cube.to[0] - cube.from[0])}×${fmt(cube.to[1] - cube.from[1])}×${fmt(cube.to[2] - cube.from[2])}`
          : `${node.children.length} item${node.children.length === 1 ? '' : 's'}`;
        rows.push(`
          <div class="mb-outrow ${selected ? 'active' : ''} ${hidden ? 'hidden-item' : ''}" data-out-id="${escapeHtml(node.id)}" data-out-kind="${node.kind}" role="button" tabindex="0" style="padding-left:${8 + node.depth * 12}px">
            <span class="mb-out-icon">${node.kind === 'bone' ? '⌁' : '▣'}</span>
            <span class="mb-out-name">${escapeHtml(node.name)}</span>
            <span class="mb-out-dims">${dims}</span>
            <button class="mb-icon" data-out-eye="${escapeHtml(node.id)}" type="button" title="${hidden ? 'Show' : 'Hide'}">${hidden ? '◌' : '◉'}</button>
          </div>`);
        if (node.children.length) walk(node.children);
      }
    };
    walk(tree);
    this.outlinerEl.innerHTML = rows.join('') || '<div class="mb-empty-row">No bones yet.</div>';
    this.outCount.textContent = `${tree.reduce((sum, node) => sum + countNodes(node), 0)}`;
  }

  private renderInspector(): void {
    const node = this.selectedNode();
    if (!node) {
      const stats = modelStats(this.model);
      this.inspectorEl.innerHTML = `
        <div class="muted mb-hint">Select a bone or cube in the outliner. Click a cube in the preview to select it too.</div>
        <div class="mb-facts">
          <div><b>${this.model.elements?.length ?? 0}</b><span>cubes</span></div>
          <div><b>${stats.bones}</b><span>bones</span></div>
          <div><b>${stats.clips}</b><span>clips</span></div>
          <div><b>${stats.textures}</b><span>textures</span></div>
        </div>`;
      return;
    }
    if (node.kind === 'cube' && node.element) {
      const cube = node.element;
      this.inspectorEl.innerHTML = `
        <div class="property"><label>Cube name</label><input class="input" data-field="name" value="${escapeHtml(cube.name ?? 'cube')}" aria-label="Cube name"></div>
        ${vecField('from', cube.from, 1, 'From')}
        ${vecField('to', cube.to, 1, 'To')}
        ${vecField('origin', cube.origin ?? [0, 0, 0], 1, 'Origin')}
        ${vecField('rotation', cube.rotation ?? [0, 0, 0], 5, 'Rotation')}
        <div class="property"><label>Inflate</label><input class="input" type="number" step="0.5" data-field="inflate" value="${fmt(cube.inflate)}" aria-label="Inflate"></div>
        <label class="mb-check"><input type="checkbox" data-field="visibility" ${cube.visibility === false ? '' : 'checked'}> Visible</label>
        <div class="mb-row-actions">
          <button class="btn ghost small" data-inspector="duplicate" type="button">Duplicate</button>
          <button class="btn ghost small danger" data-inspector="delete" type="button">Delete</button>
        </div>`;
      return;
    }
    if (node.kind === 'bone' && node.bone) {
      const bone = node.bone;
      this.inspectorEl.innerHTML = `
        <div class="mb-readonly"><span>Bone</span><b>${escapeHtml(bone.name)}</b></div>
        ${vecField('origin', bone.origin, 1, 'Origin')}
        ${vecField('rotation', bone.rotation ?? [0, 0, 0], 5, 'Rotation')}
        <label class="mb-check"><input type="checkbox" data-field="visibility" ${bone.visibility === false ? '' : 'checked'}> Visible</label>
        <div class="mb-row-actions">
          <button class="btn ghost small" data-inspector="cube" type="button">+ Cube here</button>
          <button class="btn ghost small" data-inspector="bone" type="button">+ Child bone</button>
        </div>`;
    }
  }

  private renderClips(): void {
    const clips = this.model.animations ?? [];
    const list = clips.map((clip) => `
      <button class="mb-clip ${clip.name === this.activeClip ? 'active' : ''}" data-clip="${escapeHtml(clip.name)}" type="button">
        <span class="mb-clip-name">${escapeHtml(clip.name)}</span>
        <span class="mb-clip-len">${fmt(clip.length)}s</span>
      </button>`).join('');
    const active = clips.find((clip) => clip.name === this.activeClip);
    const activeLength = Math.max(0.001, active?.length ?? 1);
    const controls = active ? `
      <div class="mb-clip-controls">
        <button class="mb-icon big" data-clip-play type="button" title="${this.clipPlaying ? 'Pause' : 'Play'}">${this.clipPlaying ? '❚❚' : '▶'}</button>
        <input type="range" data-clip-range min="0" max="${activeLength}" step="0.01" value="${Math.min(this.clipTime, activeLength)}" aria-label="Scrub clip">
        <span class="mb-clip-time" data-clip-time>${this.clipTime.toFixed(2)}s</span>
      </div>
      <div class="mb-clip-row">
        <label>Loop</label>
        <select class="input" data-clip-loop aria-label="Loop mode">
          <option value="loop" ${active.loop === 'loop' ? 'selected' : ''}>Loop</option>
          <option value="once" ${active.loop === 'once' ? 'selected' : ''}>Once</option>
          <option value="hold" ${active.loop === 'hold' ? 'selected' : ''}>Hold</option>
        </select>
        <label>Length</label>
        <input class="input" type="number" min="0.1" step="0.1" data-clip-length value="${fmt(activeLength)}" aria-label="Clip length">
        <button class="mb-icon" data-clip-delete type="button" title="Delete clip">✕</button>
      </div>` : '<div class="mb-empty-row">Add a clip to animate the rig.</div>';
    this.clipsEl.innerHTML = `<div class="mb-clip-list">${list || '<div class="mb-empty-row">No clips yet.</div>'}</div>${controls}`;
    this.syncClipUi();
  }

  private syncClipUi(): void {
    const range = this.clipsEl.querySelector<HTMLInputElement>('[data-clip-range]');
    const label = this.clipsEl.querySelector<HTMLElement>('[data-clip-time]');
    if (range && !this.scrubbing) range.value = String(this.clipTime);
    if (label) label.textContent = `${this.clipTime.toFixed(2)}s`;
  }

  // ------------------------------------------------------------------ events

  private bindStatic(): void {
    this.must('[data-mb-new]').addEventListener('click', () => this.newBlank());
    this.must('[data-mb-save]').addEventListener('click', () => this.saveToProject());
    this.must('[data-mb-export]').addEventListener('click', () => this.exportDocument());
    this.must('[data-mb-place]').addEventListener('click', () => this.placeInWorld());
    this.must('[data-mb-close]').addEventListener('click', () => {
      this.close();
      this.callbacks.onClose();
    });
    this.must('[data-mb-add-cube]').addEventListener('click', () => this.addCube());
    this.must('[data-mb-add-bone]').addEventListener('click', () => this.addBone());
    this.must('[data-mb-add-clip]').addEventListener('click', () => this.addClip());

    this.nameInput.addEventListener('input', () => {
      this.name = this.nameInput.value.trim() || 'Untitled Model';
      this.markDirty();
    });

    this.searchInput.addEventListener('input', () => {
      this.libraryQuery = this.searchInput.value;
      this.renderLibrary();
    });

    this.libraryEl.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const place = target.closest<HTMLElement>('[data-lib-place]');
      if (place) {
        event.stopPropagation();
        this.placeAsset(place.dataset.libPlace ?? '');
        return;
      }
      const exportButton = target.closest<HTMLElement>('[data-lib-export]');
      if (exportButton) {
        event.stopPropagation();
        const asset = this.game.studioAssets.find((entry) => entry.key === exportButton.dataset.libExport);
        if (asset && isModelSource(asset.source)) this.downloadAsset(asset);
        return;
      }
      const load = target.closest<HTMLElement>('[data-lib-load]');
      if (load) {
        const asset = this.game.studioAssets.find((entry) => entry.key === load.dataset.libLoad);
        if (asset && isModelSource(asset.source)) this.load(asset.source, asset.name, asset.key);
        return;
      }
      const builtin = target.closest<HTMLElement>('[data-lib-builtin]');
      if (builtin) {
        const key = builtin.dataset.libBuiltin ?? '';
        try {
          const source = cloneModel(buildAssetModel(key));
          const asset = ASSETS.find((entry) => entry.key === key);
          this.load(source, `${asset?.name ?? key} copy`);
          this.dirty = true;
          this.updateDirty();
          this.game.toast('Editing a copy. Save it to keep your changes.', 'info');
        } catch (error) {
          console.error(error);
          this.game.toast('That rig could not be loaded.', 'bad');
        }
      }
    });

    this.outlinerEl.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const eye = target.closest<HTMLElement>('[data-out-eye]');
      if (eye) {
        event.stopPropagation();
        const id = eye.dataset.outEye ?? '';
        const element = findElement(this.model, id);
        if (element) {
          element.visibility = element.visibility === false;
        } else {
          const node = this.findBoneNode(id);
          if (node) node.visibility = node.visibility === false;
        }
        this.markDirty();
        this.scheduleRebuild(0);
        this.renderOutliner();
        return;
      }
      const row = target.closest<HTMLElement>('[data-out-id]');
      if (!row) return;
      const id = row.dataset.outId ?? '';
      const kind = row.dataset.outKind === 'bone' ? 'bone' : 'cube';
      this.selection = { kind, id };
      this.renderOutliner();
      this.renderInspector();
      this.updateHighlight();
    });

    this.inspectorEl.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      const field = target.dataset.field;
      if (field) this.applyField(field, target);
    });
    this.inspectorEl.addEventListener('click', (event) => {
      const action = (event.target as HTMLElement).closest<HTMLElement>('[data-inspector]')?.dataset.inspector;
      if (action === 'duplicate') this.duplicateSelection();
      else if (action === 'delete') this.deleteSelection();
      else if (action === 'cube') this.addCube();
      else if (action === 'bone') this.addBone();
    });

    this.clipsEl.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const clipButton = target.closest<HTMLElement>('[data-clip]');
      if (clipButton) {
        this.activeClip = clipButton.dataset.clip ?? null;
        this.clipTime = 0;
        this.clipPlaying = Boolean(this.activeClip);
        this.renderClips();
        return;
      }
      if (target.closest('[data-clip-play]')) {
        this.clipPlaying = !this.clipPlaying;
        this.renderClips();
        return;
      }
      if (target.closest('[data-clip-delete]') && this.activeClip) {
        this.removeClip(this.activeClip);
      }
    });
    this.clipsEl.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      if (target.matches('[data-clip-range]')) {
        this.clipTime = Math.min(Number(target.value) || 0, this.currentClipLength());
        this.clipPlaying = false;
        this.syncClipUi();
      } else if (target.matches('[data-clip-length]') && this.activeClip) {
        const clip = this.model.animations?.find((entry) => entry.name === this.activeClip);
        if (clip) {
          clip.length = Math.max(0.1, Number(target.value) || 0.1);
          this.clipTime = Math.min(this.clipTime, clip.length);
          this.markDirty();
          this.rebuild(true);
          this.renderClips();
        }
      }
    });
    this.clipsEl.addEventListener('change', (event) => {
      const target = event.target as HTMLInputElement;
      if (target.matches('[data-clip-loop]') && this.activeClip) {
        const clip = this.model.animations?.find((entry) => entry.name === this.activeClip);
        if (clip) {
          clip.loop = target.value as BBAnimation['loop'];
          this.markDirty();
          this.rebuild(true);
        }
      }
    });
    this.clipsEl.addEventListener('pointerdown', (event) => {
      if ((event.target as HTMLElement).matches('[data-clip-range]')) this.scrubbing = true;
    });
    window.addEventListener('pointerup', () => {
      if (!this.scrubbing) return;
      this.scrubbing = false;
      this.syncClipUi();
    });

    this.turntableButton.addEventListener('click', () => {
      this.turntable = !this.turntable;
      this.turntableButton.classList.toggle('active', this.turntable);
    });
    this.must('[data-mb-reset]').addEventListener('click', () => {
      this.viewYaw = 0.72;
      this.viewPitch = 0.3;
      this.viewDistance = Math.max(1.8, this.viewDistance * 0.5 + 0.9);
      this.turntableGroup.rotation.y = 0;
    });

    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      this.canvas.setPointerCapture(event.pointerId);
      this.orbit = { x: event.clientX, y: event.clientY, moved: 0 };
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (!this.orbit) return;
      const dx = event.clientX - this.orbit.x;
      const dy = event.clientY - this.orbit.y;
      this.orbit.moved += Math.abs(dx) + Math.abs(dy);
      this.orbit.x = event.clientX;
      this.orbit.y = event.clientY;
      this.viewYaw -= dx * 0.008;
      this.viewPitch = Math.max(-0.2, Math.min(1.35, this.viewPitch + dy * 0.008));
    });
    const endOrbit = (event: PointerEvent) => {
      if (!this.orbit) return;
      const moved = this.orbit.moved;
      this.orbit = null;
      try {
        this.canvas.releasePointerCapture(event.pointerId);
      } catch { /* pointer already released */ }
      if (moved < 5) this.raycastSelection(event.clientX, event.clientY);
    };
    this.canvas.addEventListener('pointerup', endOrbit);
    this.canvas.addEventListener('pointercancel', () => { this.orbit = null; });
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.viewDistance = Math.max(0.8, Math.min(60, this.viewDistance * Math.exp(event.deltaY * 0.001)));
    }, { passive: false });

    this.paintColor.addEventListener('input', () => { /* colour is read while painting */ });
    this.paintBrush.addEventListener('change', () => { /* size is read while painting */ });
    this.paintTexture.addEventListener('change', () => {
      this.paintIndex = Number(this.paintTexture.value) || 0;
      this.loadTextureIntoCanvas();
    });
    this.must('[data-mb-fill]').addEventListener('click', () => this.fillTexture());

    this.paintCanvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      this.painting = true;
      this.lastPaint = null;
      this.paintCanvas.setPointerCapture(event.pointerId);
      this.paintAt(event.clientX, event.clientY);
    });
    this.paintCanvas.addEventListener('pointermove', (event) => {
      if (this.painting) this.paintAt(event.clientX, event.clientY);
    });
    const endPaint = (event: PointerEvent) => {
      if (!this.painting) return;
      this.painting = false;
      this.lastPaint = null;
      try {
        this.paintCanvas.releasePointerCapture(event.pointerId);
      } catch { /* pointer already released */ }
      this.commitTexture();
    };
    this.paintCanvas.addEventListener('pointerup', endPaint);
    this.paintCanvas.addEventListener('pointercancel', endPaint);
    window.addEventListener('keydown', this.onKeyDown);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.visible || event.code !== 'Escape') return;
    event.preventDefault();
    this.close();
    this.callbacks.onClose();
  };

  private findBoneNode(id: string): BBBone | null {
    const tree = outlinerTree(this.model);
    const walk = (nodes: OutlinerNode[]): BBBone | null => {
      for (const node of nodes) {
        if (node.kind === 'bone' && node.id === id) return node.bone ?? null;
        const nested = walk(node.children);
        if (nested) return nested;
      }
      return null;
    };
    return walk(tree);
  }

  private currentClipLength(): number {
    return Math.max(0.001, this.model.animations?.find((clip) => clip.name === this.activeClip)?.length ?? 1);
  }

  private must<T extends HTMLElement = HTMLElement>(selector: string): T {
    const element = this.root.querySelector<T>(selector);
    if (!element) throw new Error(`ModelWorkbench: missing ${selector}`);
    return element;
  }
}

function countNodes(node: OutlinerNode): number {
  return 1 + node.children.reduce((sum, child) => sum + countNodes(child), 0);
}

function samplePoints(points: Array<{ t: number; value: [number, number, number] }>, time: number): [number, number, number] | null {
  if (!points.length) return null;
  if (points.length === 1 || time <= points[0].t) return points[0].value;
  const last = points[points.length - 1];
  if (time >= last.t) return last.value;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (time < a.t || time > b.t) continue;
    const span = b.t - a.t;
    const t = span <= 1e-6 ? 0 : (time - a.t) / span;
    return [
      a.value[0] + (b.value[0] - a.value[0]) * t,
      a.value[1] + (b.value[1] - a.value[1]) * t,
      a.value[2] + (b.value[2] - a.value[2]) * t,
    ];
  }
  return last.value;
}
