import type { FxQuality } from './fxQuality.js';
import { FX_QUALITIES } from './fxQuality.js';

export interface AdaptiveQualityOptions {
  /** Techo: la calidad que eligió el jugador. El ajuste nunca sube por encima. */
  max: FxQuality;
  /** p95 por encima del cual sobra trabajo (ms de frame). */
  downMs?: number;
  /** p95 por debajo del cual hay margen para recuperar calidad (ms). */
  upMs?: number;
  /** Ancho de la ventana de medida (segundos). */
  windowSec?: number;
  /** Ventanas seguidas lentas antes de bajar un escalón. */
  downStreak?: number;
  /** Ventanas seguidas rápidas antes de subir un escalón. */
  upStreak?: number;
}

/** Valores por defecto: bajar con p95 > 28 ms (≈ <36 fps), subir con p95 < 15 ms. */
export const ADAPTIVE_DEFAULTS = {
  downMs: 28,
  upMs: 15,
  windowSec: 3,
  downStreak: 2,
  upStreak: 4,
} as const;

/**
 * Calidad de efectos adaptativa: degrada partículas/calidad **antes** que la
 * resolución y con histéresis (varias ventanas seguidas fuera de rango para
 * cambiar), midiendo el **p95** del intervalo entre frames, no la media.
 *
 * Es lógica pura y testeada: el bucle de la app solo le pasa `(frameMs, nowSec)`
 * y aplica la calidad que devuelve. Nunca supera el techo elegido por el
 * jugador ni baja del mínimo.
 */
export class AdaptiveQuality {
  private max: FxQuality;
  private readonly downMs: number;
  private readonly upMs: number;
  private readonly windowSec: number;
  private readonly downLimit: number;
  private readonly upLimit: number;
  private current: FxQuality;
  private samples: number[] = [];
  private windowStart = -1;
  private downRun = 0;
  private upRun = 0;

  constructor(options: AdaptiveQualityOptions) {
    this.max = options.max;
    this.downMs = options.downMs ?? ADAPTIVE_DEFAULTS.downMs;
    this.upMs = options.upMs ?? ADAPTIVE_DEFAULTS.upMs;
    this.windowSec = options.windowSec ?? ADAPTIVE_DEFAULTS.windowSec;
    this.downLimit = options.downStreak ?? ADAPTIVE_DEFAULTS.downStreak;
    this.upLimit = options.upStreak ?? ADAPTIVE_DEFAULTS.upStreak;
    this.current = options.max;
  }

  /** Calidad vigente (la que debe aplicarse a los efectos). */
  get quality(): FxQuality { return this.current; }

  /**
   * Reinicia la adaptación con un nuevo techo (el jugador cambió el ajuste a
   * mano): se vuelve al techo y se olvida lo aprendido.
   */
  setCeiling(max: FxQuality): void {
    this.max = max;
    this.current = max;
    this.samples = [];
    this.windowStart = -1;
    this.downRun = 0;
    this.upRun = 0;
  }

  /**
   * Añade la medida de un frame. Devuelve `true` si la calidad cambió (quien
   * llama debe aplicarla). Los huecos absurdos (pestaña oculta) se acotan.
   */
  push(frameMs: number, nowSec: number): boolean {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return false;
    const sample = Math.min(frameMs, 250);
    if (this.windowStart < 0) this.windowStart = nowSec;
    this.samples.push(sample);
    if (nowSec - this.windowStart < this.windowSec) return false;

    const p95 = p95Of(this.samples);
    this.samples = [];
    this.windowStart = nowSec;

    if (p95 > this.downMs) { this.downRun += 1; this.upRun = 0; }
    else if (p95 < this.upMs) { this.upRun += 1; this.downRun = 0; }
    else { this.downRun = 0; this.upRun = 0; }

    const index = FX_QUALITIES.indexOf(this.current);
    if (this.downRun >= this.downLimit && index > 0) {
      this.current = FX_QUALITIES[index - 1] as FxQuality;
      this.downRun = 0;
      this.upRun = 0;
      return true;
    }
    if (this.upRun >= this.upLimit && this.current !== this.max) {
      const ceiling = FX_QUALITIES.indexOf(this.max);
      if (index < ceiling) {
        this.current = FX_QUALITIES[index + 1] as FxQuality;
        this.upRun = 0;
        this.downRun = 0;
        return true;
      }
    }
    return false;
  }
}

function p95Of(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor(0.95 * sorted.length));
  return sorted[index] ?? 0;
}
