/**
 * Pure gamepad mapping for the standard layout. Keeping this separate from
 * `Input` means the deadzone and button semantics can be unit tested without a
 * DOM, and the browser polling code stays small.
 */

export type PadAction =
  | 'jump'
  | 'place'
  | 'mine'
  | 'inventory'
  | 'pick'
  | 'prevSlot'
  | 'nextSlot'
  | 'pause'
  | 'camera';

export interface GamepadButtonsLike {
  readonly pressed?: boolean;
  readonly value?: number;
}

export interface GamepadLike {
  readonly axes: ReadonlyArray<number>;
  readonly buttons: ReadonlyArray<GamepadButtonsLike>;
}

export interface GamepadState {
  connected: boolean;
  /** Left stick, -1..1 with deadzone and radial scaling applied. */
  moveX: number;
  moveY: number;
  /** Right stick look rate, -1..1 with deadzone applied. */
  lookX: number;
  lookY: number;
  jump: boolean;
  place: boolean;
  mine: boolean;
  inventory: boolean;
  pick: boolean;
  prevSlot: boolean;
  nextSlot: boolean;
  pause: boolean;
  camera: boolean;
  /** True when any stick or mapped button is outside its deadzone. */
  active: boolean;
}

export const PAD_DEADZONE = 0.18;

function finite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Clamp a stick vector to the unit circle after a radial deadzone. */
export function padStick(x: number, y: number, zone = PAD_DEADZONE): { x: number; y: number } {
  const length = Math.hypot(x, y);
  if (length <= zone) return { x: 0, y: 0 };
  const scale = Math.min(1, (length - zone) / (1 - zone)) / length;
  return { x: x * scale, y: y * scale };
}

function buttonDown(buttons: ReadonlyArray<GamepadButtonsLike>, index: number): boolean {
  const button = buttons[index];
  if (!button) return false;
  return button.pressed === true || finite(button.value) > 0.5;
}

function triggerValue(buttons: ReadonlyArray<GamepadButtonsLike>, index: number): number {
  const button = buttons[index];
  if (!button) return 0;
  return Math.max(button.pressed === true ? 1 : 0, Math.min(1, Math.max(0, finite(button.value))));
}

/** Read the first connected standard-layout pad into gameplay actions. */
export function readGamepad(pad: GamepadLike | null | undefined): GamepadState {
  if (!pad) {
    return {
      connected: false,
      moveX: 0,
      moveY: 0,
      lookX: 0,
      lookY: 0,
      jump: false,
      place: false,
      mine: false,
      inventory: false,
      pick: false,
      prevSlot: false,
      nextSlot: false,
      pause: false,
      camera: false,
      active: false,
    };
  }

  const move = padStick(finite(pad.axes[0]), finite(pad.axes[1]));
  const look = padStick(finite(pad.axes[2]), finite(pad.axes[3]));
  const jump = buttonDown(pad.buttons, 0);
  const place = buttonDown(pad.buttons, 1) || triggerValue(pad.buttons, 7) > 0.5;
  const mine = triggerValue(pad.buttons, 6) > 0.5;
  const inventory = buttonDown(pad.buttons, 2);
  const pick = buttonDown(pad.buttons, 3);
  const prevSlot = buttonDown(pad.buttons, 4) || buttonDown(pad.buttons, 12) || buttonDown(pad.buttons, 14);
  const nextSlot = buttonDown(pad.buttons, 5) || buttonDown(pad.buttons, 13) || buttonDown(pad.buttons, 15);
  const pause = buttonDown(pad.buttons, 9);
  const camera = buttonDown(pad.buttons, 8);
  const active =
    move.x !== 0 ||
    move.y !== 0 ||
    look.x !== 0 ||
    look.y !== 0 ||
    jump ||
    place ||
    mine ||
    inventory ||
    pick ||
    prevSlot ||
    nextSlot ||
    pause ||
    camera;

  return {
    connected: true,
    moveX: move.x,
    moveY: move.y,
    lookX: look.x,
    lookY: look.y,
    jump,
    place,
    mine,
    inventory,
    pick,
    prevSlot,
    nextSlot,
    pause,
    camera,
    active,
  };
}
