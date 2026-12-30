import type { Vec2 } from '../types.js';

export type { Vec2 } from '../types.js';

/** Mutadores disponibles en el modo Caos (tormentas). */
export type MutatorId = 'wind' | 'rain' | 'lightning' | 'hail' | 'drill';

/** Dirección de un empuje de viento: izquierda o derecha. */
export type WindDir = -1 | 1;

/**
 * Punto de extensión que el director usa para aplicar reglas sobre el motor.
 * El director es lógica pura: no conoce el tablero ni la vista.
 */
export interface MutatorHost {
  /** Empuja la pieza activa una celda. Devuelve si pudo moverse. */
  pushWind(dir: WindDir): boolean;
  /** Activa o desactiva el suelo resbaladizo de la lluvia. */
  setSlippery(on: boolean): void;
  /** Relámpago: corta la columna central de las celdas objetivo y deja caer el resto. */
  lightningStrike(cells: Vec2[]): void;
  /** Gránido: deja celdas basura en las columnas objetivo. */
  dropHail(columns: number[]): void;
  /** Elimina las celdas de granizo temporales del tablero. */
  meltHail(): void;
  /** Taladro: perfora un cono en la columna hasta el fondo, dejando roca roja 'R'. */
  drillStrike(column: number): void;
  /** Columnas del tablero con al menos un bloque (para elegir objetivos del relámpago). */
  occupiedColumns(): number[];
  /** Fila más alta ocupada en la columna (o -1). */
  topCell(col: number): number;
  /**
   * La pieza recién aparecida sigue en su ventana de gracia: las tormentas que
   * la golpearían de inmediato (viento, rayo, granizo) esperan.
   */
  stormGraceActive(): boolean;
  /** Columnas que ocupa la pieza activa: rayos y granizo no las eligen como objetivo. */
  activeColumns(): number[];
}

/**
 * Eventos del ciclo de una tormenta. Los que afectan al juego (dirección del
 * viento, duración, empuje) salen del RNG de reglas; la vista solo los decora.
 */
export type MutatorEvent =
  | { kind: 'warn'; mutator: MutatorId; seconds: number }
  | { kind: 'start'; mutator: MutatorId; seconds: number }
  | { kind: 'end'; mutator: MutatorId }
  | { kind: 'wind-warn'; dir: WindDir; seconds: number }
  | { kind: 'wind-gust'; dir: WindDir; moved: boolean }
  | { kind: 'lightning'; cells: Vec2[] }
  | { kind: 'hail'; columns: number[] }
  | { kind: 'drill'; column: number; cells: Vec2[] }
  | { kind: 'drill-warn'; column: number; seconds: number };
