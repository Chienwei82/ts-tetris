import { describe, expect, it } from 'vitest';
import { TetrisEngine, locksAboveVisible } from '../src/game/engine.js';
import { VISIBLE_ROWS } from '../src/game/types.js';
import type { GameEvent } from '../src/game/types.js';

function seqRng(): () => number { let i = 0; return () => { i = (i + 1) % 100; return i / 100; }; }

describe('top-out formal (B1)', () => {
  it('locksAboveVisible: todas las celdas en filas ocultas', () => {
    expect(locksAboveVisible([{ x: 4, y: VISIBLE_ROWS }, { x: 5, y: VISIBLE_ROWS + 1 }])).toBe(true);
    expect(locksAboveVisible([{ x: 4, y: VISIBLE_ROWS - 1 }, { x: 5, y: VISIBLE_ROWS }])).toBe(false);
    expect(locksAboveVisible([])).toBe(false);
  });

  it('block-out: si la pieza nueva no cabe al aparecer, fin de partida con motivo', () => {
    const events: GameEvent[] = [];
    const e = new TetrisEngine({ rng: seqRng(), onEvent: (ev) => events.push(ev) });
    e.start();
    // Torre en las columnas de aparición (3..6) hasta la fila visible más alta.
    for (let y = 0; y < VISIBLE_ROWS; y++) for (const x of [3, 4, 5, 6]) e.grid[y]![x] = 'I';
    e.hardDrop(); // la pieza actual se fija arriba y la siguiente ya no cabe
    expect(e.phase).toBe('gameover');
    const gameover = events.filter((ev) => ev.type === 'gameover').at(-1);
    expect(gameover).toEqual({ type: 'gameover', scoreGained: e.score, reason: 'blockout' });
  });

  it('lock-out: una pieza fijada entera en las filas ocultas termina la partida', () => {
    const events: GameEvent[] = [];
    const e = new TetrisEngine({ rng: seqRng(), onEvent: (ev) => events.push(ev) });
    e.start();
    // Soporte justo en la fila visible más alta: la O queda con las 4 celdas en
    // las dos filas ocultas (y=20, 21) cuando aterriza.
    e.grid[VISIBLE_ROWS - 1]![4] = 'I';
    e.grid[VISIBLE_ROWS - 1]![5] = 'I';
    e.special = null;
    e.active = { kind: 'O', rotation: 0, x: 4, y: VISIBLE_ROWS };
    e.hardDrop();
    expect(e.phase).toBe('gameover');
    const gameover = events.filter((ev) => ev.type === 'gameover').at(-1);
    expect(gameover).toEqual({ type: 'gameover', scoreGained: e.score, reason: 'lockout' });
  });
});
