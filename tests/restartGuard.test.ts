import { describe, expect, it } from 'vitest';
import { RESTART_CONFIRM_MS, RESTART_CONFIRM_WINDOW_MS, restartDecision } from '../src/ui/restartGuard.js';

const base = { phase: 'playing' as const, playedMs: RESTART_CONFIRM_MS + 1_000, score: 500, now: 10_000, armedUntil: 0 };

describe('restartDecision (B5)', () => {
  it('reinicia directo si la partida acaba de empezar', () => {
    expect(restartDecision({ ...base, playedMs: 0 })).toBe('restart');
  });

  it('reinicia directo si no hay puntos que perder', () => {
    expect(restartDecision({ ...base, score: 0 })).toBe('restart');
  });

  it('en inicio o fin de partida reinicia directo', () => {
    expect(restartDecision({ ...base, phase: 'ready' })).toBe('restart');
    expect(restartDecision({ ...base, phase: 'gameover' })).toBe('restart');
  });

  it('en una partida larga con puntos, el primer R solo arma la confirmación', () => {
    expect(restartDecision(base)).toBe('arm');
  });

  it('el segundo R dentro de la ventana reinicia', () => {
    const armed = { ...base, armedUntil: base.now + RESTART_CONFIRM_WINDOW_MS };
    expect(restartDecision({ ...armed, now: base.now + RESTART_CONFIRM_WINDOW_MS })).toBe('restart');
  });

  it('si la ventana ya expiró, hay que volver a armar', () => {
    const armed = { ...base, armedUntil: base.now + RESTART_CONFIRM_WINDOW_MS };
    expect(restartDecision({ ...armed, now: base.now + RESTART_CONFIRM_WINDOW_MS + 1 })).toBe('arm');
  });

  it('en pausa también protege la partida en curso', () => {
    expect(restartDecision({ ...base, phase: 'paused' })).toBe('arm');
  });
});
