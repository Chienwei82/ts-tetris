import { AutoShift } from './autoShift.js';
import { emptyGamepadState, mapGamepad, risingEdges } from './gamepadMap.js';
import type { GamepadState, PadLike } from './gamepadMap.js';
import type { ShiftTiming } from './dasSettings.js';
import type { InputActions } from './input.js';

/** De dónde salen los mandos (inyectable para tests). */
export type GamepadProvider = () => readonly (PadLike | null | undefined)[];

const DEFAULT_TIMING: ShiftTiming = { dasSec: 0.15, arrSec: 0.045 };

function defaultProvider(): readonly (PadLike | null | undefined)[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  return navigator.getGamepads();
}

/**
 * Mando conectado (Gamepad API): sondea en cada frame y produce las mismas
 * `InputActions` que teclado y táctil. El mapeo es puro (`gamepadMap.ts`); aquí
 * solo se resuelven flancos, DAS/ARR y la caída suave sostenida.
 */
export class GamepadController {
  private readonly actions: InputActions;
  private readonly provider: GamepadProvider;
  private readonly leftShift: AutoShift;
  private readonly rightShift: AutoShift;
  private readonly stepLeft = (): void => { this.actions.onLeft(); };
  private readonly stepRight = (): void => { this.actions.onRight(); };
  private previous: GamepadState = emptyGamepadState();
  private downHeld = false;
  private enabled = true;

  constructor(actions: InputActions, timing: ShiftTiming = DEFAULT_TIMING, provider: GamepadProvider = defaultProvider) {
    this.actions = actions;
    this.provider = provider;
    this.leftShift = new AutoShift(timing.dasSec, timing.arrSec);
    this.rightShift = new AutoShift(timing.dasSec, timing.arrSec);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }

  setTiming(dasSec: number, arrSec: number): void {
    this.leftShift.setTiming(dasSec, arrSec);
    this.rightShift.setTiming(dasSec, arrSec);
  }

  /** Llamar cada frame (también sin mando conectado: el sondeo vacío es barato). */
  update(dt: number): void {
    if (!this.enabled) return;
    let pad: PadLike | null | undefined = null;
    const pads = this.provider();
    for (const candidate of pads) {
      if (candidate) { pad = candidate; break; }
    }
    const current = mapGamepad(pad);
    const edges = risingEdges(current, this.previous);
    this.previous = current;

    if (edges.rotateCW) this.actions.onRotateCW();
    if (edges.rotateCCW) this.actions.onRotateCCW();
    if (edges.hardDrop) this.actions.onHardDrop();
    if (edges.hold) this.actions.onHold();
    if (edges.pause) this.actions.onPause();
    if (edges.help) this.actions.onHelp();
    if (edges.confirm) this.actions.onConfirm();

    if (edges.left) { this.actions.onLeft(); this.leftShift.press(); }
    if (!current.left) this.leftShift.release();
    if (edges.right) { this.actions.onRight(); this.rightShift.press(); }
    if (!current.right) this.rightShift.release();
    const rate = this.actions.repeatRate?.() ?? 1;
    if (current.left && !current.right) this.leftShift.update(dt, this.stepLeft, rate);
    if (current.right && !current.left) this.rightShift.update(dt, this.stepRight, rate);

    if (current.down !== this.downHeld) {
      this.downHeld = current.down;
      if (current.down) {
        this.actions.setSoftDrop(true);
        this.actions.onDown();
      } else {
        this.actions.setSoftDrop(false);
      }
    }
  }

  releaseAll(): void {
    this.leftShift.release();
    this.rightShift.release();
    if (this.downHeld) {
      this.downHeld = false;
      this.actions.setSoftDrop(false);
    }
    this.previous = emptyGamepadState();
  }

  dispose(): void {
    this.releaseAll();
  }
}
