export type PieceKind = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';

export interface Vec2 {
  x: number;
  y: number;
}

export type RotationState = 0 | 1 | 2 | 3;

/** Board dimensions: 10 cols x 20 visible rows (+ hidden spawn buffer). */
export const COLS = 10;
export const VISIBLE_ROWS = 20;
export const HIDDEN_ROWS = 2;
export const TOTAL_ROWS = VISIBLE_ROWS + HIDDEN_ROWS;

export type CellValue = PieceKind | 'G' | 'R' | 'X' | 0; // 'X' = chatarra (no confundir con la pieza J)
export type Grid = CellValue[][]; // grid[row][col], row 0 = bottom

export interface ActivePiece {
  kind: PieceKind;
  rotation: RotationState;
  /** Board coords of the piece origin (col, row from bottom). */
  x: number;
  y: number;
}

export type GamePhase = 'ready' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'classic' | 'chaos';

export interface GameResult {
  score: number;
  level: number;
  lines: number;
  mode: GameMode;
  seed?: number;
}

export type ClearType = 'single' | 'double' | 'triple' | 'tetris';
export type TSpinKind = 'none' | 'mini' | 'full';

/** Unión discriminada de todo lo que el motor comunica a la vista. */
export interface GameEventMove { type: 'move' }
export interface GameEventRotate { type: 'rotate' }
export interface GameEventLock { type: 'lock'; cells: Vec2[] }
/** Nueva pieza en juego (tras el spawn o un swap de la reserva). */
export interface GameEventSpawn { type: 'spawn' }
export interface GameEventHold { type: 'hold' }
export interface GameEventHardDrop {
  type: 'harddrop';
  cells: Vec2[];
  /** Filas recorridas en la caída instantánea. */
  distance: number;
}
export interface GameEventLevelUp { type: 'levelup'; level: number }
/**
 * Fin de partida. `reason` formaliza el top-out:
 *  - `blockout`: la pieza nueva no cabe al aparecer;
 *  - `lockout`: la pieza se fijó con todas sus celdas en las filas ocultas.
 */
export type TopOutReason = 'blockout' | 'lockout';
export interface GameEventGameOver { type: 'gameover'; scoreGained: number; reason: TopOutReason }
export interface GameEventClear {
  type: 'clear';
  /** Número de líneas limpiadas (1-4). */
  lines: number;
  /** Tipo de clear: single/double/triple/tetris. */
  clearType: ClearType;
  /** Filas limpiadas (índices base-abajo). */
  rows: number[];
  /** Celdas de la pieza que provocó el clear. */
  cells: Vec2[];
  /** Puntos ganados en esta jugada (base × nivel + B2B + combo + Perfect Clear). */
  scoreGained: number;
  /** Nivel tras el clear. */
  level: number;
  /** Racha de combo actual (0 si no hay racha activa). */
  comboCount: number;
  /** Clasificación T-spin de la pieza fijada ('none' si no lo es). */
  tSpin: TSpinKind;
  /** Longitud de la racha Back-to-Back tras este clear (0 = sin racha). */
  b2b: number;
  /** El tablero queda vacío tras limpiar. */
  perfectClear: boolean;
  /** De dónde viene el clear: pieza fijada (por defecto) o explosión de bomba. */
  source?: 'piece' | 'bomb';
}
export interface GameEventCombo {
  type: 'combo';
  /** Racha de combo actual. */
  comboCount: number;
  /** Puntos de bono de combo otorgados en esta jugada. */
  comboBonus: number;
  /** Nivel actual. */
  level: number;
}
/** T-spin que no limpia líneas: puntúa por sí solo y no rompe la racha de clear. */
export interface GameEventTSpin {
  type: 'tspin';
  kind: Exclude<TSpinKind, 'none'>;
  scoreGained: number;
}
export interface GameEventBomb {
  type: 'bomb';
  rows: number[];
  cells: Vec2[];
  /** Filas reventadas que además se puntúan como clear (decisión B4). */
  linesCleared: number;
  /** Puntos ganados por esas filas (0 si la explosión no limpió nada). */
  scoreGained: number;
}
/** Powerup que se consume sin encontrar objetivo (bomba/rayo/taladro). */
export interface GameEventFizzle {
  type: 'fizzle';
  special: 'bomb' | 'bolt' | 'drill';
}
export interface GameEventBolt {
  type: 'bolt';
  rows: number[];
  cells: Vec2[];
}
export interface GameEventDrill {
  type: 'drill';
  /** Celdas destruidas por el taladro. */
  cells: Vec2[];
}
export interface GameEventJunk {
  type: 'junk';
  cells: Vec2[];
}
export interface GameEventLightning {
  type: 'lightning';
  /** Celdas destruidas por el relámpago. */
  cells: Vec2[];
}
export interface GameEventHail {
  type: 'hail';
  /** Columnas objetivo del granizo. */
  columns: number[];
}
export interface GameEventDrillStrike {
  type: 'drill-strike';
  /** Columna perforada. */
  column: number;
  /** Celdas convertidas en roca roja. */
  cells: Vec2[];
}

export type GameEvent =
  | GameEventMove
  | GameEventRotate
  | GameEventLock
  | GameEventSpawn
  | GameEventHold
  | GameEventHardDrop
  | GameEventLevelUp
  | GameEventGameOver
  | GameEventClear
  | GameEventCombo
  | GameEventTSpin
  | GameEventBomb
  | GameEventBolt
  | GameEventDrill
  | GameEventJunk
  | GameEventLightning
  | GameEventHail
  | GameEventDrillStrike
  | GameEventFizzle;

export type GameEventType = GameEvent['type'];

