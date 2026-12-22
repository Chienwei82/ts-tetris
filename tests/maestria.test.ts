import { describe, expect, it } from 'vitest';
import { TetrisEngine } from '../src/game/engine.js';
import type { GameEvent, GameEventClear, GameEventTSpin } from '../src/game/types.js';

function seqRng(): () => number { let i = 0; return () => { i = (i + 1) % 100; return i / 100; }; }

function clearEvents(events: GameEvent[]): GameEventClear[] {
  return events.filter((e): e is GameEventClear => e.type === 'clear');
}

/** Tablero del T-spin double clásico: filas 1 y 2 casi llenas y hueco para la T en (4,2). */
function setupTsdBoard(e: TetrisEngine): void {
  for (let x = 0; x < 10; x++) e.grid[0]![x] = x === 3 ? 0 : 'I';          // soporte bajo la T
  for (let x = 0; x < 10; x++) e.grid[1]![x] = x === 4 ? 0 : 'I';
  for (let x = 0; x < 10; x++) e.grid[2]![x] = x <= 2 || x >= 6 ? 'I' : 0;
  e.grid[3]![3] = 'I'; // visera: tercera esquina ocupada
}

/** Cuatro filas llenas salvo la columna 9: un I vertical completa un Tetris perfecto. */
function setupTetrisBoard(e: TetrisEngine): void {
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 9; x++) e.grid[y]![x] = 'I';
  }
}

describe('maestría: T-spin, Back-to-Back y Perfect Clear en el motor', () => {
  it('detecta un T-spin double girando la T dentro del hueco y lo puntúa', () => {
    const events: GameEvent[] = [];
    const e = new TetrisEngine({ rng: seqRng(), onEvent: (ev) => events.push(ev) });
    e.start();
    setupTsdBoard(e);
    e.active = { kind: 'T', rotation: 1, x: 4, y: 2 };
    expect(e.rotate(1)).toBe(true); // 1→2: queda incrustada sobre las dos esquinas
    e.hardDrop(); // la caída instantánea no invalida la última rotación
    const clear = clearEvents(events)[0];
    expect(clear).toBeDefined();
    expect(clear?.tSpin).toBe('full');
    expect(clear?.clearType).toBe('double');
    expect(clear?.b2b).toBe(1);
    expect(clear?.perfectClear).toBe(false);
    expect(clear?.scoreGained).toBe(1200);
    expect(e.score).toBe(1200);
    expect(e.stats.tspins.full).toBe(1);
    expect(e.stats.clears.double).toBe(1);
  });

  it('sin una rotación como última acción es un doble normal', () => {
    const events: GameEvent[] = [];
    const e = new TetrisEngine({ rng: seqRng(), onEvent: (ev) => events.push(ev) });
    e.start();
    setupTsdBoard(e);
    e.active = { kind: 'T', rotation: 2, x: 4, y: 2 };
    e.hardDrop();
    const clear = clearEvents(events)[0];
    expect(clear?.tSpin).toBe('none');
    expect(clear?.scoreGained).toBe(350);
    expect(e.stats.tspins.full).toBe(0);
  });

  it('un movimiento lateral después de rotar tampoco cuenta como T-spin', () => {
    const events: GameEvent[] = [];
    const e = new TetrisEngine({ rng: seqRng(), onEvent: (ev) => events.push(ev) });
    e.start();
    e.active = { kind: 'T', rotation: 1, x: 4, y: 10 };
    expect(e.rotate(1)).toBe(true); // última acción: rotación
    expect(e.move(1)).toBe(true); // un movimiento lateral invalida el T-spin
    setupTsdBoard(e);
    e.active = { kind: 'T', rotation: 2, x: 4, y: 2 };
    e.hardDrop();
    const clear = clearEvents(events)[0];
    expect(clear?.clearType).toBe('double');
    expect(clear?.tSpin).toBe('none');
    expect(clear?.scoreGained).toBe(350);
  });

  it('un T-spin sin líneas emite su evento y puntúa aparte', () => {
    const events: GameEvent[] = [];
    const e = new TetrisEngine({ rng: seqRng(), onEvent: (ev) => events.push(ev) });
    e.start();
    // Poción: la T (rot 2 en (4,3)) queda con 3 esquinas ocupadas, sin completar filas.
    e.grid[2]![3] = 'I'; // esquina frontal izquierda
    e.grid[2]![5] = 'I'; // esquina frontal derecha
    e.grid[4]![3] = 'I'; // esquina trasera
    e.grid[1]![4] = 'I'; // soporte bajo la T
    e.active = { kind: 'T', rotation: 1, x: 4, y: 3 };
    expect(e.rotate(1)).toBe(true); // última acción: rotación (kick 0)
    e.hardDrop();
    const tspin = events.find((ev): ev is GameEventTSpin => ev.type === 'tspin');
    expect(tspin).toBeDefined();
    expect(tspin?.kind).toBe('full');
    expect(tspin?.scoreGained).toBe(400);
    expect(e.score).toBe(400);
    expect(e.lines).toBe(0);
    expect(e.stats.tspins.full).toBe(1);
    expect(clearEvents(events)).toHaveLength(0);
  });

  it('encadena Back-to-Back de dos Tetris y lo rompe con un clear sencillo', () => {
    const events: GameEvent[] = [];
    const e = new TetrisEngine({ rng: seqRng(), onEvent: (ev) => events.push(ev) });
    e.start();

    setupTetrisBoard(e);
    e.active = { kind: 'I', rotation: 1, x: 9, y: 2 };
    e.hardDrop();
    const first = clearEvents(events)[0];
    expect(first?.clearType).toBe('tetris');
    expect(first?.perfectClear).toBe(true);
    expect(first?.b2b).toBe(1);
    expect(first?.scoreGained).toBe(1200 + 2000); // Tetris + Perfect Clear

    setupTetrisBoard(e);
    e.active = { kind: 'I', rotation: 1, x: 9, y: 2 };
    e.hardDrop();
    const second = clearEvents(events)[1];
    expect(second?.b2b).toBe(2);
    expect(second?.perfectClear).toBe(true);
    // Base 1200 + B2B 600 + combo x1 (50) + Perfect Clear 2000.
    expect(second?.scoreGained).toBe(3850);
    expect(e.stats.maxB2b).toBe(2);
    expect(e.stats.perfectClears).toBe(2);

    // Un single (clear no difícil) rompe la racha B2B.
    for (let x = 0; x < 8; x++) e.grid[0]![x] = 'I';
    e.active = { kind: 'O', rotation: 0, x: 8, y: 0 };
    e.hardDrop();
    const third = clearEvents(events)[2];
    expect(third?.clearType).toBe('single');
    expect(third?.b2b).toBe(0);
    expect(third?.tSpin).toBe('none');
  });

  it('acumula estadísticas de la partida para el resumen final', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    expect(e.stats.pieces).toBe(0);
    e.hold();
    e.hardDrop();
    expect(e.stats.pieces).toBe(1);
    expect(e.stats.holds).toBe(1);
    expect(e.stats.hardDrops).toBe(1);
    e.start();
    expect(e.stats.pieces).toBe(0);
    expect(e.stats.holds).toBe(0);
  });
});
