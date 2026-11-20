import { readGamepad, type PadAction } from './Gamepad';

/**
 * Keyboard, mouse and gamepad state. Game actions are sampled per frame.
 * UI key handling lives in the UI layer; this class only tracks raw state.
 *
 * Gamepads are polled into the same virtual key/mouse state the keyboard and
 * touch overlay use, so gameplay code does not need a third input path.
 */
export class Input {
  readonly keys = new Set<string>();
  readonly pressed = new Set<string>();
  readonly mouse = { x: 0, y: 0, dx: 0, dy: 0, left: false, right: false, middle: false };
  readonly mousePressed = new Set<number>();
  wheel = 0;
  locked = false;
  enabled = true;
  /**
   * Touch devices use on-screen controls and never take pointer lock. Look
   * deltas are written directly into `mouse.dx/dy` by the touch overlay.
   */
  touchMode = false;

  /** Auto-detect pads unless the player turns gamepad support off. */
  gamepadEnabled = true;
  padConnected = false;
  padName = '';
  /** True while the pad is the last used device; mouse and keys always win. */
  usingPad = false;
  lastDevice: 'keyboard' | 'pad' = 'keyboard';

  private canvas: HTMLCanvasElement;
  private listeners: Array<[EventTarget, string, EventListener, AddEventListenerOptions?]> = [];
  private onLockChange?: (locked: boolean) => void;
  private physicalMouse = { left: false, right: false, middle: false };
  private touchMouse = { left: false, right: false };
  private padMouse = { left: false, right: false };
  private padKeys = new Set<string>();
  private padActions = new Set<PadAction>();
  private prevPad: Record<PadAction, boolean> = {
    jump: false,
    place: false,
    mine: false,
    inventory: false,
    pick: false,
    prevSlot: false,
    nextSlot: false,
    pause: false,
    camera: false,
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bind();
  }

  private bind() {
    const add = (target: EventTarget, type: string, fn: EventListener, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn, opts);
      this.listeners.push([target, type, fn, opts]);
    };

    add(window, 'keydown', ((e: KeyboardEvent) => {
      if (!this.enabled) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (['Space', 'Tab', 'F1', 'F3', 'F5'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.noteKeyboard();
      this.keys.add(e.code);
      this.pressed.add(e.code);
    }) as EventListener);

    add(window, 'keyup', ((e: KeyboardEvent) => {
      this.keys.delete(e.code);
    }) as EventListener);

    add(window, 'blur', (() => {
      this.keys.clear();
      this.physicalMouse.left = false;
      this.physicalMouse.right = false;
      this.physicalMouse.middle = false;
      this.syncMouse();
    }) as EventListener);

    add(this.canvas, 'mousedown', ((e: MouseEvent) => {
      if (!this.enabled) return;
      this.noteKeyboard();
      if (e.button === 0) this.physicalMouse.left = true;
      if (e.button === 1) this.physicalMouse.middle = true;
      if (e.button === 2) this.physicalMouse.right = true;
      this.syncMouse();
      this.mousePressed.add(e.button);
    }) as EventListener);

    add(window, 'mouseup', ((e: MouseEvent) => {
      if (e.button === 0) this.physicalMouse.left = false;
      if (e.button === 1) this.physicalMouse.middle = false;
      if (e.button === 2) this.physicalMouse.right = false;
      this.syncMouse();
    }) as EventListener);

    add(window, 'mousemove', ((e: MouseEvent) => {
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      if (dx !== 0 || dy !== 0) this.noteKeyboard();
      if (this.locked) {
        this.mouse.dx += dx;
        this.mouse.dy += dy;
      }
    }) as EventListener);

    add(this.canvas, 'wheel', ((e: WheelEvent) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.noteKeyboard();
      this.wheel += Math.sign(e.deltaY);
    }) as EventListener, { passive: false });

    add(this.canvas, 'contextmenu', ((e: Event) => e.preventDefault()) as EventListener);

    add(document, 'pointerlockchange', (() => {
      this.locked = document.pointerLockElement === this.canvas;
      this.mouse.dx = 0;
      this.mouse.dy = 0;
      this.onLockChange?.(this.locked);
    }) as EventListener);
  }

  setLockListener(fn: (locked: boolean) => void) {
    this.onLockChange = fn;
  }

  requestLock() {
    if (this.touchMode || this.usingPad) return;
    if (!this.locked) {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    }
  }

  exitLock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  /** Virtual mouse buttons from the touch overlay, merged with pad/mouse. */
  setTouchButton(button: 0 | 2, down: boolean): void {
    if (button === 0) this.touchMouse.left = down;
    else this.touchMouse.right = down;
    this.syncMouse();
  }

