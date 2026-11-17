import * as THREE from 'three';
import type { VoxelWorld } from '../world/VoxelWorld';
import type { TextureAtlas } from '../render/TextureAtlas';
import { tileForFace, type FaceName } from '../render/TextureAtlas';
import { block, blockById, isLiquidId, isSolidId, type BlockDef } from '../world/Blocks';
import type { AudioSystem } from '../core/Audio';
import type { Input } from '../core/Input';
import type { Inventory } from './Inventory';
import type { PlayerHandle } from '../entities/EntityManager';
import { itemIcon, itemOrNull } from '../../content/Recipes';
import { buildAssetModel } from '../../content/Models';
import { loadBlockbenchModel, ModelInstance } from '../blockbench/BBModelLoader';
import { clamp } from '../core/Utils';
import { CAMERA_MODES, cameraModeLabel, isCameraMode, type CameraMode } from './CameraModes';
import { buildHeldItemModel, type HeldCategory } from './HeldItems';
import { buildKartModel, type KartVisual } from './Karts';

const PLAYER_HALF_WIDTH = 0.3;
const PLAYER_HEIGHT = 1.8;
const CROUCH_HEIGHT = 1.52;
const EPS = 0.001;
const GRAVITY = 26;
const JUMP_SPEED = 8.6;
/** Grace window after walking off a ledge in which a jump still counts. */
const COYOTE_TIME = 0.11;
/** Grace window before landing in which a jump press is remembered. */
const JUMP_BUFFER = 0.13;

/** Base first-person pose for each held-item family. */
const HELD_POSES: Record<string, { x: number; y: number; z: number; rx: number; ry: number; rz: number }> = {
  block: { x: 0.46, y: -0.36, z: -0.78, rx: 0.08, ry: -0.48, rz: 0.06 },
  sword: { x: 0.44, y: -0.34, z: -0.74, rx: 0.06, ry: -0.22, rz: 0.02 },
  tool: { x: 0.45, y: -0.34, z: -0.74, rx: 0.06, ry: -0.2, rz: 0.02 },
  gun: { x: 0.33, y: -0.32, z: -0.66, rx: 0.02, ry: -0.04, rz: 0.01 },
  bow: { x: 0.37, y: -0.33, z: -0.7, rx: 0.04, ry: -0.1, rz: -0.02 },
  staff: { x: 0.38, y: -0.35, z: -0.72, rx: 0.05, ry: -0.08, rz: -0.02 },
  shield: { x: 0.4, y: -0.33, z: -0.7, rx: 0.02, ry: -0.18, rz: 0 },
  food: { x: 0.4, y: -0.36, z: -0.7, rx: 0.06, ry: -0.18, rz: -0.08 },
  torch: { x: 0.43, y: -0.34, z: -0.74, rx: 0.06, ry: -0.18, rz: 0 },
  potion: { x: 0.4, y: -0.36, z: -0.7, rx: 0.06, ry: -0.18, rz: -0.08 },
  armor: { x: 0.41, y: -0.35, z: -0.72, rx: 0.06, ry: -0.16, rz: 0 },
  material: { x: 0.41, y: -0.36, z: -0.7, rx: 0.06, ry: -0.18, rz: -0.05 },
  special: { x: 0.41, y: -0.36, z: -0.7, rx: 0.06, ry: -0.18, rz: -0.05 },
};

export interface PlayerHooks {
  onDamage?: (amount: number, source: string) => void;
  onDeath?: (source: string) => void;
  onLevelUp?: (level: number) => void;
  onNotify?: (message: string, kind?: 'info' | 'good' | 'warn' | 'bad') => void;
  onStep?: (blockKey: string) => void;
  /** Called when the player touches down after a fall, with the impact speed. */
  onLand?: (impact: number, blockKey: string) => void;
  /** Called when the player launches off a bounce block. */
  onBounce?: (blockKey: string, speed: number) => void;
  /** Called every frame the player stands on a checkpoint block. */
  onCheckpoint?: (x: number, y: number, z: number) => void;
  /** Called when the player breaks the surface of water. */
  onSplash?: () => void;
}

interface HeldView {
  group: THREE.Group;
  key: string;
  blockKey?: string;
  category?: HeldCategory;
  reach: number;
}

/**
 * First/third-person voxel avatar with swept AABB collision, step assist,
 * swimming, flight, hunger, air, fall damage and a chunky held-item viewmodel.
 */
export class Player implements PlayerHandle {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly inventory: Inventory;
  readonly camera: THREE.PerspectiveCamera;
  readonly group = new THREE.Group();
  readonly eyeHeight = 1.62;
  maxHealth = 20;

  yaw = 0;
  pitch = 0;
  health = 20;
  hunger = 20;
  air = 10;
  xp = 0;
  level = 0;
  coins = 0;
  onGround = false;
  sprinting = false;
  crouching = false;
  flying = false;
  thirdPerson = false;
  cameraMode: CameraMode = 'first';
  vehicleMode = false;
  vehicleStyle: 'kart' | 'car' = 'kart';
  vehicleSpeed = 0;
  /** True while riding an entity mount; physics is suspended and Game sets the seat position. */
  riding = false;
  inWater = false;
  underwater = false;
  inLava = false;
  godMode = false;
  hungerEnabled = true;
  naturalRegen = true;
  fallDamageEnabled = true;
  canFly = false;
  walkSpeed = 4.35;
  sprintSpeed = 6.1;
  eyeOffsetBob = 0;

  hooks: PlayerHooks = {};

