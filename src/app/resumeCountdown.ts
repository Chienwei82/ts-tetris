/** Duración de cada número de la cuenta atrás al reanudar (ms reales). */
export const RESUME_BEAT_MS = 360;

export interface CountdownTick {
  /** true cuando cambió el texto visible (p. ej. 3 → 2 → 1 → ''). */
  changed: boolean;
  /** Número actual ('3', '2', '1') o '' cuando no está activa. */
  label: string;
  /** true en el frame exacto en que termina y debe reanudarse el motor. */
  finished: boolean;
}

/**
 * Cuenta atrás breve (3 · 2 · 1) al reanudar desde pausa para que la pieza no
 * caiga de golpe al volver de una interrupción (llamada, cambio de pestaña…).
 *
 * Usa marcas de reloj reales (`nowMs`) y no `dt` recortado de física, así dura
 * ~1,1 s reales independientemente de la tasa de FPS del dispositivo.
 */
export class ResumeCountdown {
  private readonly beatMs: number;
  private endsAtMs = 0;
  private totalBeats = 0;
  private currentLabel = '';
  private running = false;

  constructor(beatMs = RESUME_BEAT_MS) {
    this.beatMs = Math.max(50, beatMs);
  }

  get active(): boolean { return this.running; }
  get label(): string { return this.currentLabel; }

  /** Inicia una cuenta atrás de `beats` pasos (por defecto 3). Devuelve la etiqueta inicial. */
  start(beats = 3, nowMs = performance.now()): string {
    const count = Math.max(1, Math.floor(beats));
    this.totalBeats = count;
    this.endsAtMs = nowMs + count * this.beatMs;
    this.currentLabel = String(count);
    this.running = true;
    return this.currentLabel;
  }

  /** Cancela la cuenta atrás sin disparar `finished`. */
  cancel(): void {
    this.running = false;
    this.endsAtMs = 0;
    this.totalBeats = 0;
    this.currentLabel = '';
  }

  /** Evalúa la cuenta atrás en el instante monotónico `nowMs`. */
  tick(nowMs: number): CountdownTick {
    if (!this.running) return { changed: false, label: '', finished: false };
    const remaining = this.endsAtMs - nowMs;
    if (!Number.isFinite(remaining) || remaining <= 0) {
      this.running = false;
      this.endsAtMs = 0;
      this.totalBeats = 0;
      this.currentLabel = '';
      return { changed: true, label: '', finished: true };
    }
    const next = String(Math.min(this.totalBeats, Math.ceil(remaining / this.beatMs)));
    const changed = next !== this.currentLabel;
    this.currentLabel = next;
    return { changed, label: next, finished: false };
  }
}
