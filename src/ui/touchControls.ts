import type { InputActions } from './input.js';
import { AutoShift } from './autoShift.js';
import type { ShiftTiming } from './dasSettings.js';

/** Mismos DAS/ARR que el teclado y el mando para que los controles "se sientan" igual. */
const DEFAULT_TIMING: ShiftTiming = { dasSec: 0.15, arrSec: 0.045 };

function find(root: HTMLElement, id: string): HTMLElement {
  const e = root.querySelector<HTMLElement>('#' + id);
  if (!e) throw new Error('missing #' + id);
  return e;
}

/**
 * Controles táctiles superpuestos al canvas (DOM, fuera de la escena three.js):
 * solo botones ←/→ para desplazar la pieza (arriba/abajo no tienen sentido en
 * este juego) y botones de acción. Pointer Events con multitáctil real vía
 * `setPointerCapture`: cada dedo controla su botón de forma independiente.
 */
export class TouchControls {
  private readonly root: HTMLElement;
  private readonly actions: InputActions;
  private readonly leftShift: AutoShift;
  private readonly rightShift: AutoShift;
  private readonly softDropBtn: HTMLElement | null;
  private softDropHeld = false;
  private readonly stepLeft = (): void => { this.actions.onLeft(); };
  private readonly stepRight = (): void => { this.actions.onRight(); };
  private readonly cleanups: Array<() => void> = [];

  constructor(root: HTMLElement, actions: InputActions, timing: ShiftTiming = DEFAULT_TIMING) {
    this.root = root;
    this.actions = actions;
    this.leftShift = new AutoShift(timing.dasSec, timing.arrSec);
    this.rightShift = new AutoShift(timing.dasSec, timing.arrSec);
    this.bindHold('tc-left', () => actions.onLeft(), this.leftShift);
    this.bindHold('tc-right', () => actions.onRight(), this.rightShift);
    this.bindButton('tc-ccw', () => actions.onRotateCCW());
    this.bindButton('tc-cw', () => actions.onRotateCW());
    this.bindButton('tc-drop', () => actions.onHardDrop());
    this.bindButton('tc-hold', () => actions.onHold());
    this.softDropBtn = root.querySelector<HTMLElement>('#tc-down');
    if (this.softDropBtn) this.bindSoftDrop(this.softDropBtn);
  }

  /** Muestra u oculta el botón dedicado de caída suave (▼). */
  setSoftDropVisible(visible: boolean): void {
    if (!this.softDropBtn) return;
    this.softDropBtn.classList.toggle('hidden', !visible);
    if (!visible && this.softDropHeld) {
      this.softDropHeld = false;
      this.softDropBtn.classList.remove('active');
      this.actions.setSoftDrop(false);
    }
  }

  /** Mismos DAS/ARR que teclado y mando (se puede cambiar en caliente). */
  setTiming(dasSec: number, arrSec: number): void {
    this.leftShift.setTiming(dasSec, arrSec);
    this.rightShift.setTiming(dasSec, arrSec);
  }

  /** Muestra u oculta los controles (ocultos en modo escritorio). */
  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
    this.root.setAttribute('aria-hidden', String(!visible));
    if (!visible) this.releaseAll();
  }

  /** Call each frame for button auto-shift. */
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
    if (this.softDropHeld) {
      this.softDropHeld = false;
      this.softDropBtn?.classList.remove('active');
      this.actions.setSoftDrop(false);
    }
  }

  dispose(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
    this.releaseAll();
  }

  private bindSoftDrop(btn: HTMLElement): void {
    const down = (e: PointerEvent): void => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      btn.classList.add('active');
      this.softDropHeld = true;
      this.actions.setSoftDrop(true);
      this.actions.onDown();
    };
    const up = (e: PointerEvent): void => {
      e.preventDefault();
      btn.classList.remove('active');
      if (this.softDropHeld) {
        this.softDropHeld = false;
        this.actions.setSoftDrop(false);
      }
      if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId);
    };
    const lost = (): void => {
      btn.classList.remove('active');
      if (this.softDropHeld) {
        this.softDropHeld = false;
        this.actions.setSoftDrop(false);
      }
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', lost);
    this.cleanups.push(() => {
      btn.removeEventListener('pointerdown', down);
      btn.removeEventListener('pointerup', up);
      btn.removeEventListener('pointercancel', up);
      btn.removeEventListener('lostpointercapture', lost);
    });
  }

  private bindButton(id: string, onDown: () => void): void {
    const btn = find(this.root, id);
    const down = (e: PointerEvent): void => {
      e.preventDefault();
      // Captura el puntero: cada dedo controla su botón de forma independiente.
      btn.setPointerCapture(e.pointerId);
      btn.classList.add('active');
      onDown();
    };
    const up = (e: PointerEvent): void => {
      e.preventDefault();
      btn.classList.remove('active');
      if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId);
    };
    const lost = (): void => btn.classList.remove('active');
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', lost);
    this.cleanups.push(() => {
      btn.removeEventListener('pointerdown', down);
      btn.removeEventListener('pointerup', up);
      btn.removeEventListener('pointercancel', up);
      btn.removeEventListener('lostpointercapture', lost);
    });
  }

  /** Botón de movimiento con auto-repetición DAS/ARR (como el teclado). */
  private bindHold(id: string, onStep: () => void, shift: AutoShift): void {
    const btn = find(this.root, id);
    const down = (e: PointerEvent): void => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      btn.classList.add('active');
      onStep();
      shift.press();
    };
    const up = (e: PointerEvent): void => {
      e.preventDefault();
      btn.classList.remove('active');
      shift.release();
      if (btn.hasPointerCapture(e.pointerId)) btn.releasePointerCapture(e.pointerId);
    };
    const lost = (): void => { btn.classList.remove('active'); shift.release(); };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', lost);
    this.cleanups.push(() => {
      btn.removeEventListener('pointerdown', down);
      btn.removeEventListener('pointerup', up);
      btn.removeEventListener('pointercancel', up);
      btn.removeEventListener('lostpointercapture', lost);
    });
  }
}