  private world: VoxelWorld;
  private atlas: TextureAtlas;
  private audio: AudioSystem;
  private model: ModelInstance;
  private modelRoot = new THREE.Group();
  private vehicleRoot = new THREE.Group();
  private kart?: KartVisual;
  private viewModel = new THREE.Group();
  private held?: HeldView;
  private viewCache = new Map<string, HeldView>();
  /** The studio hides the held-item overlay so its orbit camera stays clean. */
  private viewmodelEnabled = true;
  private blockTextureCache = new Map<string, THREE.Texture>();
  private iconTextureCache = new Map<string, THREE.Texture>();
  private swingTime = 0;
  private swingDuration = 0.3;
  private muzzleTimer = 0;
  private bobTime = 0;
  private stepTimer = 0;
  private fallDistance = 0;
  private lastY = 0;
  private hurtTimer = 0;
  private regenTimer = 0;
  private hungerTimer = 0;
  private starveTimer = 0;
  private drownTimer = 0;
  private lavaTimer = 0;
  /** 0..1 camera shake energy; screen offset uses trauma squared. */
  private trauma = 0;
  /** Seconds of remaining ledge grace. */
  private coyote = 0;
  /** Seconds of remaining buffered jump press. */
  private jumpBuffer = 0;
  /** Squash/stretch spring state: positive stretches, negative compresses. */
  private squash = 0;
  private squashVel = 0;
  /** Block currently underfoot (null in the air), cached once per frame. */
  private surface: BlockDef | null = null;
  /** Fractional hazard damage banked from spike contact. */
  private hazardAccum = 0;
  baseFov = 75;
  private alive = true;
  private minedRecently = false;

  constructor(camera: THREE.PerspectiveCamera, world: VoxelWorld, atlas: TextureAtlas, audio: AudioSystem, inventory: Inventory) {
    this.camera = camera;
    this.world = world;
    this.atlas = atlas;
    this.audio = audio;
    this.inventory = inventory;
    this.camera.rotation.order = 'YXZ';
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();

    this.group.name = 'player';
    const loaded = loadBlockbenchModel(buildAssetModel('human:adventurer'), { name: 'Wanderer' });
    this.model = new ModelInstance(loaded);
    this.modelRoot.name = 'player-model';
    this.modelRoot.add(this.model.root);
    this.modelRoot.visible = false;
    this.group.add(this.modelRoot);
    this.vehicleRoot.name = 'vehicle';
    this.vehicleRoot.visible = false;
    this.group.add(this.vehicleRoot);
    this.buildVehicle();

    this.viewModel.name = 'held-item';
    this.viewModel.position.set(0.46, -0.36, -0.78);
    this.viewModel.rotation.set(0.08, -0.48, 0.06);
    this.camera.add(this.viewModel);

    this.lastY = this.position.y;
    this.refreshHeldItem();
  }

  isAlive(): boolean {
    return this.alive;
  }

  get height(): number {
    return this.crouching ? CROUCH_HEIGHT : PLAYER_HEIGHT;
  }

  get forward(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  }

