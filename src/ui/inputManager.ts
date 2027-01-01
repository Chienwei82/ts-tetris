import type { InputActions } from './input.js';
import { InputController } from './input.js';
import { GamepadController } from './gamepad.js';
import type { GamepadProvider } from './gamepad.js';
import { PieceDrag } from './pieceDrag.js';
import type { ControlMode } from './settings.js';
import type { ShiftTiming } from './dasSettings.js';
import { TouchControls } from './touchControls.js';

/**
 * Capa unificada de entrada: el teclado, los botones táctiles, el arrastre de
 * la pieza sobre el canvas y un mando producen las mismas `InputActions`, de
 * modo que la lógica de la app no conoce el origen. El teclado sigue activo en
 * modo táctil (híbridos con teclado físico).
 */
export class InputManager {
  private readonly keyboard: InputController;
  private readonly touch: TouchControls;
  private readonly gamepad: GamepadController;
  private readonly pieceDrag: PieceDrag;
  private mode: ControlMode = 'desktop';

  constructor(
    actions: InputActions,
    touchRoot: HTMLElement,
    dragRoot: HTMLElement,
    cellPx: () => { x: number; y: number },
    timing: ShiftTiming = { dasSec: 0.15, arrSec: 0.045 },
    gamepadProvider?: GamepadProvider
  ) {
    this.keyboard = new InputController(actions, timing);
    this.touch = new TouchControls(touchRoot, actions, timing);
    this.touch.setVisible(false);
    this.gamepad = new GamepadController(
      actions,
      timing,
      gamepadProvider ?? (() => (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : []))
    );
    this.pieceDrag = new PieceDrag(dragRoot, actions, cellPx);
    this.pieceDrag.setEnabled(false);
  }

  setMode(mode: ControlMode): void {
    this.mode = mode;
    this.touch.setVisible(mode === 'touch');
    this.pieceDrag.setEnabled(mode === 'touch');
    this.releaseAll();
  }

  /** Muestra u oculta el botón dedicado de caída suave en modo táctil. */
  setTouchSoftDropVisible(visible: boolean): void {
    this.touch.setSoftDropVisible(visible);
  }

  getMode(): ControlMode { return this.mode; }

  /** Ajusta el DAS/ARR de teclado, táctil y mando a la vez. */
  setDasTiming(dasMs: number, arrMs: number): void {
    const dasSec = Math.max(0, dasMs) / 1000;
    const arrSec = arrMs <= 0 ? 0 : Math.max(8, arrMs) / 1000;
    this.keyboard.setTiming(dasSec, arrSec);
    this.touch.setTiming(dasSec, arrSec);
    this.gamepad.setTiming(dasSec, arrSec);
  }

  /** Silencia teclado y mando mientras un diálogo modal captura la interacción. */
  setEnabled(enabled: boolean): void {
    this.keyboard.setEnabled(enabled);
    this.gamepad.setEnabled(enabled);
  }

  /** Call each frame for auto-shift and gamepad polling. */
  update(dt: number): void {
    this.keyboard.update(dt);
    if (this.mode === 'touch') this.touch.update(dt);
    this.gamepad.update(dt);
  }

  releaseAll(): void {
    this.keyboard.releaseAll();
    this.touch.releaseAll();
    this.gamepad.releaseAll();
    this.pieceDrag.cancel();
  }

  dispose(): void {
    this.keyboard.dispose();
    this.touch.dispose();
    this.gamepad.dispose();
    this.pieceDrag.dispose();
  }
}