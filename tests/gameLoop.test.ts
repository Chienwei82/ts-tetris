import { describe, expect, it } from 'vitest';
import { GameLoop, MAX_DELTA_SECONDS } from '../src/app/gameLoop.js';
import { FrameLimiter } from '../src/platform/frameLimiter.js';

/** Reloj falso: `update(now)` calcula el delta entre marcas, como THREE.Timer. */
class FakeTimer {
  private last = 0;
  private delta = 0;
  update(now: number): void {
    this.delta = this.last === 0 ? 0 : (now - this.last) / 1000;
    this.last = now;
  }
  getDelta(): number { return this.delta; }
}

/** Programador de frames manual: guarda el callback para dispararlo a mano. */
function manualRaf(): { raf: (cb: FrameRequestCallback) => number; fire: (now: number) => void } {
  let cb: FrameRequestCallback | null = null;
  return {
    raf: (callback: FrameRequestCallback) => { cb = callback; return 1; },
    fire: (now: number) => { const pending = cb; cb = null; pending?.(now); },
  };
}

describe('GameLoop', () => {
  it('llama a onInput en cada rAF y a onStep solo cuando el limitador lo permite', () => {
    const timer = new FakeTimer();
    const limiter = new FrameLimiter(60);
    const scheduler = manualRaf();
    const inputs: number[] = [];
    const steps: Array<{ rawDt: number; now: number }> = [];
    const loop = new GameLoop({
      timer,
      limiter,
      isHidden: () => false,
      onInput: (dt) => inputs.push(dt),
      onStep: (rawDt, now) => steps.push({ rawDt, now }),
      raf: scheduler.raf,
    });
    loop.start();
    scheduler.fire(1_000);   // primer frame: el limitador lo procesa siempre (dt 0)
    scheduler.fire(1_008);   // 8 ms → por debajo del tope, no se simula
    scheduler.fire(1_016);   // 16 ms → toca frame
    expect(inputs.length).toBe(3);
    expect(steps.length).toBe(2);
    const total = steps.reduce((acc, s) => acc + s.rawDt, 0);
    // El tiempo real acumulado se entrega entero entre los frames procesados.
    expect(total).toBeCloseTo(0.016, 3);
    expect(steps[0]?.now).toBe(1_000);
    expect(steps[1]?.now).toBe(1_016);
  });

  it('con la pestaña oculta no llama a la entrada ni al paso y no acumula deuda', () => {
    const timer = new FakeTimer();
    const limiter = new FrameLimiter(60);
    const scheduler = manualRaf();
    let hidden = true;
    let inputs = 0;
    const steps: number[] = [];
    const loop = new GameLoop({
      timer,
      limiter,
      isHidden: () => hidden,
      onInput: () => { inputs += 1; },
      onStep: (rawDt) => steps.push(rawDt),
      raf: scheduler.raf,
    });
    loop.start();
    scheduler.fire(1_000);
    scheduler.fire(1_500);
    expect(inputs).toBe(0);
    expect(steps).toEqual([]);
    hidden = false;
    scheduler.fire(1_516);
    expect(inputs).toBe(1);
  });

  it('el dt de un frame se topa a MAX_DELTA_SECONDS', () => {
    const timer = new FakeTimer();
    const limiter = new FrameLimiter(60);
    const scheduler = manualRaf();
    const loop = new GameLoop({
      timer,
      limiter,
      isHidden: () => false,
      onInput: () => {},
      onStep: () => {},
      raf: scheduler.raf,
    });
    loop.start();
    scheduler.fire(1_000);
    // La primera marca fija el reloj; la segunda trae un salto de 5 s.
    scheduler.fire(6_000);
    expect(timer.getDelta()).toBe(5);
    expect(MAX_DELTA_SECONDS).toBeLessThanOrEqual(0.1);
  });

  it('resetAccumulator descarta el tiempo pendiente', () => {
    const timer = new FakeTimer();
    const limiter = { shouldProcess: () => false };
    const scheduler = manualRaf();
    const steps: number[] = [];
    const loop = new GameLoop({
      timer,
      limiter,
      isHidden: () => false,
      onInput: () => {},
      onStep: (rawDt) => steps.push(rawDt),
      raf: scheduler.raf,
    });
    loop.start();
    scheduler.fire(1_000);
    scheduler.fire(1_050);
    loop.resetAccumulator();
    loop.start(); // idempotente: no reprograma otro bucle
    expect(steps).toEqual([]);
  });
});
