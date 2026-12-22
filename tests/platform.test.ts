import { describe, expect, it } from 'vitest';
import { GAME_PLATFORMS, isGamePlatform, platformFromControlMode, platformLabel } from '../src/platform/platform.js';

describe('plataforma de juego (tableros PC/Móvil)', () => {
  it('solo hay dos plataformas', () => {
    expect(GAME_PLATFORMS).toEqual(['pc', 'mobile']);
    expect(isGamePlatform('pc')).toBe(true);
    expect(isGamePlatform('mobile')).toBe(true);
    expect(isGamePlatform('tablet')).toBe(false);
    expect(isGamePlatform(undefined)).toBe(false);
  });

  it('la plataforma sale del modo de controles con el que se juega', () => {
    expect(platformFromControlMode('desktop')).toBe('pc');
    expect(platformFromControlMode('touch')).toBe('mobile');
  });

  it('tiene etiquetas legibles para el Top y el resumen', () => {
    expect(platformLabel('pc')).toBe('💻 PC');
    expect(platformLabel('mobile')).toBe('📱 Móvil');
  });
});
