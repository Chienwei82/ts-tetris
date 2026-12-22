/**
 * Ajustes de sensibilidad DAS/ARR (lógica pura, sin DOM). Se aplican igual a
 * teclado, botones táctiles y mando porque todos comparten `AutoShift`.
 */
export type DasPreset = 'slow' | 'normal' | 'fast' | 'custom';

export interface DasTiming {
  preset: DasPreset;
  dasMs: number;
  arrMs: number;
}

/** Valores en segundos que consumen `AutoShift` y los controladores. */
export interface ShiftTiming {
  dasSec: number;
  arrSec: number;
}

export const DAS_MIN_MS = 50;
export const DAS_MAX_MS = 300;
export const ARR_MIN_MS = 10;
export const ARR_MAX_MS = 100;

export const DAS_PRESETS: Record<Exclude<DasPreset, 'custom'>, { dasMs: number; arrMs: number }> = {
  slow: { dasMs: 200, arrMs: 60 },
  normal: { dasMs: 150, arrMs: 45 },
  fast: { dasMs: 100, arrMs: 25 }
};

export const DEFAULT_DAS_TIMING: DasTiming = { preset: 'normal', ...DAS_PRESETS.normal };

export function isDasPreset(value: unknown): value is DasPreset {
  return value === 'slow' || value === 'normal' || value === 'fast' || value === 'custom';
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function clampDasMs(ms: number): number {
  return clampInt(ms, DAS_MIN_MS, DAS_MAX_MS, DEFAULT_DAS_TIMING.dasMs);
}

export function clampArrMs(ms: number): number {
  return clampInt(ms, ARR_MIN_MS, ARR_MAX_MS, DEFAULT_DAS_TIMING.arrMs);
}

/** Resuelve los valores efectivos: los presets fijan DAS/ARR; «custom» usa los suyos. */
export function timingForPreset(preset: DasPreset, custom?: { dasMs: number; arrMs: number }): DasTiming {
  if (preset !== 'custom') {
    const p = DAS_PRESETS[preset];
    return { preset, dasMs: p.dasMs, arrMs: p.arrMs };
  }
  const source = custom ?? DEFAULT_DAS_TIMING;
  return { preset: 'custom', dasMs: clampDasMs(source.dasMs), arrMs: clampArrMs(source.arrMs) };
}

export function parseDasTiming(raw: string | null): DasTiming {
  if (raw === null) return DEFAULT_DAS_TIMING;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return DEFAULT_DAS_TIMING;
    const candidate = data as { preset?: unknown; dasMs?: unknown; arrMs?: unknown };
    if (!isDasPreset(candidate.preset)) return DEFAULT_DAS_TIMING;
    if (candidate.preset !== 'custom') return timingForPreset(candidate.preset);
    if (typeof candidate.dasMs !== 'number' || typeof candidate.arrMs !== 'number') return DEFAULT_DAS_TIMING;
    return timingForPreset('custom', { dasMs: candidate.dasMs, arrMs: candidate.arrMs });
  } catch {
    return DEFAULT_DAS_TIMING;
  }
}

export function serializeDasTiming(timing: DasTiming): string {
  return JSON.stringify({ preset: timing.preset, dasMs: timing.dasMs, arrMs: timing.arrMs });
}

export function toShiftTiming(timing: DasTiming): ShiftTiming {
  return { dasSec: timing.dasMs / 1000, arrSec: timing.arrMs / 1000 };
}