/** Bonus adicional por tipo de clear (sumado a LINE_POINTS antes de multiplicar por nivel). */
export const CLEAR_TYPE_BONUS: Record<ClearType, number> = {
  single: 0,
  double: 50,
  triple: 150,
  tetris: 400,
};

/** Nombres legibles para cada tipo de clear (usado en UI y toasts). */
export const CLEAR_TYPE_LABEL: Record<ClearType, string> = {
  single: 'Single',
  double: 'Doble',
  triple: 'Triple',
  tetris: 'TETRIS',
};

/** Colores temáticos para cada tipo de clear (estilo papercraft). */
export const CLEAR_TYPE_COLOR: Record<ClearType, number> = {
  single: 0xffffff,   // blanco papel
  double: 0xffcb3d,   // amarillo papel (pieza O)
  triple: 0xb477e6,   // púrpura papel (pieza T)
  tetris: 0x46c6d4,   // cian papel (pieza I)
};

/**
 * Calcula el bono de combo escalonado según la racha y el nivel.
 * - Racha 1: solo bono base (50 × combo × nivel)
 * - Racha 2-4: +25 × nivel adicional
 * - Racha 5-9: +50 × nivel adicional
 * - Racha 10+: +100 × nivel adicional
 */
export function comboBonusFor(combo: number, level: number): number {
  if (combo <= 0) return 0;
  const base = 50 * combo * level;
  let extra = 0;
  if (combo >= 10) extra = 100 * level;
  else if (combo >= 5) extra = 50 * level;
  else if (combo >= 2) extra = 25 * level;
  return base + extra;
}

export const ALL_KINDS: PieceKind[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

export const PIECE_COLORS: Record<PieceKind, number> = {
  I: 0x46c6d4, // papel aqua
  O: 0xffcb3d, // papel amarillo
  T: 0xb477e6, // papel uva
  S: 0x63c26b, // papel verde hoja
  Z: 0xe4573f, // papel rojo
  J: 0x4d8fe0, // papel azul
  L: 0xf2953a  // papel naranja
};

export const LINE_POINTS = [0, 100, 300, 500, 800] as const;

/** Puntos de un T-spin con líneas (× nivel). Mini no puede pasar de 2 líneas. */
export const TSPIN_POINTS: { mini: readonly number[]; full: readonly number[] } = {
  mini: [0, 200, 400],
  full: [0, 800, 1200, 1600]
};
/** Puntos de un T-spin sin líneas (× nivel). */
export const TSPIN_NO_LINES: { mini: number; full: number } = { mini: 100, full: 400 };
/** Extra de los clears difíciles encadenados (Back-to-Back): base × 1.5. */
export const B2B_MULTIPLIER = 1.5;
/** Puntos de Perfect Clear por líneas limpiadas (× nivel). */
export const PERFECT_CLEAR_POINTS = [0, 800, 1200, 1800, 2000] as const;

/** Estadísticas acumuladas de la partida (resumen final). */
export interface RunStats {
  /** Piezas fijadas (incluye los powerups consumidos). */
  pieces: number;
  clears: Record<ClearType, number>;
  tspins: { mini: number; full: number };
  maxCombo: number;
  maxB2b: number;
  perfectClears: number;
  holds: number;
  hardDrops: number;
}

export function emptyRunStats(): RunStats {
  return {
    pieces: 0,
    clears: { single: 0, double: 0, triple: 0, tetris: 0 },
    tspins: { mini: 0, full: 0 },
    maxCombo: 0,
    maxB2b: 0,
    perfectClears: 0,
    holds: 0,
    hardDrops: 0
  };
}

/** Lines needed to advance one level (classic rule). */
export const LINES_PER_LEVEL = 10;
/** Seconds of play that advance one level even without clearing lines. */
export const SECONDS_PER_LEVEL = 45;
/** Level cap: gravity, gauge and stage themes stop progressing here. */
export const MAX_LEVEL = 20;

/* --- Modo caos: piezas especiales (unico mecanico del modo) --- */
/** Probabilidad de que la proxima pieza nazca especial. */
export const SPECIAL_PROBABILITY = 0.07;
/** Bomba: filas que revienta al bloquearse (la de aterrizaje y la contigua). */
export const BOMB_ROWS = 2;
/** Rayo: bloques que rompe bajo la pieza (los mas altos de su base). */
export const BOLT_BREAKS = 4;
/** Taladro: filas que se hunde destruyendo los bloques bajo su base. */
export const DRILL_DEPTH = 2;
/** Chatarra: bloques de basura que deja la pieza desventajosa al bloquearse. */
export const JUNK_CELLS = 4;
/** Color gris-marrón de los bloques de chatarra. */
export const JUNK_COLOR = 0x9d8a6b;
/** Gránido: columnas de basura simultáneas por descarga. */
export const HAIL_COLUMNS = 2;
/** Altura máxima de montículo antes de que el gránido colapse (límites de la cuadrícula). */
export const PILE_LIMIT = 18;

/* --- Taladro/rayo (solo modo Caos) --- */
/** Color de la roca roja dejada por el taladro. */
export const DRILL_COLOR = 0xe4573f; // rojo igual que Z, pero como celda 'R' diferenciada
/** Ancho máximo del cono de perforación (celdas a cada lado del eje). */
export const DRILL_CONE_WIDTH = 1;
/** Número de columnas objetivo por descarga de taladro. */
export const DRILL_COLUMNS = 1;

export interface LevelProgress {
  /** 0..1 progress toward the next level (largest of lines/time). */
  ratio: number;
  /** Which rule is currently ahead. */
  source: 'lines' | 'time';
  /** Líneas limpiadas desde el inicio del nivel actual (0..LINES_PER_LEVEL). */
  linesIntoLevel: number;
  /** True when the level cap has been reached. */
  atMax: boolean;
}
