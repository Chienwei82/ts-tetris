import { describe, expect, it } from 'vitest';
import { RunController } from '../src/app/runController.js';

describe('RunController', () => {
  it('empieza con id, nivel, plataforma y reloj a cero', () => {
    const run = new RunController();
    run.begin('abc', 5, 'mobile');
    expect(run.runId).toBe('abc');
    expect(run.startLevel).toBe(5);
    expect(run.platform).toBe('mobile');
    expect(run.playedMs).toBe(0);
  });

  it('la primera marca no suma y los huecos se acumulan', () => {
    const run = new RunController();
    run.begin('a', 1, 'pc');
    run.tick(1_000);
    expect(run.playedMs).toBe(0);
    run.tick(1_016);
    run.tick(1_032);
    expect(run.playedMs).toBe(32);
  });

  it('un hueco de más de 1 s no cuenta (tope por frame)', () => {
    const run = new RunController();
    run.begin('a', 1, 'pc');
    run.tick(0);
    run.tick(5_000);
    expect(run.playedMs).toBe(1_000);
  });

  it('noteHidden reinicia la marca: el hueco de la pestaña oculta no cuenta', () => {
    const run = new RunController();
    run.begin('a', 1, 'pc');
    run.tick(0);
    run.tick(100);
    run.noteHidden();
    run.tick(60_000);
    expect(run.playedMs).toBe(100);
  });

  it('begin reinicia el reloj de la partida anterior', () => {
    const run = new RunController();
    run.begin('a', 1, 'pc');
    run.tick(0);
    run.tick(500);
    run.begin('b', 3, 'mobile');
    expect(run.playedMs).toBe(0);
    expect(run.runId).toBe('b');
    expect(run.platform).toBe('mobile');
  });

  it('snapshot reúne identidad, plataforma, duración y estado del motor', () => {
    const run = new RunController();
    run.begin('run-1', 4, 'mobile');
    run.tick(0);
    run.tick(250);
    const snapshot = run.snapshot({ mode: 'chaos', score: 1200, level: 6, lines: 22, seed: 99 });
    expect(snapshot).toEqual({
      runId: 'run-1',
      mode: 'chaos',
      platform: 'mobile',
      score: 1200,
      level: 6,
      lines: 22,
      startLevel: 4,
      durationMs: 250,
      seed: 99,
    });
  });

  it('sin semilla el snapshot no la incluye', () => {
    const run = new RunController();
    run.begin('run-2', 1, 'pc');
    const snapshot = run.snapshot({ mode: 'classic', score: 0, level: 1, lines: 0 });
    expect('seed' in snapshot).toBe(false);
  });
});
