import { AutoShift } from './autoShift.js';
import type { ShiftTiming } from './dasSettings.js';

/** Acciones abstractas: teclado y táctil producen las mismas; la lógica no conoce el origen. */
export interface InputActions {
  onLeft: () => void;
  onRight: () => void;
  onDown: () => void;
  onRotateCW: () => void;
  onRotateCCW: () => void;
  onRotate180?: () => void;
  onHardDrop: () => void;
  onHold: () => void;
  onPause: () => void;
  onRestart: () => void;
  onConfirm: () => void;
  onToggleEffects: () => void;
  onToggleMusic: () => void;
  onHelp: () => void;
  setSoftDrop: (v: boolean) => void;
  /**
   * Multiplicador del ARR (repetición mantenida) para la lluvia del Caos:
   * 1 = ritmo normal; <1 = repetición más rápida (cada paso sigue siendo
   * una celda). El DAS no cambia.
   */
  repeatRate?: () => number;
}
const DEFAULT_TIMING: ShiftTiming = { dasSec: 0.15, arrSec: 0.045 };
export class InputController {
  private readonly actions: InputActions;
  private readonly leftShift: AutoShift;
  private readonly rightShift: AutoShift;
  private readonly stepLeft = (): void => { this.actions.onLeft(); };
  private readonly stepRight = (): void => { this.actions.onRight(); };
  private readonly cleanups: Array<() => void> = [];
  private enabled = true;
  constructor(actions: InputActions, timing: ShiftTiming = DEFAULT_TIMING) {
    this.actions = actions;
    this.leftShift = new AutoShift(timing.dasSec, timing.arrSec);
    this.rightShift = new AutoShift(timing.dasSec, timing.arrSec);
    const onKeyDown = (e: KeyboardEvent): void => this.onKeyDown(e);
    const onKeyUp = (e: KeyboardEvent): void => this.onKeyUp(e);
    const onBlur = (): void => this.releaseAll();
    const onVisibility = (): void => { if (document.hidden) this.releaseAll(); };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    // Losing focus must never leave keys "stuck" (endless soft-drop / DAS).
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    this.cleanups.push(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    });
  }
  /** Ajusta el DAS/ARR en caliente (mismo preset que táctil y mando). */
  setTiming(dasSec: number, arrSec: number): void {
    this.leftShift.setTiming(dasSec, arrSec);
    this.rightShift.setTiming(dasSec, arrSec);
  }
  /** Silencia el teclado mientras un diálogo modal captura la interacción. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }
  private onKeyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    // Los controles de formulario (nivel inicial, apodo…) conservan TODO el
    // teclado: escribir un nombre no debe mover piezas ni reiniciar la partida.
    const target = e.target;
    if (target instanceof HTMLElement && target.closest('input, select, textarea, [contenteditable="true"]') !== null) return;
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowDown' || e.code === 'ArrowUp' || e.code === 'Space') e.preventDefault();
    const a = this.actions;
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA':
        if (!e.repeat) { a.onLeft(); this.leftShift.press(); }
        break;
      case 'ArrowRight': case 'KeyD':
        if (!e.repeat) { a.onRight(); this.rightShift.press(); }
        break;
      case 'ArrowDown': case 'KeyS':
        if (!e.repeat) { a.setSoftDrop(true); a.onDown(); }
        break;
      case 'ArrowUp': case 'KeyX': case 'KeyW':
        if (!e.repeat) a.onRotateCW();
        break;
      case 'KeyZ': case 'KeyQ':
        if (!e.repeat) a.onRotateCCW();
        break;
      case 'KeyF': case 'ControlLeft':
        if (!e.repeat) a.onRotate180?.();
        break;
      case 'Space':
        if (!e.repeat) a.onHardDrop();
        break;
      case 'KeyC': case 'ShiftLeft': case 'ShiftRight':
        if (!e.repeat) a.onHold();
        break;
      case 'KeyP': case 'Escape':
        if (!e.repeat) a.onPause();
        break;
      case 'KeyR':
        if (!e.repeat) a.onRestart();
        break;
      case 'KeyE':
        if (!e.repeat) a.onToggleEffects();
        break;
      case 'KeyM':
        if (!e.repeat) a.onToggleMusic();
        break;
      case 'KeyH':
        if (!e.repeat) a.onHelp();
        break;
      case 'Enter':
        if (!e.repeat) a.onConfirm();
        break;
    }
  }
  private onKeyUp(e: KeyboardEvent): void {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': this.leftShift.release(); break;
      case 'ArrowRight': case 'KeyD': this.rightShift.release(); break;
      case 'ArrowDown': case 'KeyS': this.actions.setSoftDrop(false); break;
    }
  }
  /** Call each frame for auto-shift. */
  update(dt: number): void {
    const rate = this.actions.repeatRate?.() ?? 1;
    const left = this.leftShift.isHeld();
    const right = this.rightShift.isHeld();
    if (left && !right) this.leftShift.update(dt, this.stepLeft, rate);
    if (right && !left) this.rightShift.update(dt, this.stepRight, rate);
  }
  releaseAll(): void {
    this.leftShift.release();
    this.rightShift.release();
    this.actions.setSoftDrop(false);
  }
  dispose(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
    this.releaseAll();
  }
}
