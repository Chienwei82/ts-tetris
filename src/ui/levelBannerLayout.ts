/**
 * Dónde se pinta el cartel de nivel. En escritorio se queda en el tercio
 * superior centrado (como siempre); en pantallas compactas o táctiles pasa a
 * una píldora anclada en la franja superior reservada del HUD para no tapar la
 * pieza que acaba de aparecer (el framing reserva 104 px arriba en compacto).
 */
export type BannerPlacement = 'center' | 'top-strip';

/** Mismos umbrales compactos que `currentFrame()` y `previewCount()` en la app. */
export const COMPACT_MAX_WIDTH = 720;
export const COMPACT_MAX_HEIGHT = 480;

export function bannerPlacement(width: number, height: number, touch: boolean): BannerPlacement {
  if (touch) return 'top-strip';
  return width <= COMPACT_MAX_WIDTH || height <= COMPACT_MAX_HEIGHT ? 'top-strip' : 'center';
}
