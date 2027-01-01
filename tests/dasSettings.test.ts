import { describe, expect, it } from 'vitest';
import {
  ARR_MAX_MS,
  ARR_MIN_MS,
  DAS_MAX_MS,
  DAS_MIN_MS,
  DAS_PRESETS,
  DEFAULT_DAS_TIMING,
  clampArrMs,
  clampDasMs,
  isDasPreset,
  parseDasTiming,
  serializeDasTiming,
  timingForPreset,
  toShiftTiming
} from '../src/ui/dasSettings.js';

describe('ajustes DAS/ARR', () => {
  it('los presets fijan DAS y ARR', () => {
    expect(timingForPreset('slow')).toEqual({ preset: 'slow', ...DAS_PRESETS.slow });
    expect(timingForPreset('normal')).toEqual(DEFAULT_DAS_TIMING);
    expect(timingForPreset('fast')).toEqual({ preset: 'fast', dasMs: 100, arrMs: 25 });
  });

  it('«custom» respeta los valores propios y los acota a los límites', () => {
    expect(timingForPreset('custom', { dasMs: 120, arrMs: 33 })).toEqual({ preset: 'custom', dasMs: 120, arrMs: 33 });
    expect(clampDasMs(10)).toBe(DAS_MIN_MS);
    expect(clampDasMs(999)).toBe(DAS_MAX_MS);
    expect(clampArrMs(-5)).toBe(ARR_MIN_MS);
    expect(clampArrMs(0)).toBe(0);
    expect(clampArrMs(999)).toBe(ARR_MAX_MS);
    expect(clampDasMs(Number.NaN)).toBe(DEFAULT_DAS_TIMING.dasMs);
  });

  it('serializa y parsea sin pérdidas; lo inválido cae al preset Normal', () => {
    const custom = timingForPreset('custom', { dasMs: 130, arrMs: 30 });
    expect(parseDasTiming(serializeDasTiming(custom))).toEqual(custom);
    expect(parseDasTiming(null)).toEqual(DEFAULT_DAS_TIMING);
    expect(parseDasTiming('no-es-json')).toEqual(DEFAULT_DAS_TIMING);
    expect(parseDasTiming('{"preset":"turbo"}')).toEqual(DEFAULT_DAS_TIMING);
    expect(parseDasTiming('{"preset":"fast"}')).toEqual({ preset: 'fast', dasMs: 100, arrMs: 25 });
  });

  it('convierte a segundos para AutoShift (incluido ARR 0 ms instantáneo)', () => {
    expect(toShiftTiming(timingForPreset('normal'))).toEqual({ dasSec: 0.15, arrSec: 0.045 });
    expect(toShiftTiming(timingForPreset('custom', { dasMs: 100, arrMs: 0 }))).toEqual({ dasSec: 0.1, arrSec: 0 });
  });

  it('reconoce los presets válidos', () => {
    expect(isDasPreset('custom')).toBe(true);
    expect(isDasPreset('turbo')).toBe(false);
  });
});