  private syncMouse(): void {
    this.mouse.left = this.physicalMouse.left || this.touchMouse.left || this.padMouse.left;
    this.mouse.right = this.physicalMouse.right || this.touchMouse.right || this.padMouse.right;
    this.mouse.middle = this.physicalMouse.middle;
  }

  private noteKeyboard(): void {
    this.usingPad = false;
    this.lastDevice = 'keyboard';
  }

  /**
   * Sample the first connected pad once per frame. Sticks write the same WASD
   * keys, look deltas and trigger state the keyboard/mouse path consumes.
   * UI-only edges (pause, inventory, pick, hotbar) are exposed via consumePad.
   */
  pollGamepads(dt: number, gameplay = true): void {
    this.padActions.clear();
    if (!this.gamepadEnabled || typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      this.releasePad();
      return;
    }

    let pad: Gamepad | null = null;
    try {
      for (const candidate of navigator.getGamepads()) {
        if (candidate?.connected) {
          pad = candidate;
          break;
        }
      }
    } catch {
      pad = null;
    }
    if (!pad) {
      this.releasePad();
      return;
    }

    this.padConnected = true;
    this.padName = pad.id || 'Standard gamepad';
    const state = readGamepad(pad);

    const edge = (action: PadAction, value: boolean): boolean => {
      const triggered = value && !this.prevPad[action];
      this.prevPad[action] = value;
      return triggered;
    };
    const jumpEdge = edge('jump', state.jump);
    const placeEdge = edge('place', state.place) && gameplay;
    edge('mine', state.mine);
    if (edge('inventory', state.inventory)) this.padActions.add('inventory');
    if (edge('pick', state.pick)) this.padActions.add('pick');
    if (edge('prevSlot', state.prevSlot)) this.padActions.add('prevSlot');
    if (edge('nextSlot', state.nextSlot)) this.padActions.add('nextSlot');
    if (edge('pause', state.pause)) this.padActions.add('pause');
    if (edge('camera', state.camera)) this.padActions.add('camera');

    if (state.active) {
      this.usingPad = true;
      this.lastDevice = 'pad';
    }

    this.padKeys.clear();
    if (gameplay) {
      const dead = 0.24;
      if (state.moveX < -dead) this.padKeys.add('KeyA');
      if (state.moveX > dead) this.padKeys.add('KeyD');
      if (state.moveY < -dead) this.padKeys.add('KeyW');
      if (state.moveY > dead) this.padKeys.add('KeyS');
      if (Math.hypot(state.moveX, state.moveY) > 0.86) this.padKeys.add('ShiftLeft');
      if (state.jump) this.padKeys.add('Space');
      this.mouse.dx += state.lookX * 1000 * dt;
      this.mouse.dy += state.lookY * 1000 * dt;
      if (jumpEdge) this.pressed.add('Space');
      if (placeEdge) this.mousePressed.add(2);
    } else {
      this.mouse.dx = 0;
      this.mouse.dy = 0;
    }

    this.padMouse.left = state.mine && gameplay;
    this.padMouse.right = state.place && gameplay;
    this.syncMouse();
  }

  /** Consume a one-frame UI action from the pad. */
  consumePad(action: PadAction): boolean {
    if (!this.padActions.has(action)) return false;
    this.padActions.delete(action);
    return true;
  }

  private releasePad(): void {
    this.padConnected = false;
    this.padName = '';
    this.padKeys.clear();
    this.padMouse.left = false;
    this.padMouse.right = false;
    this.syncMouse();
    if (this.usingPad) {
      this.usingPad = false;
      this.lastDevice = 'keyboard';
    }
    for (const key of Object.keys(this.prevPad) as PadAction[]) this.prevPad[key] = false;
  }

  down(code: string): boolean {
    return this.keys.has(code) || this.padKeys.has(code);
  }

  consume(code: string): boolean {
    if (!this.pressed.has(code)) return false;
    this.pressed.delete(code);
    return true;
  }

  consumeMouse(button: number): boolean {
    if (!this.mousePressed.has(button)) return false;
    this.mousePressed.delete(button);
    return true;
  }

  takeLook(): { dx: number; dy: number } {
    const result = { dx: this.mouse.dx, dy: this.mouse.dy };
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    return result;
  }

  endFrame() {
    this.pressed.clear();
    this.mousePressed.clear();
    this.wheel = 0;
  }

  destroy() {
    for (const [target, type, fn, opts] of this.listeners) {
      target.removeEventListener(type, fn, opts);
    }
    this.listeners = [];
  }
}
