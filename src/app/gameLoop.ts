/** Lo mínimo que el bucle necesita del reloj (`THREE.Timer` en la app). */
export interface LoopTimer {
  update(now: number): void;
  getDelta(): number;
}

export interface LoopLimiter {
  shouldProcess(now: number): boolean;
}

export interface GameLoopDeps {
  timer: LoopTimer;
  limiter: LoopLimiter;
  /** La pestaña está oculta: no se simula ni se acumula deuda. */
  isHidden(): boolean;
  /** Entrada en CADA rAF (el DAS/ARR no se cuantiza al tope de FPS). */
  onInput(frameDt: number): void;
  /** Frame simulado: `rawDt` es el tiempo real acumulado entre frames procesados. */
  onStep(rawDt: number, now: number): void;
  /** Programador de frames (inyectable para pruebas); por defecto `requestAnimationFrame`. */
  raf?: (callback: FrameRequestCallback) => number;
}

/** Tope del `dt` de un frame: tras un tirón no se simulan saltos enormes. */
export const MAX_DELTA_SECONDS = 0.1;

/**
 * Esqueleto del bucle de render, sacado de `GameApp`:
 * rAF → reloj → entrada en cada rAF → tope de FPS con acumulador → paso simulado.
 *
 * No conoce el motor, la escena ni el DOM: solo llama a `onInput`/`onStep`.
 * El tiempo sobrante se acumula (`simAcc`) para que 75/90/144 Hz mantengan la
 * cadencia media sin cambiar la velocidad del juego.
 */
export class GameLoop {
  private readonly deps: GameLoopDeps;
  private simAcc = 0;
  private started = false;

  constructor(deps: GameLoopDeps) {
    this.deps = deps;
  }

  /** Arranca el ciclo (idempotente). */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.schedule();
  }

  /** Descarta el tiempo acumulado (al volver de una pestaña oculta). */
  resetAccumulator(): void {
    this.simAcc = 0;
  }

  private schedule(): void {
    const raf = this.deps.raf ?? ((cb: FrameRequestCallback) => requestAnimationFrame(cb));
    raf(this.frame);
  }

  private readonly frame = (now: number): void => {
    this.schedule();
    this.deps.timer.update(now);
    const frameDt = Math.min(this.deps.timer.getDelta(), MAX_DELTA_SECONDS);
    if (this.deps.isHidden()) {
      // La pestaña oculta no acumula deuda de simulación al volver.
      this.simAcc = 0;
      return;
    }
    this.deps.onInput(frameDt);
    this.simAcc = Math.min(this.simAcc + frameDt, MAX_DELTA_SECONDS);
    if (!this.deps.limiter.shouldProcess(now)) return;
    const rawDt = this.simAcc;
    this.simAcc = 0;
    this.deps.onStep(rawDt, now);
  };
}
