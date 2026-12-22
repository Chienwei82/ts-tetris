import {
  B2B_MULTIPLIER,
  CLEAR_TYPE_BONUS,
  LINE_POINTS,
  PERFECT_CLEAR_POINTS,
  TSPIN_NO_LINES,
  TSPIN_POINTS,
  comboBonusFor
} from './types.js';
import type { ClearType, TSpinKind } from './types.js';

/**
 * Puntuación de una jugada (lógica pura, testeada). Sustituye a la fórmula
 * antigua y la conserva exactamente cuando no hay T-spin, B2B ni Perfect Clear:
 *   base   = (LINE_POINTS[n] + CLEAR_TYPE_BONUS[tipo]) × nivel
 *   total  = base + comboBonus + perfectBonus   (B2B añade floor(base × 0.5))
 */
export interface ClearScoreInput {
  /** Líneas limpiadas (0 = sin clear; solo posible con un T-spin sin líneas). */
  lines: number;
  clearType: ClearType | null;
  tSpin: TSpinKind;
  /** La racha Back-to-Back ya venía activa antes de esta jugada. */
  b2bActive: boolean;
  level: number;
  /** Racha de combo tras incrementar (0 si no hay racha activa). */
  combo: number;
  perfectClear: boolean;
}

export interface ClearScoreResult {
  /** Puntos totales de la jugada. */
  total: number;
  /** Base × nivel antes del multiplicador B2B. */
  base: number;
  b2bBonus: number;
  comboBonus: number;
  perfectBonus: number;
}

/** Clears "difíciles": alimentan (y mantienen) la racha Back-to-Back. */
export function isDifficultClear(clearType: ClearType | null, tSpin: TSpinKind): boolean {
  if (tSpin !== 'none') return true;
  return clearType === 'tetris';
}

function tSpinPoints(tSpin: TSpinKind, lines: number): number {
  if (tSpin === 'none') return 0;
  const table = TSPIN_POINTS[tSpin];
  const index = Math.min(Math.max(0, lines), table.length - 1);
  return table[index] ?? 0;
}

export function scoreClear(input: ClearScoreInput): ClearScoreResult {
  const { level, lines, clearType, tSpin } = input;
  const hasLines = lines > 0 && clearType !== null;
  let basePoints = 0;
  if (hasLines) {
    basePoints = tSpin === 'none'
      ? (LINE_POINTS[lines as 1 | 2 | 3 | 4] ?? 0) + CLEAR_TYPE_BONUS[clearType]
      : tSpinPoints(tSpin, lines);
  } else if (tSpin !== 'none') {
    basePoints = TSPIN_NO_LINES[tSpin];
  }
  const base = basePoints * level;
  const difficult = hasLines && isDifficultClear(clearType, tSpin);
  const b2bBonus = difficult && input.b2bActive ? Math.floor(base * (B2B_MULTIPLIER - 1)) : 0;
  const comboBonus = hasLines && input.combo > 0 ? comboBonusFor(input.combo, level) : 0;
  const perfectBonus = hasLines && input.perfectClear
    ? (PERFECT_CLEAR_POINTS[lines as 1 | 2 | 3 | 4] ?? 0) * level
    : 0;
  return { total: base + b2bBonus + comboBonus + perfectBonus, base, b2bBonus, comboBonus, perfectBonus };
}
