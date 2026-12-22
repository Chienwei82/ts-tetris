import { COLS, TOTAL_ROWS } from './types.js';
import type { Grid, PieceKind, RotationState, TSpinKind } from './types.js';

/**
 * Clasificación de T-spins sobre SRS estricto (lógica pura, sin DOM):
 * - La última acción sobre la pieza fue una rotación.
 * - Al menos 3 de las 4 esquinas alrededor del centro de la T están ocupadas
 *   (paredes y suelo cuentan como ocupados; el techo está abierto).
 * - Con las dos esquinas frontales ocupadas es completo; con una sola es mini,
 *   salvo que la rotación usara el último kick de la tabla (índice 4).
 */
const CORNERS: readonly (readonly [number, number])[] = [
  [-1, 1],
  [1, 1],
  [-1, -1],
  [1, -1]
];

/** Esquinas frontales (hacia donde apunta el tallo de la T) por estado de rotación. */
const FRONT_CORNERS: Record<RotationState, readonly string[]> = {
  0: ['-1,1', '1,1'],
  1: ['1,1', '1,-1'],
  2: ['-1,-1', '1,-1'],
  3: ['-1,1', '-1,-1']
};

function occupied(grid: Grid, x: number, y: number): boolean {
  if (x < 0 || x >= COLS || y < 0) return true; // paredes y suelo
  if (y >= TOTAL_ROWS) return false; // el techo está abierto
  const value = grid[y]?.[x];
  return value !== undefined && value !== 0;
}

export interface TSpinContext {
  kind: PieceKind;
  rotation: RotationState;
  x: number;
  y: number;
  grid: Grid;
  /** La última acción sobre la pieza fue una rotación (no un desplazamiento ni caída). */
  lastActionWasRotation: boolean;
  /** Índice del kick SRS aplicado en esa rotación (0 = sin desplazamiento). */
  lastKickIndex: number;
}

export function classifyTSpin(ctx: TSpinContext): TSpinKind {
  if (ctx.kind !== 'T' || !ctx.lastActionWasRotation) return 'none';
  let occupiedCount = 0;
  let frontCount = 0;
  const front = FRONT_CORNERS[ctx.rotation];
  for (const [dx, dy] of CORNERS) {
    if (!occupied(ctx.grid, ctx.x + dx, ctx.y + dy)) continue;
    occupiedCount++;
    if (front.includes(dx + ',' + dy)) frontCount++;
  }
  if (occupiedCount < 3) return 'none';
  if (frontCount === 2) return 'full';
  return ctx.lastKickIndex === 4 ? 'full' : 'mini';
}
