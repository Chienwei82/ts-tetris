import { describe, expect, it } from 'vitest';
import { collides, createGrid } from '../src/game/board.js';
import { TetrisEngine, gravityInterval } from '../src/game/engine.js';
import { cellsForPiece, getKicks } from '../src/game/pieces.js';
import { LINES_PER_LEVEL, MAX_LEVEL, SECONDS_PER_LEVEL, VISIBLE_ROWS } from '../src/game/types.js';
import type { GameEvent, GameEventType, RotationState } from '../src/game/types.js';
function seqRng(): () => number { let i = 0; return () => { i = (i + 1) % 100; return i / 100; }; }
describe('pieces', () => {
  it('I piece has 4 cells in a row at spawn', () => {
    expect(cellsForPiece('I', 0, 0, 0)).toHaveLength(4);
  });
  it('O piece does not change shape when rotated', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'O', rotation: 0, x: 5, y: 10 };
    const before = e.activeCells();
    expect(e.rotate(1)).toBe(true);
    expect(e.activeCells()).toEqual(before);
    expect(e.activeCells()).toEqual(cellsForPiece('O', 0, 5, 10));
  });
  it('provides SRS wall-kicks for every rotation transition', () => {
    const pairs: Array<[RotationState, RotationState]> = [
      [0, 1], [1, 0], [1, 2], [2, 1], [2, 3], [3, 2], [3, 0], [0, 3]
    ];
    for (const kind of ['I', 'J', 'L', 'S', 'T', 'Z'] as const) {
      for (const [from, to] of pairs) {
        const kicks = getKicks(kind, from, to);
        expect(kicks).toHaveLength(5);
        expect(kicks[0]).toEqual({ x: 0, y: 0 });
      }
    }
    expect(getKicks('O', 0, 1)).toEqual([{ x: 0, y: 0 }]);
    expect(getKicks('J', 0, 2)).toHaveLength(6); // giro 180° con kicks estándar
    expect(getKicks('J', 0, 0)).toEqual([{ x: 0, y: 0 }]); // identidad: fallback
  });
});
describe('gravityInterval', () => {
  it('es monotona decreciente entre el nivel 1 y el 20', () => {
    let prev = gravityInterval(1);
    expect(prev).toBeCloseTo(1, 5);
    for (let level = 2; level <= 20; level++) {
      const next = gravityInterval(level);
      expect(next).toBeLessThan(prev);
      prev = next;
    }
  });

  it('ancla el nivel 20 en ~0,064 s y respeta el tope por abajo', () => {
    expect(gravityInterval(20)).toBeCloseTo(0.064, 2);
    expect(gravityInterval(999)).toBeGreaterThanOrEqual(0.03);
    expect(gravityInterval(1)).toBeLessThanOrEqual(1);
  });
});

