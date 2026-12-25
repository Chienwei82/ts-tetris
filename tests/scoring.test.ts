import { describe, expect, it } from 'vitest';
import { isDifficultClear, scoreClear } from '../src/game/scoring.js';

describe('puntuación de clears (pura)', () => {
  it('conserva exactamente la fórmula clásica sin T-spin, B2B ni Perfect Clear', () => {
    const single = scoreClear({ lines: 1, clearType: 'single', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: false });
    expect(single.total).toBe(100);
    const double = scoreClear({ lines: 2, clearType: 'double', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: false });
    expect(double.total).toBe(350);
    const triple = scoreClear({ lines: 3, clearType: 'triple', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: false });
    expect(triple.total).toBe(650);
    const tetris = scoreClear({ lines: 4, clearType: 'tetris', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: false });
    expect(tetris.total).toBe(1200);
    // Nivel y combo se multiplican como siempre.
    const combo = scoreClear({ lines: 2, clearType: 'double', tSpin: 'none', b2bActive: false, level: 3, combo: 3, perfectClear: false });
    expect(combo.total).toBe(350 * 3 + (50 * 3 * 3 + 25 * 3));
  });

  it('puntúa T-spins completos y mini', () => {
    const tsd = scoreClear({ lines: 2, clearType: 'double', tSpin: 'full', b2bActive: false, level: 1, combo: 0, perfectClear: false });
    expect(tsd.total).toBe(1200);
    const tss = scoreClear({ lines: 1, clearType: 'single', tSpin: 'full', b2bActive: false, level: 1, combo: 0, perfectClear: false });
    expect(tss.total).toBe(800);
    const mini = scoreClear({ lines: 1, clearType: 'single', tSpin: 'mini', b2bActive: false, level: 1, combo: 0, perfectClear: false });
    expect(mini.total).toBe(200);
    const miniDouble = scoreClear({ lines: 2, clearType: 'double', tSpin: 'mini', b2bActive: false, level: 1, combo: 0, perfectClear: false });
    expect(miniDouble.total).toBe(400);
  });

  it('un T-spin sin líneas puntúa por sí solo', () => {
    const full = scoreClear({ lines: 0, clearType: null, tSpin: 'full', b2bActive: false, level: 1, combo: 0, perfectClear: false });
    expect(full.total).toBe(400);
    const mini = scoreClear({ lines: 0, clearType: null, tSpin: 'mini', b2bActive: false, level: 2, combo: 0, perfectClear: false });
    expect(mini.total).toBe(200);
  });

  it('Back-to-Back suma un 50 % extra sobre los clears difíciles encadenados', () => {
    const b2bTetris = scoreClear({ lines: 4, clearType: 'tetris', tSpin: 'none', b2bActive: true, level: 1, combo: 0, perfectClear: false });
    expect(b2bTetris.b2bBonus).toBe(600);
    expect(b2bTetris.total).toBe(1800);
    const b2bTsd = scoreClear({ lines: 2, clearType: 'double', tSpin: 'full', b2bActive: true, level: 1, combo: 0, perfectClear: false });
    expect(b2bTsd.total).toBe(1800);
    // Un clear normal no recibe el extra aunque el flag llegase activo.
    const single = scoreClear({ lines: 1, clearType: 'single', tSpin: 'none', b2bActive: true, level: 1, combo: 0, perfectClear: false });
    expect(single.b2bBonus).toBe(0);
    expect(single.total).toBe(100);
  });

  it('Perfect Clear añade su tabla por líneas × nivel', () => {
    const pc = scoreClear({ lines: 4, clearType: 'tetris', tSpin: 'none', b2bActive: false, level: 2, combo: 0, perfectClear: true });
    expect(pc.perfectBonus).toBe(4000);
    expect(pc.total).toBe(1200 * 2 + 4000);
    const pcSingle = scoreClear({ lines: 1, clearType: 'single', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: true });
    expect(pcSingle.perfectBonus).toBe(800);
  });

  it('clasifica los clears difíciles (Tetris y cualquier T-spin)', () => {
    expect(isDifficultClear('tetris', 'none')).toBe(true);
    expect(isDifficultClear('single', 'full')).toBe(true);
    expect(isDifficultClear('single', 'mini')).toBe(true);
    expect(isDifficultClear('triple', 'none')).toBe(false);
    expect(isDifficultClear(null, 'none')).toBe(false);
  });
});

describe('tabla de referencia de puntuación (reglas v2)', () => {
  // Blinda la fórmula: si se retoca `scoreClear`, estos números deben moverse a propósito.
  const cases: Array<[string, Parameters<typeof scoreClear>[0], number]> = [
    ['single x1', { lines: 1, clearType: 'single', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: false }, 100],
    ['double x1', { lines: 2, clearType: 'double', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: false }, 350],
    ['triple x1', { lines: 3, clearType: 'triple', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: false }, 650],
    ['tetris x1', { lines: 4, clearType: 'tetris', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: false }, 1200],
    ['tetris x5', { lines: 4, clearType: 'tetris', tSpin: 'none', b2bActive: false, level: 5, combo: 0, perfectClear: false }, 6000],
    ['tetris B2B x1', { lines: 4, clearType: 'tetris', tSpin: 'none', b2bActive: true, level: 1, combo: 0, perfectClear: false }, 1800],
    ['T-spin single x1', { lines: 1, clearType: 'single', tSpin: 'full', b2bActive: false, level: 1, combo: 0, perfectClear: false }, 800],
    ['T-spin double B2B x2', { lines: 2, clearType: 'double', tSpin: 'full', b2bActive: true, level: 2, combo: 0, perfectClear: false }, 3600],
    ['mini single x1', { lines: 1, clearType: 'single', tSpin: 'mini', b2bActive: false, level: 1, combo: 0, perfectClear: false }, 200],
    ['mini sin líneas', { lines: 0, clearType: null, tSpin: 'mini', b2bActive: false, level: 1, combo: 0, perfectClear: false }, 100],
    ['T-spin full sin líneas', { lines: 0, clearType: null, tSpin: 'full', b2bActive: false, level: 1, combo: 0, perfectClear: false }, 400],
    ['perfect clear single x1', { lines: 1, clearType: 'single', tSpin: 'none', b2bActive: false, level: 1, combo: 0, perfectClear: true }, 900],
    ['perfect clear tetris x2', { lines: 4, clearType: 'tetris', tSpin: 'none', b2bActive: false, level: 2, combo: 0, perfectClear: true }, 6400],
  ];
  it.each(cases)('%s', (_name, input, expected) => {
    expect(scoreClear(input).total).toBe(expected);
  });
});
