import type { PieceKind, RotationState, Vec2 } from './types.js';

/** Spawn-orientation cells relative to the piece origin. */
const BASE_CELLS: Record<PieceKind, Vec2[]> = {
  I: [
    { x: -1, y: 0 },
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 }
  ],
  O: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 }
  ],
  T: [
    { x: -1, y: 0 },
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 }
  ],
  S: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: -1, y: 1 },
    { x: 0, y: 1 }
  ],
  Z: [
    { x: -1, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 }
  ],
  J: [
    { x: -1, y: 0 },
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: -1, y: 1 }
  ],
  L: [
    { x: -1, y: 0 },
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 }
  ]
};

/** Rotate a cell 90° clockwise in a y-up board space. */
export function rotateCWCell(c: Vec2): Vec2 {
  return { x: c.y, y: -c.x };
}

/** Rotate a cell 90° counter-clockwise. */
export function rotateCCWCell(c: Vec2): Vec2 {
  return { x: -c.y, y: c.x };
}

/** Cells of a piece kind in a given rotation state (0 = spawn). */
export function cellsForRotation(kind: PieceKind, rotation: RotationState): Vec2[] {
  return rotationCells(kind, rotation).map((c) => ({ x: c.x, y: c.y }));
}

/**
 * Celdas relativas de una pieza en una rotación, **solo lectura**. Las tablas se
 * calculan una vez: quien necesite una copia propia llama a `cellsForRotation`.
 * Así las colisiones y la búsqueda de hueco de la caída instantánea no asignan
 * memoria.
 */
export function rotationCells(kind: PieceKind, rotation: RotationState): readonly Vec2[] {
  const states = ROTATIONS[kind];
  const index = ((rotation % 4) + 4) % 4;
  return states[index] ?? states[0] ?? EMPTY_CELLS;
}

const EMPTY_CELLS: readonly Vec2[] = [];

/** Absolute board cells for an active piece. */
export function cellsForPiece(
  kind: PieceKind,
  rotation: RotationState,
  px: number,
  py: number
): Vec2[] {
  const cells = rotationCells(kind, rotation);
  const out: Vec2[] = new Array<Vec2>(cells.length);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c) out[i] = { x: px + c.x, y: py + c.y };
  }
  return out;
}

/**
 * Tabla de rotaciones precalculada (7 piezas × 4 estados). La O es idéntica en
 * las cuatro rotaciones (SRS no la gira) y por eso se repite.
 */
const ROTATIONS: Record<PieceKind, readonly (readonly Vec2[])[]> = ((): Record<PieceKind, readonly (readonly Vec2[])[]> => {
  const table = {} as Record<PieceKind, readonly (readonly Vec2[])[]>;
  for (const kind of Object.keys(BASE_CELLS) as PieceKind[]) {
    const base = BASE_CELLS[kind];
    if (kind === 'O') {
      table[kind] = [base, base, base, base];
      continue;
    }
    const states: Vec2[][] = [];
    let current: Vec2[] = base.map((c) => ({ x: c.x, y: c.y }));
    for (let i = 0; i < 4; i++) {
      states.push(current);
      current = current.map(rotateCWCell);
    }
    table[kind] = states;
  }
  return table;
})();

type KickTable = Record<string, Vec2[]>;

const KICKS_180: KickTable = {
  '0>2': [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: 0 }, { x: -1, y: 0 }],
  '2>0': [{ x: 0, y: 0 }, { x: 0, y: -1 }, { x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 0 }, { x: 1, y: 0 }],
  '1>3': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }, { x: 1, y: 1 }, { x: 0, y: 2 }, { x: 0, y: 1 }],
  '3>1': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: 2 }, { x: -1, y: 1 }, { x: 0, y: 2 }, { x: 0, y: 1 }]
};

const JLSTZ_KICKS: KickTable = {
  '0>1': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: 1 }, { x: 0, y: -2 }, { x: -1, y: -2 }],
  '1>0': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: -1 }, { x: 0, y: 2 }, { x: 1, y: 2 }],
  '1>2': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: -1 }, { x: 0, y: 2 }, { x: 1, y: 2 }],
  '2>1': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: 1 }, { x: 0, y: -2 }, { x: -1, y: -2 }],
  '2>3': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: -2 }, { x: 1, y: -2 }],
  '3>2': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: -1 }, { x: 0, y: 2 }, { x: -1, y: 2 }],
  '3>0': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: -1 }, { x: 0, y: 2 }, { x: -1, y: 2 }],
  '0>3': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: -2 }, { x: 1, y: -2 }],
  ...KICKS_180
};

const I_KICKS: KickTable = {
  '0>1': [{ x: 0, y: 0 }, { x: -2, y: 0 }, { x: 1, y: 0 }, { x: -2, y: -1 }, { x: 1, y: 2 }],
  '1>0': [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: -1, y: 0 }, { x: 2, y: 1 }, { x: -1, y: -2 }],
  '1>2': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: 2, y: 0 }, { x: -1, y: 2 }, { x: 2, y: -1 }],
  '2>1': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -2, y: 0 }, { x: 1, y: -2 }, { x: -2, y: 1 }],
  '2>3': [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: -1, y: 0 }, { x: 2, y: 1 }, { x: -1, y: -2 }],
  '3>2': [{ x: 0, y: 0 }, { x: -2, y: 0 }, { x: 1, y: 0 }, { x: -2, y: -1 }, { x: 1, y: 2 }],
  '3>0': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -2, y: 0 }, { x: 1, y: -2 }, { x: -2, y: 1 }],
  '0>3': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: 2, y: 0 }, { x: -1, y: 2 }, { x: 2, y: -1 }],
  ...KICKS_180
};

/** SRS wall-kick offsets (90° and 180°) to try when rotating from `from` to `to`. */
export function getKicks(kind: PieceKind, from: RotationState, to: RotationState): Vec2[] {
  if (kind === 'O') return [{ x: 0, y: 0 }];
  const key = `${from}>${to}`;
  const table = kind === 'I' ? I_KICKS : JLSTZ_KICKS;
  return table[key] ?? [{ x: 0, y: 0 }];
}

/** 7-bag randomizer: shuffled bag of the 7 kinds. `rng` injectable for tests. */
export function shuffledBag(rng: () => number = Math.random): PieceKind[] {
  const bag: PieceKind[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = bag[i];
    const b = bag[j];
    if (a === undefined || b === undefined) continue;
    bag[i] = b;
    bag[j] = a;
  }
  return bag;
}