  get flatForward(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  get eyePosition(): THREE.Vector3 {
    return new THREE.Vector3(this.position.x, this.position.y + this.eyeHeight + this.eyeOffsetBob, this.position.z);
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  spawnAt(position: THREE.Vector3, yaw = 0): void {
    this.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.alive = true;
    this.onGround = false;
    this.health = this.maxHealth;
    this.hunger = 20;
    this.air = 10;
    this.fallDistance = 0;
    this.lastY = this.position.y;
    this.hurtTimer = 0;
    this.resetFeel();
    this.regroupModel();
    this.updateCameraTransform(0);
  }

  teleport(position: THREE.Vector3): void {
    this.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.fallDistance = 0;
    this.lastY = position.y;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.surface = null;
    this.hazardAccum = 0;
  }

  private resetFeel(): void {
    this.trauma = 0;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.squash = 0;
    this.squashVel = 0;
    this.hazardAccum = 0;
    this.surface = null;
    if (this.modelRoot) this.modelRoot.scale.set(1, 1, 1);
  }

  look(dx: number, dy: number, sensitivity = 0.0022): void {
    if (!this.alive) return;
    // The side-on platformer camera is intentionally locked.
    if (this.cameraMode === 'side') return;
    this.yaw -= dx * sensitivity;
    this.pitch = clamp(this.pitch - dy * sensitivity, -Math.PI / 2 + 0.02, Math.PI / 2 - 0.02);
  }

  setYaw(yaw: number): void {
    this.yaw = yaw;
  }

  setCameraMode(mode: CameraMode): void {
    if (!isCameraMode(mode)) return;
    this.cameraMode = mode;
    this.thirdPerson = mode !== 'first';
    this.modelRoot.visible = this.thirdPerson && !this.vehicleMode && this.alive;
    this.viewModel.visible = this.viewmodelEnabled && mode === 'first' && this.alive;
    this.vehicleRoot.visible = this.vehicleMode;
  }

  cycleCameraMode(): CameraMode {
    const index = CAMERA_MODES.findIndex((mode) => mode.key === this.cameraMode);
    const next = CAMERA_MODES[(index + 1) % CAMERA_MODES.length];
    this.setCameraMode(next.key);
    return next.key;
  }

  get cameraModeLabel(): string {
    return cameraModeLabel(this.cameraMode);
  }

  toggleThirdPerson(): void {
    this.setCameraMode(this.thirdPerson ? 'first' : 'third');
  }

  setVehicleMode(enabled: boolean, style: 'kart' | 'car' = 'kart'): void {
    this.vehicleMode = enabled;
    this.vehicleStyle = style;
    this.vehicleSpeed = 0;
    this.vehicleRoot.visible = enabled;
    if (enabled) {
      this.buildVehicle();
      this.setCameraMode('third');
    } else {
      this.setCameraMode(this.cameraMode);
      this.modelRoot.visible = this.cameraMode !== 'first' && this.alive;
    }
  }

  toggleVehicleMode(): boolean {
    this.setVehicleMode(!this.vehicleMode, this.vehicleStyle);
    return this.vehicleMode;
  }

  private buildVehicle(): void {
    this.vehicleRoot.clear();
    const visual = buildKartModel({
      body: this.vehicleStyle === 'car' ? '#d9b33f' : '#e8552f',
      accent: this.vehicleStyle === 'car' ? '#2a2f35' : '#f0f4f6',
      suit: this.vehicleStyle === 'car' ? '#8a5a32' : '#2f5fa6',
      helmet: '#f0f4f6',
    });
    this.kart = visual;
    this.vehicleRoot.add(visual.root);
    this.vehicleRoot.rotation.order = 'YXZ';
  }

  toggleFly(): boolean {
    if (!this.canFly) {
      this.hooks.onNotify?.('Flight is disabled in this world.', 'warn');
      return false;
    }
    this.flying = !this.flying;
    this.velocity.set(0, 0, 0);
    this.hooks.onNotify?.(this.flying ? 'Flight enabled.' : 'Flight disabled.', 'info');
    return true;
  }

  setMining(active: boolean): void {
    this.minedRecently = active;
    if (active) this.model.setBase('mine');
    else if (this.model.hasAnimation('idle')) this.model.setBase('idle');
  }

  swing(power = 1): void {
    if (this.swingTime > 0) return;
    this.swingTime = this.swingDuration;
    this.addTrauma(power * 0.05);
  }

  /** Add camera-shake energy. Accepts 0..1; the offset curve is quadratic. */
  addTrauma(amount: number): void {
    this.trauma = Math.max(0, Math.min(1, this.trauma + amount));
  }

  /** Impulse the squash/stretch spring. Positive stretches, negative compresses. */
  addSquash(amount: number): void {
    this.squash = clamp(this.squash + amount, -0.34, 0.42);
  }

  /** Pop the muzzle flash on the current held gun/staff for a couple frames. */
  flashMuzzle(): void {
    const flash = this.held?.group.userData.flash as THREE.Object3D | undefined;
    if (!flash) return;
    flash.visible = true;
    this.muzzleTimer = 0.055;
  }

  playAction(name: string): void {
    if (this.model.hasAnimation(name)) this.model.play(name, { once: true, overlay: true });
  }

  addXp(amount: number): void {
    this.xp += Math.max(0, Math.round(amount));
    const need = this.xpForNext();
    while (this.xp >= need) {
      this.xp -= need;
      this.level += 1;
      this.hooks.onLevelUp?.(this.level);
      this.hooks.onNotify?.(`Level ${this.level} reached.`, 'good');
      this.audio.play('levelup');
      this.heal(2);
    }
  }

  xpForNext(): number {
    return 40 + this.level * 28;
  }

  heal(amount: number): void {
    if (!this.alive) return;
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  /** Permanent max-health gain used by run-based modes such as Nightfall. */
  raiseMaxHealth(amount: number): void {
    this.maxHealth += amount;
    this.heal(amount);
  }

  feed(amount: number): void {
    this.hunger = Math.min(20, this.hunger + amount);
  }

  addCoins(amount: number): void {
    this.coins = Math.max(0, this.coins + amount);
  }

  damage(amount: number, source = 'The world'): boolean {
    if (!this.alive || this.godMode || amount <= 0) return false;
    const armor = this.inventory.armorMultiplier();
    let dmg = amount * armor;
    const held = this.inventory.selectedDef;
    if (held?.toolType === 'shield') dmg *= 0.7;
    dmg = Math.max(0.5, Math.round(dmg * 10) / 10);
    this.health = Math.max(0, this.health - dmg);
    this.hurtTimer = 0.45;
    this.addTrauma(Math.min(0.8, 0.26 + dmg * 0.035));
    this.addSquash(-Math.min(0.14, 0.03 + dmg * 0.01));
    this.inventory.damageArmor(1);
    this.audio.play('hurt', 1);
    this.hooks.onDamage?.(dmg, source);
    if (this.health <= 0) this.die(source);
    return true;
  }

  die(source: string): void {
    if (!this.alive) return;
    this.alive = false;
    this.velocity.set(0, 0, 0);
    this.model.play('death', { once: true });
    this.audio.play('lose');
    this.hooks.onDeath?.(source);
  }

  revive(): void {
    this.alive = true;
    this.health = this.maxHealth;
    this.hunger = 20;
    this.air = 10;
    this.velocity.set(0, 0, 0);
    this.hurtTimer = 0;
    this.fallDistance = 0;
    this.resetFeel();
  }

  setViewmodelEnabled(enabled: boolean): void {
    this.viewmodelEnabled = enabled;
    this.viewModel.visible = enabled && !this.thirdPerson && this.alive;
  }

  refreshHeldItem(): void {
    const stack = this.inventory.selected;
    const key = stack?.item ?? '';
    if (this.held?.key === key) return;
    if (this.held) {
      // Keep the model in viewCache: disposing it here would leave the cache
      // holding dead geometry, so switching back to the item drew nothing.
      this.viewModel.remove(this.held.group);
    }
    this.viewModel.clear();
    this.held = undefined;
    if (!key) return;

    const cached = this.viewCache.get(key);
    if (cached) {
      this.viewModel.add(cached.group);
      this.held = cached;
      return;
    }

    const def = itemOrNull(key);
    const group = new THREE.Group();
    group.name = `held-${key}`;
    let category: HeldCategory | undefined;
    let reach = 0.8;
    // Torches and lanterns are block items, but a cube reads badly in hand;
    // give them the proper modelled versions instead.
    const handHeldBlock = key === 'torch' || key === 'lantern';
    if (def?.block && !handHeldBlock) {
      const cube = this.makeBlockCube(def.block, 0.22);
      cube.position.set(0, 0, 0);
      cube.rotation.set(0.32, 0.68, 0.12);
      group.add(cube);
    } else if (def) {
      const model = buildHeldItemModel(def);
      if (model) {
        group.add(model.group);
        category = model.category;
        reach = model.reach;
        group.userData.flash = model.group.userData.flash;
        group.userData.muzzle = model.muzzle;
      } else {
        const tex = this.iconTexture(key);
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
        const sprite = new THREE.Sprite(mat);
        sprite.scale.set(0.36, 0.36, 1);
        sprite.renderOrder = 10;
        group.add(sprite);
        group.rotation.set(-0.25, -0.35, -0.35);
      }
    }
    const entry: HeldView = { group, key, blockKey: def?.block, category, reach };
    this.viewCache.set(key, entry);
    this.viewModel.add(group);
    this.held = entry;
  }

  private makeBlockCube(blockKey: string, size: number): THREE.Mesh {
    const def = block(blockKey);
    const faces: FaceName[] = ['east', 'west', 'top', 'bottom', 'south', 'north'];
    const mats = faces.map((face) => {
      const tile = tileForFace(def, face) ?? def.tiles.side ?? def.key;
      return new THREE.MeshLambertMaterial({ map: this.blockTexture(tile) });
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), mats);
    return mesh;
  }

  private blockTexture(tile: string): THREE.Texture {
    const cached = this.blockTextureCache.get(tile);
    if (cached) return cached;
    const tex = new THREE.CanvasTexture(this.atlas.getTileCanvas(tile));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.blockTextureCache.set(tile, tex);
    return tex;
  }

  private iconTexture(key: string): THREE.Texture {
    const cached = this.iconTextureCache.get(key);
    if (cached) return cached;
    const tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    const img = new Image();
    img.onload = () => {
      tex.image = img;
      tex.needsUpdate = true;
    };
    img.src = itemIcon(key, this.atlas);
    this.iconTextureCache.set(key, tex);
    return tex;
  }

  update(dt: number, input: Input, opts: { paused: boolean } = { paused: false }): void {
    if (!this.alive) {
      this.velocity.set(0, 0, 0);
      this.updateCameraTransform(dt);
      return;
    }
    if (this.riding) {
      // Position and facing are driven by the mount; keep the camera live.
      this.velocity.set(0, 0, 0);
      this.fallDistance = 0;
      this.onGround = true;
      this.lastY = this.position.y;
      this.updateCameraTransform(dt);
      return;
    }
    if (this.vehicleMode) {
      this.updateVehicle(dt, input, opts);
      return;
    }

    const forward = this.flatForward;
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    let moveX = 0;
    let moveZ = 0;
    if (!opts.paused) {
      if (input.down('KeyW')) { moveX += forward.x; moveZ += forward.z; }
      if (input.down('KeyS')) { moveX -= forward.x; moveZ -= forward.z; }
      if (input.down('KeyD')) { moveX += right.x; moveZ += right.z; }
      if (input.down('KeyA')) { moveX -= right.x; moveZ -= right.z; }
    }
    if (this.cameraMode === 'side' && !opts.paused) {
      // Screen-relative platformer movement: A/D run across the stage.
      moveX = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
      moveZ = 0;
      if (moveX !== 0) this.yaw = moveX > 0 ? -Math.PI / 2 : Math.PI / 2;
    }
    const moving = moveX !== 0 || moveZ !== 0;
    const len = Math.hypot(moveX, moveZ) || 1;
    if (moving) {
      moveX /= len;
      moveZ /= len;
    }

    const wantSprint = !opts.paused && input.down('ShiftLeft') && moving && !this.crouching;
    const wantCrouch = !opts.paused && (input.down('ControlLeft') || input.down('ControlRight'));
    if (wantCrouch !== this.crouching) {
      if (!wantCrouch && !this.canStand()) {
        // keep crouching under a low ceiling
      } else {
        this.crouching = wantCrouch;
      }
    }
    this.sprinting = wantSprint && !this.crouching && this.hunger > 3;

    // Ledge grace: refresh while grounded, then let it run out in the air.
    if (this.onGround) this.coyote = COYOTE_TIME;
    else this.coyote = Math.max(0, this.coyote - dt);

    const jumpPressed = !opts.paused && input.consume('Space');
    if (jumpPressed) this.jumpBuffer = JUMP_BUFFER;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    if (jumpPressed && this.flying) {
      this.velocity.y = 7;
    } else if (jumpPressed && this.inWater && !this.flying) {
      this.velocity.y = 4.4;
    } else if (this.jumpBuffer > 0 && this.coyote > 0 && !this.flying && !this.inWater) {
      this.velocity.y = JUMP_SPEED;
      this.onGround = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.addTrauma(0.06);
      this.addSquash(0.2);
      this.audio.play('jump');
    }

    const wasFlying = this.flying;
    if (wasFlying) {
      const flySpeed = this.sprinting ? 17 : 10.5;
      this.velocity.x = moveX * flySpeed;
      this.velocity.z = moveZ * flySpeed;
      let vy = 0;
      if (!opts.paused && input.down('Space')) vy += 7.5;
      if (!opts.paused && (input.down('ControlLeft') || input.down('ControlRight'))) vy -= 7.5;
      this.velocity.y += (vy - this.velocity.y) * Math.min(1, dt * 12);
      if (!moving) {
        this.velocity.x *= Math.pow(0.0015, dt);
        this.velocity.z *= Math.pow(0.0015, dt);
      }
    } else {
      // Ground materials: turbo strips speed you up, ice keeps you sliding.
      const surface = this.onGround ? this.surface : null;
      const speedMul = surface?.speedMultiplier ?? 1;
      const grip = surface?.friction ?? 1;
      const maxSpeed = (this.crouching ? 1.9 : this.sprinting ? this.sprintSpeed : this.walkSpeed)
        * speedMul * (this.inWater ? 0.62 : 1);
      const accel = this.onGround ? 16 * grip : this.inWater ? 7 : 4.2;
      const targetX = moveX * maxSpeed;
      const targetZ = moveZ * maxSpeed;
      this.velocity.x += (targetX - this.velocity.x) * Math.min(1, accel * dt);
      this.velocity.z += (targetZ - this.velocity.z) * Math.min(1, accel * dt);
      if (!moving && this.onGround) {
        const brake = Math.pow(0.0009, dt * grip);
        this.velocity.x *= brake;
        this.velocity.z *= brake;
      }

      const inWaterNow = this.checkWater();
      const gravity = inWaterNow ? 5.2 : GRAVITY;
      this.velocity.y -= gravity * dt;
      if (inWaterNow) {
        this.velocity.y = Math.max(this.velocity.y, -3.6);
        if (!opts.paused && input.down('Space')) this.velocity.y = Math.min(this.velocity.y + 16 * dt, 3.1);
        this.velocity.y *= Math.pow(0.6, dt);
      }
      this.velocity.y = Math.max(this.velocity.y, -46);
    }

    if (!this.flying) {
      this.fallDistance = this.velocity.y < -0.5 ? this.fallDistance + Math.max(0, this.lastY - this.position.y) : 0;
    } else {
      this.fallDistance = 0;
    }
    this.lastY = this.position.y;

    const dx = this.velocity.x * dt;
    const dz = this.velocity.z * dt;
    const wasGrounded = this.onGround;
    const impactVelocity = this.velocity.y;
    this.onGround = false;
    this.groundProbe();
    if (this.flying) {
      this.moveAxis('x', dx);
      this.moveAxis('z', dz);
      this.moveAxis('y', this.velocity.y * dt);
      this.onGround = false;
    } else if (this.inWater) {
      this.moveAxis('x', dx);
      this.moveAxis('z', dz);
      this.moveAxis('y', this.velocity.y * dt);
      this.groundProbe();
    } else {
      this.moveHorizontal(dx, dz);
      this.moveAxis('y', this.velocity.y * dt);
      this.groundProbe();
    }

    // Cache the block underfoot for surface traits (bounce / speed / spikes / save).
    this.surface = this.onGround && !this.flying ? this.readSurface() : null;

    if (!this.flying && this.onGround && this.fallDistance > 3.6 && !this.inWater) {
      if (this.fallDamageEnabled) {
        const dmg = Math.max(0, Math.floor((this.fallDistance - 3.2) * 1.25));
        if (dmg > 0) {
          this.damage(dmg, 'Fall damage');
          this.audio.play('land');
        }
      }
      this.fallDistance = 0;
    }
    if (this.onGround && !wasGrounded && !this.inWater && impactVelocity < -3.4) {
      const floor = this.world.getBlock(this.position.x, this.position.y - 0.15, this.position.z);
      const landing = Math.abs(impactVelocity);
      this.hooks.onLand?.(landing, floor ? blockById(floor).key : '');
      this.addSquash(-Math.min(0.24, 0.06 + landing * 0.014));
      if (impactVelocity < -6) {
        this.audio.play('land');
        this.addTrauma(Math.min(0.36, 0.1 + landing * 0.018));
      }
    }

    // Gameplay surface traits.
    const pad = this.surface;
    if (pad?.bounce && this.onGround && !wasGrounded) {
      this.velocity.y = pad.bounce;
      this.onGround = false;
      this.surface = null;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.addSquash(0.34);
      this.addTrauma(0.12);
      this.hooks.onBounce?.(pad.key, pad.bounce);
    }
    if (pad?.checkpoint && this.onGround) {
      this.hooks.onCheckpoint?.(
        Math.floor(this.position.x) + 0.5,
        Math.floor(this.position.y) + 0.02,
        Math.floor(this.position.z) + 0.5,
      );
    }
    if (pad?.damagePerSecond && this.onGround) {
      this.hazardAccum += pad.damagePerSecond * dt;
      if (this.hazardAccum >= 1) {
        const dmg = Math.floor(this.hazardAccum);
        this.hazardAccum -= dmg;
        this.damage(dmg, 'Spikes');
      }
    } else if (this.hazardAccum > 0) {
      this.hazardAccum = Math.max(0, this.hazardAccum - dt * 4);
    }

    // Environmental checks.
    const wasInWater = this.inWater;
    this.inWater = this.checkWater();
    if (!wasInWater && this.inWater) {
      this.audio.play('splash');
      this.hooks.onSplash?.();
    }
    this.inLava = this.checkLava();
    const eyeBlock = this.world.getBlock(this.position.x, this.position.y + this.eyeHeight, this.position.z);
    this.underwater = isLiquidId(eyeBlock) && blockById(eyeBlock).key === 'water';
    if (this.inLava) {
      this.lavaTimer -= dt;
      if (this.lavaTimer <= 0) {
        this.lavaTimer = 0.8;
        this.damage(4, 'Lava');
        this.audio.play('hurt', 2);
      }
    } else {
      this.lavaTimer = 0;
    }

    if (this.underwater) {
      this.air = Math.max(0, this.air - dt * 1.35);
      if (this.air <= 0) {
        this.drownTimer += dt;
        if (this.drownTimer > 1.2) {
          this.drownTimer = 0;
          this.damage(2, 'Drowning');
        }
      }
    } else {
      this.air = Math.min(10, this.air + dt * 5);
      this.drownTimer = 0;
    }

    this.updateVitals(dt);
    this.updateMovementFx(dt, moving);
    this.updateViewmodel(dt);
    this.updateModel(dt);

    if (this.position.y < -12) {
      this.damage(1000, 'The void');
    }

    this.updateCameraTransform(dt);
  }

  private updateVehicle(dt: number, input: Input, opts: { paused: boolean }): void {
    const drive = !opts.paused;
    const throttle = drive && input.down('KeyW');
    const brake = drive && input.down('KeyS');
    const boost = drive && input.down('ShiftLeft');
    const steer = drive ? (input.down('KeyA') ? 1 : 0) - (input.down('KeyD') ? 1 : 0) : 0;
    const maxForward = boost ? 30 : 20;
    const target = throttle ? maxForward : brake ? -7.5 : 0;
    const accel = throttle ? (boost ? 18 : 11) : 16;
    const delta = target - this.vehicleSpeed;
    this.vehicleSpeed += clamp(delta, -accel * dt, accel * dt);
    if (!throttle && !brake) this.vehicleSpeed *= Math.pow(0.35, dt);
    if (Math.abs(this.vehicleSpeed) < 0.04) this.vehicleSpeed = 0;

    if (steer !== 0 && Math.abs(this.vehicleSpeed) > 0.6) {
      const grip = clamp(Math.abs(this.vehicleSpeed) / 15, 0.35, 1.25);
      this.yaw += steer * dt * 1.85 * grip * Math.sign(this.vehicleSpeed || 1);
    }
    this.sprinting = boost && throttle;
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    this.velocity.x = forwardX * this.vehicleSpeed;
    this.velocity.z = forwardZ * this.vehicleSpeed;
    this.velocity.y -= GRAVITY * dt;
    this.velocity.y = Math.max(this.velocity.y, -46);

    this.onGround = false;
    this.groundProbe();
    this.moveHorizontal(this.velocity.x * dt, this.velocity.z * dt);
    this.moveAxis('y', this.velocity.y * dt);
    this.groundProbe();
    this.inWater = this.checkWater();
    this.inLava = this.checkLava();
    this.fallDistance = 0;

    this.updateVitals(dt);
    this.updateMovementFx(dt, Math.abs(this.vehicleSpeed) > 0.4);
    this.vehicleRoot.position.set(this.position.x, this.position.y, this.position.z);
    this.vehicleRoot.rotation.y = this.yaw;
    this.vehicleRoot.rotation.z = -steer * Math.min(0.08, Math.abs(this.vehicleSpeed) * 0.004);
    if (this.kart) {
      for (const wheel of this.kart.wheels) wheel.rotation.x -= this.vehicleSpeed * dt * 2.6;
      for (const wheel of this.kart.frontWheels) wheel.rotation.y = steer * 0.42;
      for (const light of this.kart.brakeLights) light.scale.y = brake ? 1.8 : 1;
      for (const flame of this.kart.flames) flame.visible = boost && throttle;
      this.kart.root.rotation.x = Math.sin(this.bobTime * 2) * 0.006;
    }
    this.modelRoot.visible = false;
    this.vehicleRoot.visible = true;
    this.updateCameraTransform(dt);
  }

  private updateVitals(dt: number): void {
    if (this.hungerEnabled) {
      const drain = this.sprinting ? 0.075 : this.speed > 0.5 ? 0.028 : 0.008;
      this.hunger = Math.max(0, this.hunger - drain * dt);
      if (this.hunger <= 0) {
        this.starveTimer += dt;
        if (this.starveTimer > 3.4) {
          this.starveTimer = 0;
          this.damage(1, 'Hunger');
        }
      } else {
        this.starveTimer = 0;
      }
    }
    if (this.naturalRegen && this.hunger > 15 && this.health < this.maxHealth) {
      this.regenTimer += dt;
      if (this.regenTimer >= 4.2) {
        this.regenTimer = 0;
        this.heal(1);
        this.hunger = Math.max(0, this.hunger - 0.5);
      }
    } else {
      this.regenTimer = 0;
    }
    if (this.hurtTimer > 0) this.hurtTimer -= dt;
    if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - dt * 1.7);
    if (this.squash !== 0 || this.squashVel !== 0) {
      // Critically-ish damped spring back to the rest pose.
      this.squashVel += -this.squash * 260 * dt;
      this.squashVel *= Math.exp(-16 * dt);
      this.squash += this.squashVel * dt;
      if (Math.abs(this.squash) < 0.0015 && Math.abs(this.squashVel) < 0.01) {
        this.squash = 0;
        this.squashVel = 0;
      }
    }
    if (this.hungerTimer > 0) this.hungerTimer -= dt;
  }

  private updateMovementFx(dt: number, moving: boolean): void {
    if (!this.onGround || !moving || this.flying) {
      this.stepTimer = 0;
      return;
    }
    this.bobTime += dt * (this.sprinting ? 13 : 9.5);
    const speed = this.speed;
    if (speed < 0.4) return;
    this.stepTimer -= dt * (this.sprinting ? 1.4 : 1);
    if (this.stepTimer <= 0) {
      this.stepTimer = 0.42;
      const below = this.world.getBlock(this.position.x, this.position.y - 0.15, this.position.z);
      if (below) {
        const def = blockById(below);
        this.hooks.onStep?.(def.key);
        this.audio.play('step', def.sound === 'stone' ? 0 : def.sound === 'wood' ? 1 : def.sound === 'sand' ? 2 : 3);
      }
    }
  }

  private updateModel(dt: number): void {
    this.modelRoot.position.copy(this.position);
    this.modelRoot.rotation.y = this.yaw + Math.PI;
    const sy = 1 + this.squash;
    const sxz = 1 - this.squash * 0.55;
    this.modelRoot.scale.set(sxz, sy, sxz);
    this.modelRoot.visible = this.thirdPerson && !this.vehicleMode && this.alive;
    this.vehicleRoot.visible = this.vehicleMode;
    if (!this.thirdPerson || this.vehicleMode) return;
    if (this.minedRecently) this.model.setBase('mine');
    else if (!this.onGround && !this.flying) this.model.setBase('jump');
    else if (this.speed > 0.6) this.model.setBase(this.sprinting ? 'run' : 'walk');
    else this.model.setBase('idle');
    this.model.update(dt);
  }

  private updateViewmodel(dt: number): void {
    if (!this.held) return;
    if (this.swingTime > 0) this.swingTime = Math.max(0, this.swingTime - dt);
    const t = this.swingTime / this.swingDuration;
    const swing = Math.sin((1 - t) * Math.PI * 1.5) * (t > 0 ? 1 : 0);
    const bob = this.speed > 0.4 && this.onGround ? Math.sin(this.bobTime) * 0.018 : 0;
    const sway = this.speed > 0.4 && this.onGround ? Math.cos(this.bobTime * 0.5) * 0.012 : 0;
    const cat = this.held.category;
    const pose = HELD_POSES[cat ?? 'block'];
    let x = pose.x + sway;
    let y = pose.y + bob;
    let z = pose.z;
    let rx = pose.rx;
    let ry = pose.ry;
    let rz = pose.rz;

    if (swing > 0) {
      switch (cat) {
        case 'gun':
          z += swing * 0.1;
          y += swing * 0.025;
          rx += swing * 0.18;
          break;
        case 'bow':
          z += swing * 0.05;
          rx += swing * 0.12;
          break;
        case 'staff':
          z += swing * 0.14;
          rx += swing * 0.24;
          ry += swing * 0.12;
          break;
        case 'sword':
          x -= swing * 0.1;
          y += swing * 0.05;
          z += swing * 0.14;
          rx -= swing * 0.55;
          rz -= swing * 1.15;
          break;
        case 'tool':
          y += swing * 0.04;
          z += swing * 0.08;
          rx -= swing * 0.9;
          rz -= swing * 0.35;
          break;
        case 'food':
        case 'potion':
          y += swing * 0.1;
          rx -= swing * 0.7;
          break;
        default:
          y += swing * -0.16;
          z += swing * 0.12;
          rx -= swing * 0.9;
          ry += swing * 0.35;
          rz -= swing * 0.25;
          break;
      }
    }

    this.viewModel.position.set(x, y, z);
    this.viewModel.rotation.set(rx, ry, rz);
    if (this.held.blockKey) {
      // subtle idle rotation
      this.held.group.rotation.y += dt * 0.16;
    }

    const flash = this.held.group.userData.flash as THREE.Object3D | undefined;
    if (this.muzzleTimer > 0) {
      this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
      if (flash) {
        flash.visible = this.muzzleTimer > 0;
        if (flash.visible) {
          flash.rotation.z += dt * 26;
          flash.scale.setScalar(0.85 + Math.random() * 0.45);
        }
      }
    } else if (flash?.visible) {
      flash.visible = false;
    }
  }

  private updateCameraTransform(dt: number): void {
    const eye = this.eyePosition;
    let targetPos = eye.clone();
    let roll = 0;
    let camPitch = this.pitch;
    let camYaw = this.yaw;
    const mode = this.cameraMode;

    if (mode === 'first') {
      const bob = this.speed > 0.4 && this.onGround ? Math.sin(this.bobTime * 2) * 0.028 : 0;
      const lateral = this.speed > 0.4 && this.onGround ? Math.cos(this.bobTime) * 0.016 : 0;
      targetPos.y += bob;
      targetPos.x += lateral * Math.cos(this.yaw);
      targetPos.z -= lateral * Math.sin(this.yaw);
      roll = this.speed > 0.4 && this.onGround ? Math.sin(this.bobTime) * 0.0045 : 0;
    } else {
      let distance = 3.6;
      if (mode === 'isometric') {
        distance = 9.5;
        camPitch = -0.72;
      } else if (mode === 'topdown') {
        distance = 15;
        camPitch = -1.32;
      } else if (mode === 'side') {
        distance = 9.5;
        camPitch = -0.12;
        camYaw = 0;
      } else if (this.vehicleMode) {
        distance = 6.6;
        camPitch = -0.2;
      }
      const back = new THREE.Vector3(
        Math.sin(camYaw) * Math.cos(camPitch),
        -Math.sin(camPitch),
        Math.cos(camYaw) * Math.cos(camPitch),
      );
      const origin = eye.clone();
      let dist = distance;
      const hit = this.world.raycast(origin, back, distance);
      if (hit) dist = Math.max(0.55, hit.distance - 0.22);
      targetPos = origin.clone().addScaledVector(back, dist);
      if (mode === 'third' || this.vehicleMode) targetPos.y += 0.15;
    }
    if (this.trauma > 0.001) {
      // Quadratic falloff: small hits barely register, heavy ones kick.
      const s = this.trauma * this.trauma * 0.34;
      targetPos.x += (Math.random() - 0.5) * s;
      targetPos.y += (Math.random() - 0.5) * s;
      targetPos.z += (Math.random() - 0.5) * s;
      roll += (Math.random() - 0.5) * s * 0.6;
    }
    this.camera.position.copy(targetPos);
    this.camera.rotation.set(camPitch, camYaw, roll, 'YXZ');
    const fovBoost = this.sprinting ? (this.vehicleMode ? 10 : 7) : 0;
    const targetFov = this.baseFov + fovBoost - (this.underwater ? 4 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6 || 1);
      this.camera.updateProjectionMatrix();
    }
    this.eyeOffsetBob = 0;
    this.viewModel.visible = this.viewmodelEnabled && mode === 'first' && !this.vehicleMode && this.alive;
    this.modelRoot.visible = mode !== 'first' && !this.vehicleMode && this.alive;
    this.vehicleRoot.visible = this.vehicleMode;
  }

  private regroupModel(): void {
    this.modelRoot.visible = this.thirdPerson;
  }

  private canStand(): boolean {
    const y = this.position.y + CROUCH_HEIGHT;
    const h = PLAYER_HEIGHT - CROUCH_HEIGHT;
    return !this.boxCollides(this.position.x, y, this.position.z, PLAYER_HALF_WIDTH, h);
  }

  private checkWater(): boolean {
    const y = this.position.y + 0.3;
    return isLiquidId(this.world.getBlock(this.position.x, y, this.position.z)) && blockById(this.world.getBlock(this.position.x, y, this.position.z)).key === 'water';
  }

  private checkLava(): boolean {
    const y = this.position.y + 0.2;
    const id = this.world.getBlock(this.position.x, y, this.position.z);
    return id !== 0 && blockById(id).key === 'lava';
  }

  /** The block directly underfoot, or null over air/liquids. */
  private readSurface(): BlockDef | null {
    const id = this.world.getBlock(this.position.x, this.position.y - 0.15, this.position.z);
    return id ? blockById(id) : null;
  }

  private groundProbe(): boolean {
    if (this.velocity.y > 0.1) return false;
    if (this.boxCollides(this.position.x, this.position.y - 0.08, this.position.z, PLAYER_HALF_WIDTH, this.height)) {
      this.onGround = true;
      if (this.velocity.y < 0) this.velocity.y = 0;
      return true;
    }
    return false;
  }

  private boxCollides(x: number, y: number, z: number, half: number, height: number): boolean {
    const minX = Math.floor(x - half + EPS);
    const maxX = Math.floor(x + half - EPS);
    const minY = Math.floor(y + EPS);
    const maxY = Math.floor(y + height - EPS);
    const minZ = Math.floor(z - half + EPS);
    const maxZ = Math.floor(z + half - EPS);
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (isSolidId(this.world.getBlock(bx, by, bz))) return true;
        }
      }
    }
    return false;
  }

  private moveAxis(axis: 'x' | 'y' | 'z', amount: number): boolean {
    if (amount === 0) return false;
    this.position[axis] += amount;
    const half = PLAYER_HALF_WIDTH;
    const height = this.height;
    const minX = Math.floor(this.position.x - half + EPS);
    const maxX = Math.floor(this.position.x + half - EPS);
    const minY = Math.floor(this.position.y + EPS);
    const maxY = Math.floor(this.position.y + height - EPS);
    const minZ = Math.floor(this.position.z - half + EPS);
    const maxZ = Math.floor(this.position.z + half - EPS);
    let collided = false;
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (!isSolidId(this.world.getBlock(bx, by, bz))) continue;
          collided = true;
          if (axis === 'x') {
            if (amount > 0) this.position.x = Math.min(this.position.x, bx - half - EPS);
            else this.position.x = Math.max(this.position.x, bx + 1 + half + EPS);
            this.velocity.x = 0;
          } else if (axis === 'z') {
            if (amount > 0) this.position.z = Math.min(this.position.z, bz - half - EPS);
            else this.position.z = Math.max(this.position.z, bz + 1 + half + EPS);
            this.velocity.z = 0;
          } else {
            if (amount > 0) {
              this.position.y = Math.min(this.position.y, by - height - EPS);
            } else {
              this.position.y = Math.max(this.position.y, by + 1 + EPS);
              this.onGround = true;
            }
            this.velocity.y = 0;
          }
        }
      }
    }
    return collided;
  }

  private moveHorizontal(dx: number, dz: number): void {
    if (this.flying) {
      this.moveAxis('x', dx);
      this.moveAxis('z', dz);
      return;
    }
    const startX = this.position.x;
    const startZ = this.position.z;
    const wanted = Math.hypot(dx, dz);
    this.moveAxis('x', dx);
    this.moveAxis('z', dz);
    const moved = Math.hypot(this.position.x - startX, this.position.z - startZ);
    if (!this.onGround || wanted < 1e-5 || moved > wanted * 0.42) return;

    // Try stepping up one block.
    const save = this.position.clone();
    const saveVel = this.velocity.clone();
    const saveGround = this.onGround;
    this.position.y += 1.03;
    if (!this.boxCollides(this.position.x, this.position.y, this.position.z, PLAYER_HALF_WIDTH, this.height)) {
      this.moveAxis('x', dx);
      this.moveAxis('z', dz);
      this.moveAxis('y', -1.05);
      const stepped = Math.hypot(this.position.x - startX, this.position.z - startZ);
      if (stepped > moved + 0.03) {
        this.onGround = true;
        return;
      }
    }
    this.position.copy(save);
    this.velocity.copy(saveVel);
    this.onGround = saveGround;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.camera.remove(this.viewModel);
    this.model.dispose();
    for (const tex of this.blockTextureCache.values()) tex.dispose();
    for (const tex of this.iconTextureCache.values()) tex.dispose();
    for (const view of this.viewCache.values()) {
      view.group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry?.dispose();
        // Held-item models share a module-level material cache; disposing
        // those would break the models after a session restart. Only the
        // per-block cube owns throwaway materials.
        if (!view.blockKey) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) mat?.dispose();
      });
    }
  }
}