describe('collisions', () => {
  it('detects wall collision', () => {
    const g = createGrid();
    expect(collides(g, [{ x: -1, y: 0 }])).toBe(true);
    expect(collides(g, [{ x: 10, y: 0 }])).toBe(true);
    expect(collides(g, [{ x: 0, y: -1 }])).toBe(true);
    expect(collides(g, [{ x: 0, y: 0 }])).toBe(false);
  });
});
describe('engine', () => {
  it('starts with an active piece and a queue', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    expect(e.phase).toBe('playing');
    expect(e.active).not.toBeNull();
    expect(e.peekNext(3)).toHaveLength(3);
  });
  it('clears a full line and scores exactly', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    for (let c = 0; c < 10; c++) e.grid[0]![c] = 'I';
    e.active = { kind: 'O', rotation: 0, x: 4, y: 4 };
    e.hardDrop();
    // O lands at y=1: 3 rows of hard-drop (6 pts) + single line at level 1 (100 pts).
    expect(e.lines).toBe(1);
    expect(e.score).toBe(106);
    expect(e.combo).toBe(0);
  });
  it('does not consume the hold slot when the swap ends the game', () => {
    const events: GameEventType[] = [];
    const e = new TetrisEngine({ rng: seqRng(), onEvent: (ev) => events.push(ev.type) });
    e.start();
    // Fill the spawn rows so the swapped-in piece cannot enter.
    for (const r of [19, 20]) for (let c = 0; c < 10; c++) e.grid[r]![c] = 'I';
    e.hold();
    expect(e.phase).toBe('gameover');
    expect(e.canHold).toBe(true);
    expect(events).toContain('gameover');
    expect(events).not.toContain('hold');
  });
  it('hold swaps once per lock', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    const first = e.active!.kind;
    e.hold();
    expect(e.holdKind).toBe(first);
    expect(e.canHold).toBe(false);
    e.hold();
    expect(e.holdKind).toBe(first);
  });
  it('la pieza aparece con todas sus celdas visibles', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    for (const c of e.activeCells()) {
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeLessThan(VISIBLE_ROWS);
    }
  });
  it('la caída suave contra el suelo respeta el lock delay', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    // O justo encima del fondo: una celda de caída suave y luego contacto.
    e.active = { kind: 'O', rotation: 0, x: 4, y: 1 };
    expect(e.moveDown()).toBe(true);
    expect(e.moveDown()).toBe(false); // no puede bajar…
    expect(e.phase).toBe('playing');  // …pero NO se fija al instante
    expect(e.grid[0]![4]).toBe(0);
    e.update(0.4);
    expect(e.grid[0]![4]).toBe(0);    // sigue dentro del medio segundo de gracia
    e.update(0.15);
    expect(e.grid[0]![4]).toBe('O'); // el lock delay se cumple y fija
  });
  it('la caída instantánea sí fija de inmediato', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'O', rotation: 0, x: 4, y: 8 };
    e.hardDrop();
    expect(e.grid[0]![4]).toBe('O');
  });
  it('levels up every 10 lines', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.lines = 9;
    for (let c = 0; c < 10; c++) e.grid[0]![c] = 'I';
    e.active = { kind: 'O', rotation: 0, x: 4, y: 4 };
    e.hardDrop();
    expect(e.level).toBe(2);
  });
  it('starts at a chosen level and clamps the value', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start(7);
    expect(e.level).toBe(7);
    expect(e.lines).toBe(0);
    expect(e.levelTime).toBe(0);
    e.start(0);
    expect(e.level).toBe(1);
    e.start(999);
    expect(e.level).toBe(MAX_LEVEL);
  });
  it('levels up over time even without clearing lines', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.update(SECONDS_PER_LEVEL);
    expect(e.level).toBe(2);
    expect(e.levelTime).toBeLessThan(SECONDS_PER_LEVEL);
  });
  it('never levels past the cap', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start(MAX_LEVEL);
    e.update(SECONDS_PER_LEVEL * 3);
    expect(e.level).toBe(MAX_LEVEL);
    expect(e.levelProgress().atMax).toBe(true);
  });
  it('la subida por tiempo reinicia el contador de líneas del nivel', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.lines = 9;
    e.update(SECONDS_PER_LEVEL);
    expect(e.level).toBe(2);
    expect(e.linesAtLevelStart).toBe(9);
    expect(e.levelProgress().linesIntoLevel).toBe(0);
    for (let c = 0; c < 8; c++) e.grid[0]![c] = 'I';
    e.active = { kind: 'O', rotation: 0, x: 8, y: 4 };
    e.hardDrop();
    // Las 9 líneas anteriores al cambio de nivel no cuentan en la nueva regla.
    expect(e.level).toBe(2);
    expect(e.levelProgress().linesIntoLevel).toBe(1);
    // Otras 9 líneas completan las 10 del nivel actual (19 totales).
    e.lines = 18;
    for (let c = 0; c < 8; c++) e.grid[0]![c] = 'I';
    e.active = { kind: 'O', rotation: 0, x: 8, y: 4 };
    e.hardDrop();
    expect(e.level).toBe(3);
    expect(e.lines).toBe(19);
  });
  it('las líneas de un clear reinician el reloj del nivel', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.lines = 9;
    e.update(SECONDS_PER_LEVEL * 0.5);
    for (let c = 0; c < 8; c++) e.grid[0]![c] = 'I';
    e.active = { kind: 'O', rotation: 0, x: 8, y: 4 };
    e.hardDrop();
    expect(e.level).toBe(2);
    expect(e.levelTime).toBe(0);
    expect(e.levelProgress().linesIntoLevel).toBe(0);
  });
  it('reports gauge progress with the leading rule', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.lines = 4;
    const byLines = e.levelProgress();
    expect(byLines.source).toBe('lines');
    expect(byLines.ratio).toBeCloseTo(4 / LINES_PER_LEVEL);
    e.lines = 0;
    e.update(SECONDS_PER_LEVEL * 0.5);
    const byTime = e.levelProgress();
    expect(byTime.source).toBe('time');
    expect(byTime.ratio).toBeCloseTo(0.5);
  });
  it('mide las líneas de forma relativa al nivel, también al empezar en uno alto', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start(5);
    e.lines = 3;
    const p = e.levelProgress();
    expect(p.ratio).toBeCloseTo(0.3);
    expect(p.linesIntoLevel).toBe(3);
    expect(p.source).toBe('lines');
  });
  it('aplica solo kicks de la tabla SRS (el primero válido)', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'T', rotation: 0, x: 5, y: 10 };
    // Bloquea la rotación sin kick; (-1, 0) sí deja la T en un hueco válido.
    e.grid[9]![5] = 'I';
    expect(e.rotate(1)).toBe(true);
    expect(e.active.rotation).toBe(1);
    expect(e.active.x).toBe(4);
  });
  it('si ningún kick SRS cabe, la rotación falla sin desplazamientos arbitrarios', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'T', rotation: 0, x: 5, y: 10 };
    const occupied = new Set(e.activeCells().map((c) => `${c.x},${c.y}`));
    for (let y = 0; y < e.grid.length; y++) {
      for (let x = 0; x < 10; x++) {
        if (!occupied.has(`${x},${y}`)) e.grid[y]![x] = 'I';
      }
    }
    const before = { ...e.active };
    expect(e.rotate(1)).toBe(false);
    expect(e.active).toEqual(before);
  });
});

