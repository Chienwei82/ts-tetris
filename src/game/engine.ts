import { clearFullRows, collidesAt, createGrid, mergePiece, stackHeight } from './board.js';
import { mulberry32 } from './rng.js';
import { cellsForPiece, getKicks, shuffledBag } from './pieces.js';
import { isDifficultClear, scoreClear } from './scoring.js';
import { classifyTSpin } from './tspin.js';
import { MutatorDirector } from './mutators/director.js';
import type { MutatorConfig } from './mutators/config.js';
import type { MutatorEvent, MutatorHost, WindDir } from './mutators/types.js';
import { BOLT_BREAKS, COLS, DRILL_CONE_WIDTH, DRILL_DEPTH, LINES_PER_LEVEL, MAX_LEVEL, SECONDS_PER_LEVEL, SPECIAL_PROBABILITY, TOTAL_ROWS, VISIBLE_ROWS, emptyRunStats } from './types.js';
import type { ActivePiece, ClearType, GameEvent, GameMode, GamePhase, Grid, LevelProgress, PieceKind, RotationState, RunStats, TSpinKind, Vec2 } from './types.js';

export type SpecialKind = 'bomb' | 'bolt' | 'drill' | 'chatarra';
/** Especiales que pueden salir en Caos (misma probabilidad para todos). */
export const SPECIAL_KINDS: readonly SpecialKind[] = ['bomb', 'bolt', 'drill', 'chatarra'];

/**
 * Zona de impacto que tendría un powerup si se soltara ahora mismo.
 * Es lógica pura (misma aritmética que `applyBomb`/`applyBolt`/`drillSink`) y la
 * usa la vista para dibujar la guía de aterrizaje sin duplicar reglas.
 */
export interface SpecialPreview {
  kind: SpecialKind;
  /** Filas completas afectadas (solo bomba). */
  rows: number[];
  /** Celdas concretas destruidas/marcadas (rayo y taladro). */
  cells: Vec2[];
}

export interface EngineOptions {
  rng?: () => number;
  onEvent?: (e: GameEvent) => void;
  mode?: GameMode;
  seed?: number;
  /** Eventos del ciclo de tormentas (solo modo Caos). */
  onMutatorEvent?: (e: MutatorEvent) => void;
  /** Ajustes de tormentas; los tests aíslan un mutador con `pool`. */
  mutatorConfig?: Partial<MutatorConfig>;
}
const LOCK_DELAY = 0.5;
const MAX_LOCK_RESETS = 15;
/**
 * Ventana de gracia tras la aparición de una pieza (segundos de juego): el
 * viento, el rayo y el granizo no la tocan mientras dura. Evita que una
 * tormenta golpee la pieza recién nacida antes de que el jugador la vea.
 */
export const SPAWN_GRACE_SECONDS = 0.6;

/**
 * Top-out por lock-out: una pieza que se fija con TODAS sus celdas en las
 * filas ocultas (por encima del campo visible) termina la partida, igual que
 * cuando la pieza nueva no cabe al aparecer (block-out).
 */
export function locksAboveVisible(cells: readonly Vec2[]): boolean {
  if (cells.length === 0) return false;
  return cells.every((c) => c.y >= VISIBLE_ROWS);
}

/**
 * Curva logarítmica de gravedad: el intervalo cae como `1 - K·ln(nivel)`.
 * K se calibra para que el nivel 20 nuevo tenga la velocidad del antiguo
 * nivel 10 (~0.064 s), estirando la progresión en todo el rango 1–20.
 */
const LOG_GRAVITY_K = (1 - 0.06415158495985583) / Math.log(20);

export function gravityInterval(level: number): number {
  const l = Math.max(1, level);
  const t = 1 - LOG_GRAVITY_K * Math.log(l);
  return Math.min(1, Math.max(0.03, t));
}

