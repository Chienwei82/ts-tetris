import { describe, expect, it } from 'vitest';
import { bannerPlacement, COMPACT_MAX_HEIGHT, COMPACT_MAX_WIDTH } from '../src/ui/levelBannerLayout.js';

describe('colocación del banner de nivel', () => {
  it('en escritorio se queda centrado arriba del tablero', () => {
    expect(bannerPlacement(1280, 800, false)).toBe('center');
    expect(bannerPlacement(1024, 768, false)).toBe('center');
  });

  it('en pantallas compactas pasa a la franja superior para no tapar la pieza', () => {
    expect(bannerPlacement(390, 844, true)).toBe('top-strip');
    expect(bannerPlacement(844, 390, true)).toBe('top-strip');
    expect(bannerPlacement(390, 844, false)).toBe('top-strip');
    expect(bannerPlacement(844, 390, false)).toBe('top-strip');
  });

  it('cualquier dispositivo táctil usa la píldora superior (tabletas incluidas)', () => {
    expect(bannerPlacement(768, 1024, true)).toBe('top-strip');
    expect(bannerPlacement(768, 1024, false)).toBe('center');
  });

  it('respeta los umbrales compactos (720 y 480)', () => {
    expect(bannerPlacement(COMPACT_MAX_WIDTH, 800, false)).toBe('top-strip');
    expect(bannerPlacement(COMPACT_MAX_WIDTH + 1, 800, false)).toBe('center');
    expect(bannerPlacement(1280, COMPACT_MAX_HEIGHT, false)).toBe('top-strip');
    expect(bannerPlacement(1280, COMPACT_MAX_HEIGHT + 1, false)).toBe('center');
  });
});
