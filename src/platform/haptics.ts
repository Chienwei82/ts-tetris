/** Eventos de juego con patrón háptico asociado (solo en modo táctil). */
export type HapticEvent = 'rotate' | 'hold' | 'harddrop' | 'clear' | 'tetris' | 'bomb' | 'gameover';

export type VibratePattern = number | number[];
export type VibrateFn = (pattern: VibratePattern) => boolean;

const PATTERNS: Record<HapticEvent, VibratePattern> = {
  rotate: 8,
  hold: 10,
  harddrop: 18,
  clear: [14, 24, 18],
  tetris: [20, 28, 20, 28, 32],
  bomb: [26, 24, 34],
  gameover: [40, 35, 60],
};

/** Eventos de impacto que no se descartan por cooldown. */
const HIGH_PRIORITY = new Set<HapticEvent>(['clear', 'tetris', 'bomb', 'gameover']);

/** Tiempo mínimo (ms) entre pulsos cortos para no saturar la vibración. */
export const HAPTIC_COOLDOWN_MS = 35;

export interface HapticsOptions {
  enabled?: boolean;
  touchActive?: boolean;
  reducedMotion?: () => boolean;
  vibrate?: VibrateFn | null;
  now?: () => number;
}

function defaultVibrate(): VibrateFn | null {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    return (pattern) => navigator.vibrate(pattern);
  }
  return null;
}

/**
 * Feedback háptico para dispositivos táctiles (`navigator.vibrate`).
 * Se silencia automáticamente en escritorio, si el usuario desactiva la opción
 * o si el sistema solicita movimiento reducido.
 */
export class Haptics {
  private enabled: boolean;
  private touchActive: boolean;
  private readonly reducedMotion: () => boolean;
  private readonly vibrateFn: VibrateFn | null;
  private readonly now: () => number;
  private lastPulseAt = -Infinity;

  constructor(opts: HapticsOptions = {}) {
    this.enabled = opts.enabled ?? true;
    this.touchActive = opts.touchActive ?? false;
    this.reducedMotion = opts.reducedMotion ?? (() => false);
    this.vibrateFn = opts.vibrate !== undefined ? opts.vibrate : defaultVibrate();
    this.now = opts.now ?? (() => performance.now());
  }

  setEnabled(on: boolean): void { this.enabled = on; }
  setTouchActive(on: boolean): void { this.touchActive = on; }

  /** Emite un pulso háptico si procede; devuelve `true` si se invocó vibración. */
  trigger(event: HapticEvent): boolean {
    if (!this.enabled || !this.touchActive || this.vibrateFn === null) return false;
    if (this.reducedMotion()) return false;
    const t = this.now();
    if (!HIGH_PRIORITY.has(event) && t - this.lastPulseAt < HAPTIC_COOLDOWN_MS) return false;
    this.lastPulseAt = t;
    try {
      return this.vibrateFn(PATTERNS[event]);
    } catch {
      return false;
    }
  }
}
