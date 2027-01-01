import { describe, expect, it } from 'vitest';
import { RESUME_BEAT_MS, ResumeCountdown } from '../src/app/resumeCountdown.js';

describe('ResumeCountdown', () => {
  it('inactivo por defecto y tick no dispara cambios ni fin', () => {
    const cd = new ResumeCountdown();
    expect(cd.active).toBe(false);
    expect(cd.label).toBe('');
    expect(cd.tick(1000)).toEqual({ changed: false, label: '', finished: false });
  });

  it('recorre 3 → 2 → 1 en tiempo real y termina al agotar la duración', () => {
    const cd = new ResumeCountdown(400);
    expect(cd.start(3, 1000)).toBe('3');
    expect(cd.active).toBe(true);

    // Dentro del primer tramo sigue en '3' sin cambio.
    expect(cd.tick(1200)).toEqual({ changed: false, label: '3', finished: false });
    // Cruza a '2'.
    expect(cd.tick(1450)).toEqual({ changed: true, label: '2', finished: false });
    // Cruza a '1'.
    expect(cd.tick(1850)).toEqual({ changed: true, label: '1', finished: false });
    // Termina (a los 1200 ms exactos del inicio).
    expect(cd.tick(2200)).toEqual({ changed: true, label: '', finished: true });
    expect(cd.active).toBe(false);
    expect(cd.label).toBe('');
  });

  it('cancel detiene la cuenta atrás sin emitir finished', () => {
    const cd = new ResumeCountdown(RESUME_BEAT_MS);
    cd.start(3, 500);
    cd.cancel();
    expect(cd.active).toBe(false);
    expect(cd.label).toBe('');
    expect(cd.tick(5000)).toEqual({ changed: false, label: '', finished: false });
  });
});
