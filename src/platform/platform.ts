/**
 * Plataforma de juego a efectos de clasificación: PC (teclado/ratón) frente a
 * Móvil (controles táctiles). La diferencia de entrada justifica tableros
 * separados; se decide por el modo de controles elegido al empezar la partida.
 */
export type GamePlatform = 'pc' | 'mobile';

export const GAME_PLATFORMS: readonly GamePlatform[] = ['pc', 'mobile'];

export function isGamePlatform(value: unknown): value is GamePlatform {
  return value === 'pc' || value === 'mobile';
}

/** Modo de controles (union estructural para no depender de `ui/settings`). */
export type ControlInputMode = 'desktop' | 'touch';

export function platformFromControlMode(mode: ControlInputMode): GamePlatform {
  return mode === 'touch' ? 'mobile' : 'pc';
}

export function platformLabel(platform: GamePlatform): string {
  return platform === 'mobile' ? '📱 Móvil' : '💻 PC';
}