export class TetrisEngine implements MutatorHost {
  grid: Grid = createGrid();
  active: ActivePiece | null = null;
  queue: PieceKind[] = [];
  holdKind: PieceKind | null = null;
  holdSpecial: SpecialKind | null = null;
  canHold = true;
  phase: GamePhase = 'ready';
  score = 0; lines = 0; level = 1; combo = -1;
  /** Estadísticas de la partida para el resumen final (se reinician en `start`). */
  stats: RunStats = emptyRunStats();
  /** Última acción sobre la pieza activa: ¿fue una rotación? (T-spin). */
  private lastActionWasRotation = false;
  /** Índice del kick SRS usado en la última rotación (4 = kick grande). */
  private lastKickIndex = 0;
  /** Racha de clears difíciles consecutivos (Back-to-Back). */
  private b2bChain = 0;
  /** Líneas totales al empezar el nivel; la regla de líneas es relativa a esta marca. */
  linesAtLevelStart = 0;
  /** Seconds of play accumulated inside the current level (drives the gauge). */
  levelTime = 0;
  softDrop = false;
  readonly mode: GameMode;
  readonly seed?: number;
  special: SpecialKind | null = null;
  /** Lluvia activa: la repetición mantenida acelera (el paso sigue siendo 1 celda). */
  slippery = false;
  /** Ciclo de tormentas del modo Caos (inactivo en Tradicional). */
  readonly mutators: MutatorDirector;
  /** Especial ya decidido para la proxima pieza: el preview lo anuncia. */
  private pendingSpecial: SpecialKind | null = null;
  /** El taladro se hunde una sola vez por pieza (viaja con ella en el HOLD). */
  private drillUsed = false;
  private holdDrillUsed = false;
  /** Columns that currently host hail (garbage) tiles. Read by the renderer for tinting. */
  hailColumns: number[] = [];
  /** Columns currently hosting drill-red tiles. Read by the renderer for tinting. */
  drillColumns: number[] = [];
  /** Bump counter: changes whenever the grid changes (merge/clear/reset). Lets the view sync lazily. */
  gridVersion = 0;
  /** Bump counter: changes whenever the active piece moves, rotates or is replaced. */
  pieceVersion = 0;
  /** Altura de pila cacheada (se recalcula solo cuando el grid cambia). Usada por la música. */
  private _stackHeight = -1;
  /** Devuelve la fila más alta ocupada del grid (o -1 si está vacío). Cacheada por `gridVersion`. */
  get stackHeight(): number { return this._stackHeight; }
  /** Recalcula y cachea la altura de pila. Llama siempre que el grid muta. */
  private refreshStackHeight(): void {
    this._stackHeight = stackHeight(this.grid);
  }
  private fallAcc = 0; private lockAcc = 0; private lockResets = 0;
  /** Fila más baja alcanzada por la pieza activa (Extended Placement: al bajar reinicia `lockResets`). */
  private lowestY = VISIBLE_ROWS;
  /** Segundos de gracia que le quedan a la pieza recién aparecida. */
  private graceTimer = 0;
  private readonly rng: () => number;
  private readonly onEvent?: (e: GameEvent) => void;
  constructor(opts: EngineOptions = {}) {
    this.rng = opts.rng ?? Math.random;
    this.onEvent = opts.onEvent;
    this.mode = opts.mode ?? 'classic';
    this.seed = opts.seed;
    this.chaosRng = mulberry32(opts.seed ?? 0);
    this.mutators = new MutatorDirector({
      seed: opts.seed ?? 0,
      enabled: this.mode === 'chaos',
      host: this,
      config: opts.mutatorConfig,
      onEvent: opts.onMutatorEvent
    });
  }
  private emit(e: GameEvent): void { this.onEvent?.(e); }
  /** Starts a run, optionally from a higher difficulty level (clamped 1..MAX_LEVEL). */
  start(startLevel = 1): void {
    const firstLevel = Math.min(MAX_LEVEL, Math.max(1, Math.floor(startLevel)));
    this.grid = createGrid(); this.queue = [];
    this.holdKind = null; this.holdSpecial = null; this.holdDrillUsed = false; this.canHold = true;
    this.score = 0; this.lines = 0; this.level = firstLevel; this.combo = -1;
    this.stats = emptyRunStats();
    this.lastActionWasRotation = false; this.lastKickIndex = 0; this.b2bChain = 0;
    this.linesAtLevelStart = 0;
    this.levelTime = 0;
    this.fallAcc = 0; this.lockAcc = 0; this.lockResets = 0; this.lowestY = VISIBLE_ROWS; this.softDrop = false;
    this.slippery = false;
    // Estado de tormentas: sin esto, una instancia reutilizada arrastraba las
    // columnas de granizo/roca de la partida anterior.
    this.hailColumns = []; this.drillColumns = [];
    this.graceTimer = 0;
    this.refreshStackHeight();
    this.gridVersion++;
    this.pendingSpecial = this.rollSpecial();
    this.mutators.reset();
    this.refillQueue(); this.phase = 'playing'; this.spawn();
  }
  pause(): void { if (this.phase === 'playing') this.phase = 'paused'; }
  resume(): void { if (this.phase === 'paused') this.phase = 'playing'; }
  private refillQueue(): void { while (this.queue.length < 7) this.queue.push(...shuffledBag(this.rng)); }
  /** RNG con semilla para caos (misma semilla => misma partida); classic usa Math.random. */
  private readonly chaosRng: () => number;
  /** Lanza el dado para una futura pieza: con SPECIAL_PROBABILITY nace especial. */
  private rollSpecial(): SpecialKind | null {
    if (this.mode !== 'chaos') return null;
    if (this.chaosRng() >= SPECIAL_PROBABILITY) return null;
    return SPECIAL_KINDS[Math.floor(this.chaosRng() * SPECIAL_KINDS.length) ?? 0] ?? 'bomb';
  }
  /** Consume el especial pendiente (pieza actual) y decide el del proximo spawn. */
  private nextSpecial(): SpecialKind | null {
    const got = this.pendingSpecial;
    this.pendingSpecial = this.rollSpecial();
    return got;
  }
  /** Especial de la proxima pieza (para el badge del preview). */
  peekSpecial(): SpecialKind | null { return this.pendingSpecial; }
  private spawn(): void {
    this.refillQueue();
    const kind = this.queue.shift() as PieceKind;
    this.refillQueue();
    this.special = this.nextSpecial();
    // La pieza nace con TODAS sus celdas dentro del campo visible. Las filas
    // ocultas quedan como margen para kicks/rotaciones cerca del techo; si una
    // celda sube ahí, el renderer la recorta en vez de pintarla sobre el marco.
    const spawnY = VISIBLE_ROWS - 2;
    this.active = { kind, rotation: 0, x: Math.floor(COLS / 2) - 1, y: spawnY };
    this.fallAcc = 0; this.lockAcc = 0; this.lockResets = 0; this.lowestY = spawnY; this.drillUsed = false;
    this.lastActionWasRotation = false; this.lastKickIndex = 0;
    // Ventana de gracia: las tormentas del Caos no tocan la pieza recién nacida.
    this.graceTimer = SPAWN_GRACE_SECONDS;
    this.pieceVersion++;
    if (this.collidesActive()) {
      this.phase = 'gameover';
      this.emit({ type: 'gameover', scoreGained: this.score, reason: 'blockout' });
    } else {
      this.emit({ type: 'spawn' });
    }
  }
  /** Progreso del temporizador de fijación (0..1) mientras apoya sobre el suelo/pila. */
  get lockProgress(): number {
    if (this.phase !== 'playing' || !this.active || this.lockAcc <= 0) return 0;
    return Math.min(1, this.lockAcc / LOCK_DELAY);
  }
  /** Colisión de la pieza activa en su posición actual (sin asignar celdas). */
  private collidesActive(): boolean {
    if (!this.active) return false;
    return collidesAt(this.grid, this.active.kind, this.active.rotation, this.active.x, this.active.y);
  }
  activeCells(): Vec2[] {
    if (!this.active) return [];
    return this.cellsAt(this.active.x, this.active.y);
  }
  cellsAt(x: number, y: number): Vec2[] {
    if (!this.active) return [];
    return cellsForPiece(this.active.kind, this.active.rotation, x, y);
  }
  ghostY(): number {
    if (!this.active) return 0;
    const { kind, rotation, x } = this.active;
    let y = this.active.y;
    while (!collidesAt(this.grid, kind, rotation, x, y - 1)) y--;
    return y;
  }
  ghostCells(): Vec2[] {
    if (!this.active) return [];
    return this.cellsAt(this.active.x, this.ghostY());
  }
  private touchingGround(): boolean {
    if (!this.active) return false;
    const { kind, rotation, x, y } = this.active;
    return collidesAt(this.grid, kind, rotation, x, y - 1);
  }
  update(dt: number): void {
    if (this.phase !== 'playing' || !this.active) return;
    if (this.graceTimer > 0) this.graceTimer = Math.max(0, this.graceTimer - dt);
    // Tormentas del Caos: avisos, viento y lluvia avanzan con el reloj del juego.
    this.mutators.update(dt);
    if (this.phase !== 'playing' || !this.active) return;
    // Time pressure: a level also falls behind the player breaks at SECONDS_PER_LEVEL.
    this.levelTime += dt;
    if (this.level < MAX_LEVEL && this.levelTime >= SECONDS_PER_LEVEL) this.levelUp();
    const interval = this.softDrop ? Math.min(0.05, gravityInterval(this.level) / 20) : gravityInterval(this.level);
    if (this.touchingGround()) {
      // Taladro: al tocar el monton se hunde de golpe antes de fijarse.
      if (this.drillSink()) return;
      this.lockAcc += dt;
      if (this.lockAcc >= LOCK_DELAY) this.lockPiece();
      return;
    }
    this.lockAcc = 0;
    this.fallAcc += dt;
    let guard = 0;
    while (this.fallAcc >= interval && guard++ < 40) {
      this.fallAcc -= interval;
      if (!this.stepDown(this.softDrop ? 1 : 0)) break;
      if (!this.active || this.phase !== 'playing') break;
      if (this.touchingGround()) break;
    }
  }
  /** Applies one level of extra difficulty (time- or lines-driven) and resets the level clock. */
  private levelUp(): void {
    if (this.level >= MAX_LEVEL) { this.levelTime = SECONDS_PER_LEVEL; return; }
    this.level += 1;
    // La subida por tiempo reinicia también el avance por líneas: ambas reglas
    // compiten desde cero en cada nivel, sin ventanas absolutas heredadas.
    this.linesAtLevelStart = this.lines;
    this.levelTime = 0;
    this.emit({ type: 'levelup', level: this.level });
  }
  /** Gauge data: progress toward the next level, whichever rule (lines/time) is ahead. */
  levelProgress(): LevelProgress {
    const into = Math.max(0, this.lines - this.linesAtLevelStart);
    const linesIntoLevel = Math.min(LINES_PER_LEVEL, into);
    if (this.level >= MAX_LEVEL) return { ratio: 1, source: 'lines', linesIntoLevel, atMax: true };
    const lineRatio = linesIntoLevel / LINES_PER_LEVEL;
    const timeRatio = Math.min(1, this.levelTime / SECONDS_PER_LEVEL);
    return lineRatio >= timeRatio
      ? { ratio: lineRatio, source: 'lines', linesIntoLevel, atMax: false }
      : { ratio: timeRatio, source: 'time', linesIntoLevel, atMax: false };
  }
  private stepDown(softPoints: number): boolean {
    if (!this.active) return false;
    const { kind, rotation, x } = this.active;
    if (collidesAt(this.grid, kind, rotation, x, this.active.y - 1)) return false;
    this.active.y -= 1;
    if (this.active.y < this.lowestY) {
      this.lowestY = this.active.y;
      this.lockResets = 0;
    }
    // Caer (gravedad o caída suave) rompe la condición de "última acción: rotación".
    this.lastActionWasRotation = false;
    this.lastKickIndex = 0;
    this.pieceVersion++;
    if (softPoints > 0) this.score += softPoints;
    return true;
  }
  move(dx: -1 | 1): boolean {
    if (this.phase !== 'playing' || !this.active) return false;
    // Un toque = una celda: la lluvia ya no añade un desplazamiento extra dentro
    // de la misma acción (era el salto de 2 cuadros del modo Caos). La tormenta
    // conserva su efecto en el ritmo de repetición (ver `slipperyRepeatBoost`).
    if (!this.shiftLateral(dx)) return false;
    this.lastActionWasRotation = false;
    this.lastKickIndex = 0;
    this.pieceVersion++;
    this.emit({ type: 'move' });
    this.resetLockDelay();
    return true;
  }
  /** Desplaza la pieza una celda si cabe. No emite eventos ni reinicia el lock. */
  private shiftLateral(dx: -1 | 1): boolean {
    if (!this.active) return false;
    const { kind, rotation, x, y } = this.active;
    if (collidesAt(this.grid, kind, rotation, x + dx, y)) return false;
    this.active.x += dx;
    return true;
  }
  /** Empuje del viento: una celda (la lluvia solo acelera la repetición manual). */
  pushWind(dir: WindDir): boolean {
    if (this.phase !== 'playing' || !this.active) return false;
    if (!this.shiftLateral(dir)) return false;
    this.lastActionWasRotation = false;
    this.lastKickIndex = 0;
    this.pieceVersion++;
    this.resetLockDelay();
    return true;
  }
  /** La lluvia activa/desactiva el suelo resbaladizo (lo llama el director). */
  setSlippery(on: boolean): void { this.slippery = on; }
  /** La pieza recién aparecida sigue en su ventana de gracia (sin tormentas). */
  stormGraceActive(): boolean { return this.graceTimer > 0; }
  /** Columnas que ocupa la pieza activa (rayos y granizo no las golpean). */
  activeColumns(): number[] {
    const cols: number[] = [];
    for (const c of this.activeCells()) if (!cols.includes(c.x)) cols.push(c.x);
    return cols;
  }
  /**
   * Con lluvia, la repetición mantenida acelera: cada paso sigue siendo una
   * celda, pero el ARR se acorta (efecto "resbaladizo" sin saltos dobles).
   * Tradicional siempre devuelve 1 (sin tormentas).
   */
  get slipperyRepeatBoost(): number { return this.slippery ? 0.55 : 1; }
  /**
   * Caída suave (↓ o arrastre táctil). Baja una celda y, si no puede, NO fija la
   * pieza: el lock delay de `update()` sigue corriendo aunque la tecla esté
   * pulsada o el dedo empuje contra el montón. Antes se fijaba al instante y el
   * medio segundo de gracia era inútil en móvil. La caída instantánea
   * (`hardDrop`) sí fija de inmediato, como es habitual.
   */
  moveDown(): boolean {
    if (this.phase !== 'playing' || !this.active) return false;
    const ok = this.stepDown(1);
    if (ok) { this.resetLockDelay(); return true; }
    // El taladro conserva su efecto al tocar el montón.
    if (this.drillSink()) return true;
    return false;
  }
  rotate(dir: 1 | -1): boolean {
    if (this.phase !== 'playing' || !this.active) return false;
    const from = this.active.rotation;
    const to = (((from + dir) % 4) + 4) % 4 as RotationState;
    return this.applyRotation(from, to);
  }
  /** Rotación de 180° (con tabla de kicks 180° estándar). */
  rotate180(): boolean {
    if (this.phase !== 'playing' || !this.active) return false;
    const from = this.active.rotation;
    const to = ((from + 2) % 4) as RotationState;
    return this.applyRotation(from, to);
  }
  private applyRotation(from: RotationState, to: RotationState): boolean {
    if (!this.active) return false;
    const kicks = getKicks(this.active.kind, from, to);
    for (let i = 0; i < kicks.length; i++) {
      const k = kicks[i];
      if (k === undefined) continue;
      const tx = this.active.x + k.x;
      const ty = this.active.y + k.y;
      if (!collidesAt(this.grid, this.active.kind, to, tx, ty)) {
        this.active.rotation = to; this.active.x = tx; this.active.y = ty;
        if (this.active.y < this.lowestY) {
          this.lowestY = this.active.y;
          this.lockResets = 0;
        }
        // El T-spin depende de la última acción y del kick aplicado.
        this.lastActionWasRotation = true;
        this.lastKickIndex = i;
        this.pieceVersion++;
        this.emit({ type: 'rotate' }); this.resetLockDelay(); return true;
      }
    }
    // SRS estricto: si ningún kick de la tabla es válido, la rotación falla.
    // Un desplazamiento arbitrario haría impredecible el control y rompería la
    // clasificación de T-spins (que depende del último kick aplicado).
    return false;
  }
  private resetLockDelay(): void {
    if (this.touchingGround() && this.lockResets < MAX_LOCK_RESETS) { this.lockAcc = 0; this.lockResets++; }
  }
  hardDrop(): void {
    if (this.phase !== 'playing' || !this.active) return;
    const landingY = this.ghostY();
    const distance = this.active.y - landingY;
    this.active.y = landingY;
    // La caída instantánea NO invalida la última rotación: rotar dentro del
    // hueco y soltar con Espacio sigue contando como T-spin (como en el guideline).
    this.pieceVersion++;
    this.score += distance * 2;
    this.stats.hardDrops += 1;
    this.emit({ type: 'harddrop', cells: this.activeCells(), distance });
    this.drillSink(); // el taladro tambien se hunde en la caida instantanea
    this.lockPiece();
  }
  hold(): void {
    if (this.phase !== 'playing' || !this.active || !this.canHold) return;
    const cur = this.active.kind;
    const curSpecial = this.special;
    const curUsed = this.drillUsed;
    if (this.holdKind === null) {
      this.holdKind = cur; this.holdSpecial = curSpecial; this.holdDrillUsed = curUsed;
      this.spawn();
    } else {
      const tmp = this.holdKind; const tmpSpecial = this.holdSpecial; const tmpUsed = this.holdDrillUsed;
      this.holdKind = cur; this.holdSpecial = curSpecial; this.holdDrillUsed = curUsed;
      // El especial viaja con la pieza que sale del hueco (con su estado de taladro).
      this.special = tmpSpecial;
      this.drillUsed = tmpUsed;
      const spawnY = VISIBLE_ROWS - 2;
      this.active = { kind: tmp, rotation: 0, x: Math.floor(COLS / 2) - 1, y: spawnY };
      this.fallAcc = 0; this.lockAcc = 0; this.lockResets = 0; this.lowestY = spawnY;
      this.lastActionWasRotation = false; this.lastKickIndex = 0;
      this.graceTimer = SPAWN_GRACE_SECONDS;
      this.pieceVersion++;
      if (this.collidesActive()) {
        this.phase = 'gameover';
        this.emit({ type: 'gameover', scoreGained: this.score, reason: 'blockout' });
      } else {
        this.emit({ type: 'spawn' });
      }
    }
    // A swap that ended the game must not consume the hold slot nor report a hold.
    if (this.phase !== 'playing') return;
    this.canHold = false;
    this.stats.holds += 1;
    this.emit({ type: 'hold' });
  }
  peekNext(count = 5): PieceKind[] { return this.queue.slice(0, count); }
  result(): { score: number; level: number; lines: number; mode: GameMode; seed?: number } {
    return { score: this.score, level: this.level, lines: this.lines, mode: this.mode, seed: this.seed };
  }
  /** Guía del powerup activo: zona de impacto si se soltara ahora (posición fantasma). */
  specialPreview(): SpecialPreview | null {
    if (this.phase !== 'playing' || !this.active || !this.special) return null;
    // El taladro solo actúa una vez: tras hundirse ya no hay guía.
    if (this.special === 'drill' && this.drillUsed) return null;
    const cells = this.ghostCells();
    if (cells.length === 0) return null;
    if (this.special === 'bomb') {
      const rows = this.bombRowsFor(cells);
      if (rows.length === 0) return null;
      return { kind: 'bomb', rows, cells: this.cellsInRows(rows) };
    }
    if (this.special === 'bolt') {
      return { kind: 'bolt', rows: [], cells: this.boltTargets(cells) };
    }
    if (this.special === 'chatarra') {
      return { kind: 'chatarra', rows: [], cells };
    }
    return { kind: 'drill', rows: [], cells: this.drillTargets(cells) };
  }

