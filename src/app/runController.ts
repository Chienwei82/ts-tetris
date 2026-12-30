import type { GameMode } from '../game/types.js';
import type { GamePlatform } from '../platform/platform.js';
import type { RunSnapshot } from './scoreSubmit.js';

/** Estado del motor que viaja en la instantánea de la partida. */
export interface RunEngineState {
  mode: GameMode;
  score: number;
  level: number;
  lines: number;
  seed?: number;
}

/**
 * Identidad y cronómetro de la partida en curso: `runId` (idempotencia del
 * envío), nivel inicial, plataforma del tablero y duración real jugada.
 *
 * Es lógica pura (sin DOM ni three.js): el bucle de la app solo le pasa la
 * marca de tiempo del rAF mientras se juega, y el resumen/formulario piden un
 * `snapshot()`. Se sacó de `GameApp` para poder probarlo sin navegador.
 */
export class RunController {
  private id = '';
  private startLv = 1;
  private played = 0;
  private plat: GamePlatform = 'pc';
  private lastAt: number | null = null;

  /**
   * Empieza una partida: id nuevo, nivel inicial, plataforma fija y reloj a 0.
   * La plataforma se congela aquí: cambiar de controles a mitad de partida no
   * mueve la marca de tablero.
   */
  begin(id: string, startLevel: number, platform: GamePlatform): void {
    this.id = id;
    this.startLv = startLevel;
    this.plat = platform;
    this.played = 0;
    this.lastAt = null;
  }

  /**
   * Acumula tiempo real jugado entre frames (ms de `performance.now()`).
   * - la primera marca tras empezar no suma (no hay frame anterior);
   * - un hueco de más de 1 s (pestaña oculta, tirón del sistema) no cuenta;
   * - `noteHidden()` reinicia la marca para no contar el hueco al volver.
   */
  tick(now: number): void {
    const gap = this.lastAt === null ? 0 : Math.min(1_000, Math.max(0, now - this.lastAt));
    this.lastAt = now;
    this.played += gap;
  }

  /** La pestaña se ocultó: el hueco hasta la vuelta no debe contar como juego. */
  noteHidden(): void {
    this.lastAt = null;
  }

  get runId(): string { return this.id; }
  get startLevel(): number { return this.startLv; }
  get playedMs(): number { return this.played; }
  get platform(): GamePlatform { return this.plat; }

  /** Instantánea para el envío del puntaje (con semilla si el motor la tiene). */
  snapshot(state: RunEngineState): RunSnapshot {
    const snapshot: RunSnapshot = {
      runId: this.id,
      mode: state.mode,
      platform: this.plat,
      score: state.score,
      level: state.level,
      lines: state.lines,
      startLevel: this.startLv,
      durationMs: this.played,
    };
    if (state.seed !== undefined) snapshot.seed = state.seed;
    return snapshot;
  }
}
