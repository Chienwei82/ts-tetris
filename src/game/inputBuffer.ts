import type { GamePhase } from './types.js';

/**
 * Buffer de entrada (120 ms): una pulsación que falla justo antes de que la
 * pieza se fije no se pierde; se recuerda la última acción rechazada y se
 * aplica una sola vez a la pieza que aparece después.
 *
 * - Solo se guardan acciones que NO se pudieron aplicar (mover/rotar/reservar).
 * - Una acción aplicada limpia el pendiente: nunca se duplica.
 * - La caída instantánea no se bufferea (un Espacio al final de una pieza no
 *   debe desplomar la siguiente sin querer).
 * - Fuera de `playing` no se recuerda nada (pausa, ayuda, fin de partida).
 */
export const INPUT_BUFFER_MS = 120;

export type BufferedAction =
  | { type: 'move'; dir: -1 | 1 }
  | { type: 'rotate'; dir: 1 | -1 }
  | { type: 'rotate180' }
  | { type: 'hold' };

/** Subconjunto estructural de `TetrisEngine` que el buffer necesita. */
export interface InputTarget {
  readonly phase: GamePhase;
  readonly canHold: boolean;
  move(dx: -1 | 1): boolean;
  rotate(dir: 1 | -1): boolean;
  rotate180?(): boolean;
  hold(): void;
  hardDrop(): void;
}

export class BufferedInput {
  private pending: { action: BufferedAction; at: number } | null = null;
  private readonly ttlMs: number;

  constructor(ttlMs = INPUT_BUFFER_MS) {
    this.ttlMs = Math.max(0, ttlMs);
  }

  /** Intenta la acción ahora; si falla (o la pieza no puede reservar), la recuerda. */
  press(action: BufferedAction, target: InputTarget, now: number): boolean {
    if (target.phase !== 'playing') {
      this.pending = null;
      return false;
    }
    const applied = this.apply(action, target);
    if (applied) this.pending = null;
    else this.pending = { action, at: now };
    return applied;
  }

  /** Consume el gesto pendiente al aparecer una pieza nueva: una vez y si es reciente. */
  onSpawn(target: InputTarget, now: number): boolean {
    const pending = this.pending;
    this.pending = null;
    if (pending === null || target.phase !== 'playing') return false;
    const age = now - pending.at;
    if (age < 0 || age > this.ttlMs) return false;
    return this.apply(pending.action, target);
  }

  clear(): void {
    this.pending = null;
  }

  hasPending(): boolean {
    return this.pending !== null;
  }

  private apply(action: BufferedAction, target: InputTarget): boolean {
    switch (action.type) {
      case 'move':
        return target.move(action.dir);
      case 'rotate':
        return target.rotate(action.dir);
      case 'rotate180':
        return target.rotate180 ? target.rotate180() : false;
      case 'hold':
        if (!target.canHold) return false;
        target.hold();
        return true;
    }
  }
}
