import { describe, expect, it } from 'vitest';
import { formatRunDuration, runSummary, runSummaryHtml } from '../src/ui/runSummary.js';
import { emptyRunStats } from '../src/game/types.js';
import type { RunStats } from '../src/game/types.js';

function stats(overrides: Partial<RunStats> = {}): RunStats {
  return { ...emptyRunStats(), ...overrides };
}

describe('resumen final de partida (puro)', () => {
  it('formatea la duración como m:ss', () => {
    expect(formatRunDuration(125_000)).toBe('2:05');
    expect(formatRunDuration(5_000)).toBe('0:05');
    expect(formatRunDuration(-10)).toBe('0:00');
  });

  it('calcula PPS, líneas/min y el desglose de logros', () => {
    const summary = runSummary({
      score: 18_000,
      level: 6,
      lines: 40,
      durationMs: 120_000,
      stats: stats({
        pieces: 120,
        clears: { single: 12, double: 3, triple: 1, tetris: 2 },
        tspins: { mini: 1, full: 2 },
        maxCombo: 4,
        maxB2b: 3,
        perfectClears: 1
      })
    });
    const valueOf = (label: string): string | undefined => summary.rows.find((row) => row.label === label)?.value;
    expect(valueOf('Duración')).toBe('2:00');
    expect(valueOf('Piezas/s')).toBe('1.00');
    expect(valueOf('Líneas/min')).toBe('20');
    expect(valueOf('Combo máx.')).toBe('x4');
    expect(valueOf('Limpiezas')).toBe('Simples 12 · Dobles 3 · Triples 1 · TETRIS 2');
    expect(valueOf('T-spins')).toBe('Mini 1 · Full 2');
    expect(valueOf('Back-to-Back')).toBe('x3');
    expect(valueOf('Perfect Clear')).toBe('x1');
  });

  it('sin datos de ritmo ni logros no divide entre cero', () => {
    const summary = runSummary({ score: 0, level: 1, lines: 0, durationMs: 0, stats: stats() });
    const valueOf = (label: string): string | undefined => summary.rows.find((row) => row.label === label)?.value;
    expect(valueOf('Piezas/s')).toBe('0.00');
    expect(valueOf('Líneas/min')).toBe('0');
    expect(valueOf('Combo máx.')).toBe('—');
    expect(valueOf('Limpiezas')).toBe('—');
  });

  it('compara con el récord local: primera marca, nuevo récord o por detrás', () => {
    const first = runSummary({ score: 500, level: 1, lines: 1, durationMs: 10_000, stats: stats(), best: null });
    expect(first.isNewBest).toBe(true);
    expect(first.bestText).toContain('Primera marca');

    const improved = runSummary({ score: 900, level: 1, lines: 1, durationMs: 10_000, stats: stats(), best: { score: 500 } });
    expect(improved.isNewBest).toBe(true);
    expect(improved.bestText).toContain('Nuevo récord');

    const behind = runSummary({ score: 300, level: 1, lines: 1, durationMs: 10_000, stats: stats(), best: { score: 500 } });
    expect(behind.isNewBest).toBe(false);
    expect(behind.bestText).toContain('Récord local');

    // Una partida de 0 puntos no es récord.
    const zero = runSummary({ score: 0, level: 1, lines: 0, durationMs: 10_000, stats: stats(), best: null });
    expect(zero.isNewBest).toBe(false);
  });

  it('construye el HTML del resumen con filas y marca de récord', () => {
    const summary = runSummary({ score: 900, level: 2, lines: 4, durationMs: 20_000, stats: stats({ pieces: 10 }), best: { score: 500 } });
    const html = runSummaryHtml(summary);
    expect(html).toContain('<dl class="run-summary">');
    expect(html).toContain('<dt>Duración</dt>');
    expect(html).toContain('run-best new');
  });
});