  /** Filas que revienta la bomba al aterrizar en `cells` (misma regla que el efecto). */
  private bombRowsFor(cells: Vec2[]): number[] {
    if (cells.length === 0) return [];
    let minY = Number.POSITIVE_INFINITY;
    for (const c of cells) minY = Math.min(minY, c.y);
    if (!Number.isFinite(minY)) return [];
    const rowA = Math.max(0, Math.min(TOTAL_ROWS - 1, minY));
    const rowB = rowA > 0 ? rowA - 1 : Math.min(TOTAL_ROWS - 1, rowA + 1);
    return rowA === rowB ? [rowA] : [rowA, rowB];
  }

  /** Celdas ocupadas de las filas dadas (para la guía y la explosión de la bomba). */
  private cellsInRows(rows: number[]): Vec2[] {
    const out: Vec2[] = [];
    for (const y of rows) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = 0; x < COLS; x++) if (row[x] !== 0 && row[x] !== undefined) out.push({ x, y });
    }
    return out;
  }

  /** Bloques que rompería el rayo bajo la base de `cells` (los más altos). */
  private boltTargets(cells: Vec2[]): Vec2[] {
    if (cells.length === 0) return [];
    const baseY = new Map<number, number>();
    for (const c of cells) {
      const cur = baseY.get(c.x);
      if (cur === undefined || c.y < cur) baseY.set(c.x, c.y);
    }
    const under: Vec2[] = [];
    for (const [x, base] of baseY) {
      for (let y = base - 1; y >= 0; y--) {
        const row = this.grid[y];
        if (row && row[x] !== 0) under.push({ x, y });
      }
    }
    under.sort((a, b) => b.y - a.y || a.x - b.x);
    return under.slice(0, BOLT_BREAKS);
  }

  /** Bloques que el taladro destruiría bajo la base de `cells` (hasta DRILL_DEPTH). */
  private drillTargets(cells: Vec2[]): Vec2[] {
    if (cells.length === 0) return [];
    let minY = Number.POSITIVE_INFINITY;
    for (const c of cells) minY = Math.min(minY, c.y);
    if (!Number.isFinite(minY) || minY <= 0) return [];
    const sink = Math.min(DRILL_DEPTH, minY);
    const baseY = new Map<number, number>();
    for (const c of cells) {
      const cur = baseY.get(c.x);
      if (cur === undefined || c.y < cur) baseY.set(c.x, c.y);
    }
    const out: Vec2[] = [];
    for (const [x, base] of baseY) {
      for (let y = base - 1; y >= base - sink; y--) {
        const row = this.grid[y];
        if (row && row[x] !== 0) out.push({ x, y });
      }
    }
    return out;
  }

  /** Chatarra: el objeto se convierte en bloques basura ('X') en sus propias celdas.
   *  No da puntos ni rompe nada: ocupa espacio hasta que se limpie una linea. */
  private applyJunk(cells: Vec2[]): void {
    const placed: Vec2[] = [];
    for (const c of cells) {
      const row = this.grid[c.y];
      if (row && row[c.x] === 0) { row[c.x] = 'X'; placed.push({ x: c.x, y: c.y }); }
    }
    if (placed.length === 0) return;
    this.refreshStackHeight();
    this.gridVersion++;
    this.emit({ type: 'junk', cells: placed });
  }

  /** Bomba: revienta las 2 filas del impacto (la de aterrizaje y la contigua hacia
   *  el monton); lo que quedaba encima cae. El objeto se consume en la explosion.
   *
   *  Las filas reventadas **cuentan como líneas limpiadas y puntúan** igual que
   *  un clear normal (combo, B2B, nivel e hitos incluidos): la bomba es un
   *  powerup, no un atajo para quitar basura gratis. Devuelve `true` si limpió. */
  private applyBomb(cells: Vec2[]): boolean {
    const rows = this.bombRowsFor(cells);
    if (rows.length === 0) { this.emit({ type: 'fizzle', special: 'bomb' }); return false; }
    const blast = this.cellsInRows(rows);
    if (blast.length === 0) { this.emit({ type: 'fizzle', special: 'bomb' }); return false; }
    for (const y of rows) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = 0; x < COLS; x++) row[x] = 0;
    }
    this.settleColumns();
    this.refreshStackHeight();
    this.gridVersion++;
    const scoreGained = this.rewardClear(rows, cells, 'none', 'bomb');
    this.emit({ type: 'bomb', rows, cells: blast, linesCleared: rows.length, scoreGained });
    return true;
  }
  /** Rayo: rompe los BOLT_BREAKS bloques mas altos bajo la base de la pieza. */
  private applyBolt(cells: Vec2[]): void {
    const broken = this.boltTargets(cells);
    // Sin objetivos el rayo se consume sin efecto: se avisa (B3).
    if (broken.length === 0) { this.emit({ type: 'fizzle', special: 'bolt' }); return; }
    for (const c of broken) {
      const row = this.grid[c.y];
      if (row) row[c.x] = 0;
    }
    this.settleColumns();
    this.refreshStackHeight();
    this.gridVersion++;
    this.emit({ type: 'bolt', rows: [...new Set(broken.map((c) => c.y))], cells: broken });
  }
  /** Taladro: se hunde DRILL_DEPTH filas destruyendo los bloques bajo su base;
   *  una sola vez por pieza. Devuelve si llego a hundirse. */
  drillSink(): boolean {
    if (this.phase !== 'playing' || !this.active || this.special !== 'drill' || this.drillUsed) return false;
    const cells = this.activeCells();
    if (cells.length === 0) return false;
    let minY = Number.POSITIVE_INFINITY;
    for (const c of cells) minY = Math.min(minY, c.y);
    if (!Number.isFinite(minY) || minY <= 0) return false; // en el suelo no hay nada bajo la base
    // Mismos objetivos que anuncia la guía (`specialPreview`): una sola fuente de verdad.
    const bored = this.drillTargets(cells);
    for (const c of bored) {
      const row = this.grid[c.y];
      if (row) row[c.x] = 0;
    }
    let sink = Math.min(DRILL_DEPTH, minY);
    while (sink > 0 && collidesAt(this.grid, this.active.kind, this.active.rotation, this.active.x, this.active.y - sink)) sink--;
    if (sink <= 0) return false;
    this.active.y -= sink;
    this.lastActionWasRotation = false;
    this.lastKickIndex = 0;
    this.drillUsed = true;
    this.refreshStackHeight();
    this.gridVersion++; this.pieceVersion++;
    this.emit({ type: 'drill', cells: bored });
    return true;
  }
  /** Compacta cada columna hacia abajo (tras bomba/rayo); devuelve si hubo movimiento. */
  settleColumns(): boolean {
    let moved = false;
    for (let x = 0; x < COLS; x++) {
      let write = 0;
      for (let y = 0; y < this.grid.length; y++) {
        const row = this.grid[y];
        if (!row) continue;
        const v = row[x];
        if (v !== 0 && v !== undefined) {
          if (y !== write) {
            const target = this.grid[write];
            if (target) { target[x] = v; row[x] = 0; moved = true; }
          }
          write++;
        }
      }
    }
    if (moved) { this.refreshStackHeight(); this.gridVersion++; }
    return moved;
  }
  private lockPiece(): void {
    if (!this.active) return;
    const cells = this.activeCells();
    const special = this.special;
    const pieceKind = this.active.kind;
    // T-spin: se clasifica ANTES de fusionar (depende del tablero y de la última acción).
    const tSpin: TSpinKind = special !== null ? 'none' : classifyTSpin({
      kind: pieceKind,
      rotation: this.active.rotation,
      x: this.active.x,
      y: this.active.y,
      grid: this.grid,
      lastActionWasRotation: this.lastActionWasRotation,
      lastKickIndex: this.lastKickIndex
    });
    this.stats.pieces += 1;
    if (special !== null) {
      // Los powerups NO son piezas de construccion: aplican su efecto sobre las
      // piezas/bloques y el objeto se consume, sin dejar rastro en la grilla.
      // (El taladro ya aplico su efecto al hundirse: drillSink).
      let scoredClear = false;
      if (special === 'bomb') scoredClear = this.applyBomb(cells);
      else if (special === 'bolt') this.applyBolt(cells);
      else if (special === 'chatarra') this.applyJunk(cells);
      // Taladro que no pudo hundirse (suelo o roca encima): se consume sin efecto.
      else if (special === 'drill' && !this.drillUsed) this.emit({ type: 'fizzle', special: 'drill' });
      // Un powerup que no limpia filas corta la racha (y el B2B) igual que una
      // pieza normal sin clear. La bomba que revienta filas ya las puntuó como
      // clear en `applyBomb` y conserva combo y B2B.
      if (!scoredClear) {
        this.combo = -1;
        this.b2bChain = 0;
      }
    } else {
      mergePiece(this.grid, cells, pieceKind);
      this.refreshStackHeight();
      this.gridVersion++;
      this.emit({ type: 'lock', cells });
      const cleared: number[] = clearFullRows(this.grid);
      if (cleared.length > 0) {
        this.rewardClear(cleared, cells, tSpin, 'piece');
      } else {
        this.combo = -1;
        this.b2bChain = 0;
        if (tSpin !== 'none') {
          // T-spin sin líneas: puntúa por sí solo (no es clear ni alimenta el B2B).
          const scored = scoreClear({
            lines: 0,
            clearType: null,
            tSpin,
            b2bActive: false,
            level: this.level,
            combo: 0,
            perfectClear: false
          });
          this.score += scored.total;
          if (tSpin === 'mini') this.stats.tspins.mini += 1;
          else this.stats.tspins.full += 1;
          this.emit({ type: 'tspin', kind: tSpin, scoreGained: scored.total });
        }
      }
      // Top-out por lock-out: la pieza se fijó entera en las filas ocultas.
      if (locksAboveVisible(cells)) {
        this.phase = 'gameover';
        this.emit({ type: 'gameover', scoreGained: this.score, reason: 'lockout' });
      }
    }
    this.special = null;
    this.canHold = true;
    if (this.phase === 'playing') this.spawn();
  }

  /**
   * Puntuación, estadísticas, subida de nivel y eventos de un clear.
   * Lo comparten la pieza fijada (`source: 'piece'`) y la bomba (`'bomb'`),
   * para que un clear con bomba valga exactamente lo mismo que uno normal.
   * Devuelve los puntos ganados.
   */
  private rewardClear(cleared: number[], cells: Vec2[], tSpin: TSpinKind, source: 'piece' | 'bomb'): number {
    const n = Math.min(4, cleared.length);
    const clearType = (n === 1 ? 'single' : n === 2 ? 'double' : n === 3 ? 'triple' : 'tetris') as ClearType;
    const perfectClear = stackHeight(this.grid) < 0;
    const difficult = isDifficultClear(clearType, tSpin);
    const b2bActive = difficult && this.b2bChain > 0;
    const combo = this.combo + 1;
    const scored = scoreClear({
      lines: n,
      clearType,
      tSpin,
      b2bActive,
      level: this.level,
      combo,
      perfectClear
    });
    this.b2bChain = difficult ? this.b2bChain + 1 : 0;
    this.combo = combo;
    this.score += scored.total;
    this.lines += cleared.length;
    this.stats.clears[clearType] += 1;
    if (tSpin === 'mini') this.stats.tspins.mini += 1;
    else if (tSpin === 'full') this.stats.tspins.full += 1;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, combo);
    this.stats.maxB2b = Math.max(this.stats.maxB2b, this.b2bChain);
    if (perfectClear) this.stats.perfectClears += 1;
    const levelsGained = Math.floor((this.lines - this.linesAtLevelStart) / LINES_PER_LEVEL);
    const appliedLevels = Math.max(0, Math.min(levelsGained, MAX_LEVEL - this.level));
    if (appliedLevels > 0) {
      this.level += appliedLevels;
      // Las líneas sobrantes del clear pasan al siguiente nivel; las que ya
      // habían avanzado el nivel actual no se reutilizan.
      this.linesAtLevelStart += appliedLevels * LINES_PER_LEVEL;
      this.levelTime = 0;
    }
    this.emit({
      type: 'clear',
      lines: cleared.length,
      clearType,
      rows: cleared,
      cells,
      scoreGained: scored.total,
      level: this.level,
      comboCount: combo > 0 ? combo : 0,
      tSpin,
      b2b: this.b2bChain,
      perfectClear,
      source
    });
    if (appliedLevels > 0) this.emit({ type: 'levelup', level: this.level });
    if (combo > 0) this.emit({ type: 'combo', comboCount: combo, comboBonus: scored.comboBonus, level: this.level });
    return scored.total;
  }

  /** Relámpago: corta las celdas objetivo, compacta columnas y notifica. */
  lightningStrike(cells: Vec2[]): void {
    for (const c of cells) {
      const row = this.grid[c.y];
      if (row) row[c.x] = 0;
    }
    this.settleColumns();
    this.refreshStackHeight();
    this.gridVersion++;
    this.emit({ type: 'lightning', cells });
  }

  /** Columnas que tienen al menos un bloque (incluido granizo). */
  occupiedColumns(): number[] {
    const out: number[] = [];
    for (let x = 0; x < COLS; x++) {
      let occ = false;
      for (let y = 0; y < TOTAL_ROWS; y++) {
        const v = this.grid[y]?.[x];
        if (v !== 0 && v !== undefined) { occ = true; break; }
      }
      if (occ) out.push(x);
    }
    return out;
  }

  /** Fila más alta ocupada en la columna (o -1 si vacía). */
  topCell(col: number): number {
    for (let y = TOTAL_ROWS - 1; y >= 0; y--) {
      const v = this.grid[y]?.[col];
      if (v !== 0 && v !== undefined) return y;
    }
    return -1;
  }

  /** Gránido: deja celdas basura ('G') en las columnas objetivo (sobre el montículo). */
  dropHail(columns: number[]): void {
    for (const x of columns) {
      let top = -1;
      for (let y = 0; y < TOTAL_ROWS; y++) if (this.grid[y]?.[x] !== 0 && this.grid[y]?.[x] !== undefined) top = y;
      const land = top + 1;
      if (land >= 0 && land < TOTAL_ROWS) {
        const row = this.grid[land];
        if (row) row[x] = 'G';
      }
      if (!this.hailColumns.includes(x)) this.hailColumns.push(x);
    }
    this.refreshStackHeight();
    this.gridVersion++;
    this.emit({ type: 'hail', columns });
  }

  /** Elimina todas las celdas de granizo ('G') del tablero. */
  meltHail(): void {
    for (let y = 0; y < TOTAL_ROWS; y++) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = 0; x < COLS; x++) if (row[x] === 'G') row[x] = 0;
    }
    this.hailColumns = [];
    this.refreshStackHeight();
    this.gridVersion++;
  }

  /** Taladro: perfora un cono desde el tope de la columna hasta el fondo,
   *  dejando roca roja ('R') en las celdas perforadas. Solo modo Caos. */
  drillStrike(column: number): void {
    let top = -1;
    for (let y = TOTAL_ROWS - 1; y >= 0; y--) {
      const v = this.grid[y]?.[column];
      if (v !== 0 && v !== undefined) { top = y; break; }
    }
    if (top < 0) return;

    const cells: Vec2[] = [];
    const coneWidth = DRILL_CONE_WIDTH;

    for (let y = top; y >= 0; y--) {
      // Cono: se abre ligeramente al descender (1 celda en la punta, más en la base).
      const progress = top === 0 ? 1 : (top - y) / top;
      const w = Math.floor(coneWidth * (1 + progress));
      const row = this.grid[y];
      if (!row) continue;
      const xMin = Math.max(0, column - w);
      const xMax = Math.min(COLS - 1, column + w);
      for (let x = xMin; x <= xMax; x++) {
        if (row[x] !== 0 && row[x] !== undefined) {
          row[x] = 'R';
          cells.push({ x, y });
        }
      }
    }

    if (!this.drillColumns.includes(column)) this.drillColumns.push(column);
    this.refreshStackHeight();
    this.gridVersion++;
    this.emit({ type: 'drill-strike', column, cells });
  }

}
