import type { GamePhase } from '../game/types.js';

/** Duración mínima de partida (con puntos) a partir de la cual reiniciar pide confirmación. */
export const RESTART_CONFIRM_MS = 20_000;
/** Margen para pulsar R la segunda vez (confirmación "en dos toques"). */
export const RESTART_CONFIRM_WINDOW_MS = 2_500;

export interface RestartRequest {
  phase: GamePhase;
  /** Tiempo real jugado en la partida en curso (ms). */
  playedMs: number;
  score: number;
  /** Marca de tiempo actual (ms, mismo reloj que `armedUntil`). */
  now: number;
  /** Hasta cuándo sigue armada la confirmación (0 = sin armar). */
  armedUntil: number;
}

export type RestartDecision = 'restart' | 'arm';

/**
 * Decide qué hacer con un R: reiniciar ya o pedir confirmación.
 *
 * Proteger una partida solo tiene sentido si está en curso, lleva un rato y
 * tiene puntos que perder; en el resto de casos (inicio, fin de partida, o
 * acabar de empezar) el reinicio es inmediato, como siempre.
 */
export function restartDecision(r: RestartRequest): RestartDecision {
  const inRun = r.phase === 'playing' || r.phase === 'paused';
  const worthProtecting = inRun && r.playedMs >= RESTART_CONFIRM_MS && r.score > 0;
  if (!worthProtecting) return 'restart';
  return r.now <= r.armedUntil ? 'restart' : 'arm';
}
