import { CLEAR_TYPE_LABEL } from '../game/types.js';
import type { ClearType, TSpinKind } from '../game/types.js';

export interface ClearSummaryInput {
  clearType: ClearType;
  lines: number;
  comboCount: number;
  scoreGained: number;
  /** T-spin de la pieza ('none' por defecto). */
  tSpin?: TSpinKind;
  /** Longitud de la racha Back-to-Back tras el clear (0 = sin racha). */
  b2b?: number;
  /** El tablero queda vacío tras limpiar. */
  perfectClear?: boolean;
}

export interface ClearSummary {
  /** Titular del aviso ("¡TETRIS!", "¡T-SPIN DOBLE!", "¡PERFECT CLEAR!"). */
  title: string;
  /** Desglose compacto ("+1200 · Combo x3 · B2B x2"). */
  detail: string;
}

/**
 * Un único aviso por clear, con el desglose legible en lugar de varios toasts
 * encadenados. Prioridad del titular: T-spin > Perfect Clear > tipo de clear.
 */
export function clearSummary(input: ClearSummaryInput): ClearSummary {
  const { clearType, lines, comboCount, scoreGained, tSpin = 'none', b2b = 0, perfectClear = false } = input;
  const label = CLEAR_TYPE_LABEL[clearType] ?? `${lines} líneas`;
  let title: string;
  if (tSpin === 'full') {
    title = lines >= 3 ? '¡T-SPIN TRIPLE!' : lines === 2 ? '¡T-SPIN DOBLE!' : '¡T-SPIN!';
  } else if (tSpin === 'mini') {
    title = lines >= 2 ? '¡MINI T-SPIN DOBLE!' : '¡MINI T-SPIN!';
  } else if (perfectClear) {
    title = '¡PERFECT CLEAR!';
  } else {
    title = clearType === 'tetris' ? '¡TETRIS!' : clearType === 'single' ? 'Línea' : `¡${label.toUpperCase()}!`;
  }
  const parts: string[] = [];
  if (scoreGained > 0) parts.push(`+${scoreGained}`);
  // El combo solo se anuncia a partir de la segunda limpieza encadenada.
  if (comboCount >= 2) parts.push(`Combo x${comboCount}`);
  if (b2b >= 2) parts.push(`B2B x${b2b}`);
  if (perfectClear && title !== '¡PERFECT CLEAR!') parts.push('Perfect Clear');
  if (parts.length === 0) parts.push(label);
  return { title, detail: parts.join(' · ') };
}
