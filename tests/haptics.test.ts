import { describe, expect, it, vi } from 'vitest';
import { HAPTIC_COOLDOWN_MS, Haptics } from '../src/platform/haptics.js';

describe('Haptics', () => {
  it('solo vibra en modo táctil cuando está habilitado y sin movimiento reducido', () => {
    const vibrate = vi.fn(() => true);
    let reduced = false;
    const h = new Haptics({ enabled: true, touchActive: false, reducedMotion: () => reduced, vibrate, now: () => 100 });

    expect(h.trigger('harddrop')).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();

    h.setTouchActive(true);
    expect(h.trigger('harddrop')).toBe(true);
    expect(vibrate).toHaveBeenCalledWith(18);

    reduced = true;
    expect(h.trigger('clear')).toBe(false);
    reduced = false;

    h.setEnabled(false);
    expect(h.trigger('tetris')).toBe(false);
  });

  it('aplica cooldown a pulsos cortos pero no descarta clears o explosiones', () => {
    const vibrate = vi.fn(() => true);
    let clock = 1000;
    const h = new Haptics({ enabled: true, touchActive: true, vibrate, now: () => clock });

    expect(h.trigger('rotate')).toBe(true);
    clock += HAPTIC_COOLDOWN_MS - 10;
    expect(h.trigger('rotate')).toBe(false);
    // Un evento de alto impacto (tetris/clear/bomb) sí pasa dentro del cooldown.
    expect(h.trigger('tetris')).toBe(true);

    clock += HAPTIC_COOLDOWN_MS + 5;
    expect(h.trigger('hold')).toBe(true);
    expect(vibrate).toHaveBeenCalledTimes(3);
  });

  it('tolera ausencia o error de navigator.vibrate sin lanzar', () => {
    const noApi = new Haptics({ enabled: true, touchActive: true, vibrate: null });
    expect(noApi.trigger('bomb')).toBe(false);

    const broken = new Haptics({
      enabled: true,
      touchActive: true,
      vibrate: () => { throw new Error('blocked'); },
    });
    expect(broken.trigger('gameover')).toBe(false);
  });
});
