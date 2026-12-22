import { MAX_LEVEL } from '../game/types.js';
import type { GameMode } from '../game/types.js';
import type { GamePlatform } from '../platform/platform.js';
import { GAME_PLATFORMS, isGamePlatform } from '../platform/platform.js';

export type { GameMode };
export type { GamePlatform };
export { GAME_PLATFORMS, isGamePlatform };

/**
 * Tipos compartidos por el cliente y el API de clasificación. Este módulo es
 * puro (sin DOM ni Node) para poder importarlo desde ambos lados y testearlo.
 */

/** Modos que acepta el API (compatibilidad histórica con Caos). */
export const LEADERBOARD_MODES: readonly GameMode[] = ['classic', 'chaos'];

/**
 * Versión de reglas de puntuación (2 = T-spin, Back-to-Back y Perfect Clear).
 * Los tableros v2 se guardan por versión y plataforma: nunca se comparan
 * puntuaciones calculadas con reglas distintas. Los clientes antiguos (sin
 * `rulesetVersion`) siguen enviando a los tableros v1, que quedan archivados.
 */
export const RULESET_VERSION = 2;

/** Tablero concreto del ranking: modo × plataforma × versión de reglas. */
export interface LeaderboardBoard {
  mode: GameMode;
  platform: GamePlatform;
  rulesetVersion: number;
}

/** Entradas que se conservan por modo en el almacén (las mejores). */
export const MAX_ENTRIES_KEPT = 200;
/** Filas que devuelve la API si el cliente no pide otra cosa. */
export const DEFAULT_BOARD_LIMIT = 50;
/** Tope de filas por petición (evita respuestas enormes). */
export const MAX_BOARD_LIMIT = 100;

export const MIN_NICKNAME_LENGTH = 2;
export const MAX_NICKNAME_LENGTH = 16;

/** Duración mínima/máxima aceptada de una partida (anti-abuso básico). */
export const MIN_DURATION_MS = 5_000;
export const MAX_DURATION_MS = 6 * 60 * 60 * 1000;

/** Cotas de cordura para los campos numéricos. */
export const MAX_SCORE = 100_000_000;
export const MAX_LINES = 1_000_000;
export { MAX_LEVEL };

/** Entrada pública: lo que ve cualquier visitante del ranking. */
export interface ScoreEntry {
  id: string;
  nickname: string;
  mode: GameMode;
  /** Tablero de la entrada: PC (teclado/ratón) o Móvil (táctil). */
  platform: GamePlatform;
  /** Versión de reglas con la que se puntuó (1 = anterior, 2 = vigente). */
  rulesetVersion: number;
  score: number;
  level: number;
  lines: number;
  startLevel: number;
  /** ISO-8601 en UTC. */
  createdAt: string;
}

/** Entrada tal y como se guarda: añade datos internos que no se publican. */
export interface StoredScoreEntry extends ScoreEntry {
  playerId: string;
  seed?: number;
}

/** Payload que envía el juego al terminar una partida. */
export interface ScoreSubmission {
  /** UUID generado al empezar la partida: idempotencia del envío. */
  runId: string;
  /** UUID anónimo persistente del jugador (localStorage). */
  playerId: string;
  nickname: string;
  mode: GameMode;
  score: number;
  level: number;
  lines: number;
  /** Nivel elegido en el selector al empezar. Solo el nivel 1 entra al ranking. */
  startLevel: number;
  /** Tiempo jugado (sin pausas ni pestaña oculta). */
  durationMs: number;
  seed?: number;
  appVersion?: string;
  /**
   * Versión de reglas de la partida. Ausente = cliente antiguo (tablero v1).
   * Con valor, debe ser la vigente y `platform` es obligatoria.
   */
  rulesetVersion?: number;
  /** Plataforma del tablero: `pc` o `mobile` (obligatoria en la v2). */
  platform?: GamePlatform;
}

export interface PersonalBest {
  score: number;
  /** Puesto global (1 = mejor) o `null` si la marca no está en la tabla. */
  rank: number | null;
  /** Solo en el envío: ¿esta partida mejoró la marca personal del modo? */
  improved: boolean;
}

export interface SubmitScoreResponse {
  ranked: boolean;
  rank: number | null;
  entry: ScoreEntry;
  personalBest: PersonalBest;
  total: number;
}

export interface BoardMe {
  rank: number | null;
  entry: ScoreEntry;
}

export interface LeaderboardResponse {
  mode: GameMode;
  platform: GamePlatform;
  rulesetVersion: number;
  total: number;
  entries: ScoreEntry[];
  me?: BoardMe;
}

/** Cuerpo estable de error de la API. */
export interface ApiErrorBody {
  error: string;
  message: string;
  field?: string;
}
