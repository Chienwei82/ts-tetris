import { describe, expect, it } from 'vitest';
import { AdaptiveQuality } from '../src/render/fx/adaptiveQuality.js';
import { fxProfileFor } from '../src/render/fx/fxQuality.js';

/**
 * Alimenta la clase con una ventana completa de la misma duración de frame.
 * La ventana se cierra exactamente en la muestra 61 (3,0 s con paso de 0,05 s),
 * así que las ventanas consecutivas no se mezclan y el test es determinista.
 */
function windowOf(q: AdaptiveQuality, frameMs: number, startSec: number): boolean {
  let changed = false;
  for (let i = 0; i <= 60; i++) {
    if (q.push(frameMs, startSec + i * 0.05)) changed = true;
  }
  return changed;
}

describe('AdaptiveQuality (C3)', () => {
  it('empieza en el techo elegido y no cambia si los frames van bien', () => {
    const q = new AdaptiveQuality({ max: 'high' });
    expect(q.quality).toBe('high');
    for (let w = 0; w < 5; w++) expect(windowOf(q, 12, w * 3)).toBe(false);
    expect(q.quality).toBe('high');
  });

  it('baja un escalón tras varias ventanas lentas (histéresis) y luego otro', () => {
    const q = new AdaptiveQuality({ max: 'high' });
    // Una sola ventana lenta no basta.
    expect(windowOf(q, 40, 0)).toBe(false);
    expect(q.quality).toBe('high');
    // Segunda ventana lenta seguida: baja a medium.
    expect(windowOf(q, 40, 3)).toBe(true);
    expect(q.quality).toBe('medium');
    // Y con dos más, a low; nunca por debajo.
    windowOf(q, 40, 6);
    expect(q.quality).toBe('medium');
    expect(windowOf(q, 40, 9)).toBe(true);
    expect(q.quality).toBe('low');
    for (let w = 4; w < 8; w++) windowOf(q, 40, w * 3);
    expect(q.quality).toBe('low');
  });

  it('una ventana rápida intercalada corta la racha de bajada', () => {
    const q = new AdaptiveQuality({ max: 'high' });
    windowOf(q, 40, 0);        // lenta (racha 1)
    windowOf(q, 10, 3);        // sana: reinicia rachas
    expect(windowOf(q, 40, 6)).toBe(false);
    expect(q.quality).toBe('high');
  });

  it('recupera calidad tras varias ventanas rápidas, sin pasar del techo', () => {
    const q = new AdaptiveQuality({ max: 'medium' });
    windowOf(q, 40, 0);
    windowOf(q, 40, 3);
    expect(q.quality).toBe('low');
    for (let w = 2; w < 12; w++) windowOf(q, 10, w * 3);
    expect(q.quality).toBe('medium');
  });

  it('setCeiling vuelve al techo nuevo y olvida lo aprendido', () => {
    const q = new AdaptiveQuality({ max: 'high' });
    windowOf(q, 40, 0);
    windowOf(q, 40, 3);
    expect(q.quality).toBe('medium');
    q.setCeiling('low');
    expect(q.quality).toBe('low');
    // Con techo low no puede ni bajar ni subir.
    for (let w = 2; w < 5; w++) windowOf(q, 40, w * 3);
    expect(q.quality).toBe('low');
    for (let w = 5; w < 20; w++) windowOf(q, 5, w * 3);
    expect(q.quality).toBe('low');
  });

  it('ignora medidas inválidas y acota los saltos enormes', () => {
    const q = new AdaptiveQuality({ max: 'high' });
    expect(q.push(0, 0)).toBe(false);
    expect(q.push(-5, 0)).toBe(false);
    expect(q.push(Number.NaN, 0)).toBe(false);
    expect(q.quality).toBe('high');
    // Un salto de 5 s (pestaña oculta) se acota a 250 ms.
    q.push(5_000, 0);
    for (let i = 1; i <= 60; i++) q.push(10, i * 0.05);
    expect(q.quality).toBe('high');
  });

  it('mide el p95 y no la media: pocos picos no degradan', () => {
    const q = new AdaptiveQuality({ max: 'high', downStreak: 1 });
    // 60 muestras: 58 a 10 ms y 2 a 200 ms → p95 = 10 ms (sano).
    for (let i = 0; i <= 60; i++) q.push(i < 58 ? 10 : 200, i * 0.05);
    expect(q.quality).toBe('high');
  });
});

describe('fxProfileFor', () => {
  it('escala partículas, confeti y cadencia de sombras de forma monótona entre low, medium y high', () => {
    const low = fxProfileFor('low');
    const med = fxProfileFor('medium');
    const high = fxProfileFor('high');
    expect(low.particleScale).toBeLessThan(med.particleScale);
    expect(med.particleScale).toBeLessThan(high.particleScale);
    expect(low.confettiDensity).toBeLessThan(med.confettiDensity);
    expect(med.confettiDensity).toBeLessThan(high.confettiDensity);
    expect(low.shadowMinIntervalMs).toBeGreaterThan(med.shadowMinIntervalMs);
    expect(med.shadowMinIntervalMs).toBeGreaterThan(high.shadowMinIntervalMs);
    expect(high.shadowMinIntervalMs).toBe(0);
  });
});