describe('dirty-flag versions (gridVersion / pieceVersion)', () => {
  it('gridVersion only bumps when the grid changes (lock), not on gravity ticks', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    const g0 = e.gridVersion;
    e.update(0.001); // too little time for one gravity step
    expect(e.gridVersion).toBe(g0);
    e.active = { kind: 'O', rotation: 0, x: 4, y: 10 };
    e.hardDrop();
    expect(e.gridVersion).toBeGreaterThan(g0);
  });
  it('harddrop comunica la distancia recorrida para escalar el impacto', () => {
    const events: GameEvent[] = [];
    const e = new TetrisEngine({ rng: seqRng(), onEvent: (ev) => events.push(ev) });
    e.start();
    e.active = { kind: 'O', rotation: 0, x: 4, y: 10 };
    e.hardDrop();
    const drop = events.find((ev) => ev.type === 'harddrop');
    expect(drop?.distance).toBe(10);
  });
  it('pieceVersion bumps on successful move/rotate and on spawn', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    const p0 = e.pieceVersion;
    e.active = { kind: 'O', rotation: 0, x: 4, y: 10 };
    expect(e.move(1)).toBe(true);
    expect(e.pieceVersion).toBeGreaterThan(p0);
    const p1 = e.pieceVersion;
    expect(e.rotate(1)).toBe(true); // O keeps shape but counts as a rotation event
    expect(e.pieceVersion).toBeGreaterThan(p1);
  });
  it('failed moves/rotations do not bump pieceVersion', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'O', rotation: 0, x: 0, y: 10 };
    const p0 = e.pieceVersion;
    expect(e.move(-1)).toBe(false); // already against the left wall
    expect(e.pieceVersion).toBe(p0);
  });
  it('hold swaps the piece without touching the grid', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'O', rotation: 0, x: 4, y: 10 };
    const g0 = e.gridVersion;
    const p0 = e.pieceVersion;
    e.hold();
    expect(e.gridVersion).toBe(g0);
    expect(e.pieceVersion).toBeGreaterThan(p0);
  });

  it('start() limpia las columnas de granizo y roca de la partida anterior', () => {
    const e = new TetrisEngine({ mode: 'chaos', seed: 42 });
    e.start();
    for (let y = 0; y < 6; y++) e.grid[y]![3] = 'I';
    e.drillStrike(3);
    e.dropHail([2, 4]);
    expect(e.drillColumns).toContain(3);
    expect(e.hailColumns).toEqual([2, 4]);
    e.start();
    expect(e.drillColumns).toEqual([]);
    expect(e.hailColumns).toEqual([]);
  });

  it('drill: perfora cono hasta el fondo dejando roca roja R (solo caos)', () => {
    const e = new TetrisEngine({ mode: 'chaos', seed: 42 });
    e.start();
    // Llenar la columna 3 con bloques desde el suelo hasta arriba
    for (let y = 0; y < 10; y++) e.grid[y]![3] = 'I';
    // Columna 8 con bloques (fuera del cono de la columna 3, incluso en la base más ancha)
    for (let y = 0; y < 5; y++) e.grid[y]![8] = 'L';
    e.drillStrike(3);
    // La columna 3 debe tener 'R' en las celdas perforadas (cono desde tope hasta fondo)
    const col3 = e.grid.map((row) => row[3]);
    expect(col3.filter((v) => v === 'R').length).toBeGreaterThan(0);
    // No debe haber 'I' restante en la columna 3 (todos convertidos a R)
    expect(col3.filter((v) => v === 'I')).toHaveLength(0);
    // La columna 8 debe estar intacta (fuera del cono de la columna 3)
    const col8 = e.grid.map((row) => row[8]);
    expect(col8.filter((v) => v === 'L')).toHaveLength(5);
    // drillColumns debe incluir la columna 3
    expect(e.drillColumns).toContain(3);
  });

  it('rotate180 gira la pieza 180° (0→2 y 1→3) y aplica kicks contra el suelo', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'T', rotation: 0, x: 4, y: 10 };
    expect(e.rotate180()).toBe(true);
    expect(e.active.rotation).toBe(2);
    expect(e.rotate180()).toBe(true);
    expect(e.active.rotation).toBe(0);
    // Contra el suelo en estado 0, 180° (0→2) patea hacia arriba (+1) para encajar.
    e.active = { kind: 'T', rotation: 0, x: 4, y: 0 };
    expect(e.rotate180()).toBe(true);
    expect(e.active.rotation).toBe(2);
    expect(e.active.y).toBeGreaterThanOrEqual(1);
  });

  it('lockProgress vale 0 en el aire y avanza de 0 a 1 mientras apoya en el suelo', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'O', rotation: 0, x: 4, y: 10 };
    expect(e.lockProgress).toBe(0);
    // Bajar hasta el suelo sin fijar aún
    e.active = { kind: 'O', rotation: 0, x: 4, y: 0 };
    e.update(0.25); // mitad de LOCK_DELAY (0.5 s)
    expect(e.lockProgress).toBeGreaterThan(0.4);
    expect(e.lockProgress).toBeLessThan(0.6);
  });

  it('Extended Placement: bajar a una nueva fila más baja reinicia el límite de 15 reinicios de lock', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    // Escalón en x=0..4 a altura y=2, hueco en x=5..9 hasta el suelo.
    for (let x = 0; x < 5; x++) e.grid[1]![x] = 'I';
    e.active = { kind: 'O', rotation: 0, x: 1, y: 2 };
    // Agotar 15 movimientos laterales apoyado en el escalón (y=2)
    for (let i = 0; i < 15; i++) {
      e.update(0.1);
      e.move(i % 2 === 0 ? 1 : -1);
    }
    // Mover al borde derecho y caer al hueco (y baja a 0 → nueva lowestY reinicia contador)
    e.active = { kind: 'O', rotation: 0, x: 6, y: 2 };
    expect(e.moveDown()).toBe(true);
    expect(e.moveDown()).toBe(true);
    expect(e.active.y).toBe(0);
    // Ahora vuelve a tener margen de lock delay al moverse en y=0
    e.update(0.4);
    expect(e.move(1)).toBe(true);
    expect(e.lockProgress).toBe(0);
  });
});
