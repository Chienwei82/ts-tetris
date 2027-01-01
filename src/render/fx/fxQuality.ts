/** Calidad global de los efectos visuales. */
export type FxQuality = 'low' | 'medium' | 'high';

/** Orden ascendente, útil para UI y tests. */
export const FX_QUALITIES: readonly FxQuality[] = ['low', 'medium', 'high'];

/** Valida un valor de `localStorage`/DOM sin aceptar cadenas arbitrarias. */
export function isFxQuality(value: string | null | undefined): value is FxQuality {
  return value === 'low' || value === 'medium' || value === 'high';
}

/** Perfil de carga gráfica derivado de `FxQuality` (aplica en Tradicional y Caos). */
export interface FxProfile {
  /** Multiplicador de partículas en ráfagas (0..1). */
  particleScale: number;
  /** Fracción activa del confeti ambiental (0..1). */
  confettiDensity: number;
  /** Intervalo mínimo (ms) entre re-renders del shadow map (0 = cada cambio). */
  shadowMinIntervalMs: number;
}

const FX_PROFILES: Record<FxQuality, FxProfile> = {
  low: { particleScale: 0.45, confettiDensity: 0.35, shadowMinIntervalMs: 140 },
  medium: { particleScale: 0.72, confettiDensity: 0.65, shadowMinIntervalMs: 48 },
  high: { particleScale: 1, confettiDensity: 1, shadowMinIntervalMs: 0 },
};

/** Perfil gráfico asociado a cada escalón de calidad. */
export function fxProfileFor(quality: FxQuality): FxProfile {
  return FX_PROFILES[quality];
}
