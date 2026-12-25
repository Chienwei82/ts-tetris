import { expect, test } from '@playwright/test';
import { DESKTOP, expectCleanConsole, openApp, percentiles, startRun } from './support.js';
import type { Page } from '@playwright/test';

/**
 * Presupuesto de frame time (p95, no solo FPS medio) con la partida en marcha.
 *
 * Se miden dos cosas por separado:
 *  - **trabajo por frame**: lo que tarda el callback de la app dentro de
 *    `requestAnimationFrame` (motor + render + HUD). Es CPU, no depende de la
 *    GPU y es la métrica que se presupuesta siempre: si el trabajo de un frame
 *    se come el frame (16,7 ms a 60 fps), el juego pierde fluidez en cualquier
 *    máquina. Presupuesto por defecto: p95 ≤ 10 ms.
 *  - **intervalo entre frames**: cadencia real de `requestAnimationFrame`
 *    (incluye GPU/presentación). En CI y en local sin GPU el render es por
 *    software (SwiftShader) y la cadencia no representa al jugador real, así
 *    que se informa y solo se presupuesta si se define `PERF_FRAME_P95_MS`
 *    (por ejemplo en una máquina con aceleración gráfica).
 *
 * El resto de presupuestos se ajusta por entorno: `PERF_WORK_P95_MS`,
 * `PERF_FRAME_P95_MS`, `PERF_SAMPLE_FRAMES` y `PERF_SAMPLE_MAX_MS`.
 *
 * Se ejecuta **aislado** (`npm run test:e2e:perf`, 1 worker): si compite por CPU
 * con otros contextos WebGL el p95 medido es del host, no de la app
 * (11,9 ms en paralelo frente a 5,4 ms en solitario en la misma máquina).
 */
const WORK_P95_BUDGET_MS = Number(process.env.PERF_WORK_P95_MS ?? '10');
const FRAME_P95_BUDGET_MS = process.env.PERF_FRAME_P95_MS ? Number(process.env.PERF_FRAME_P95_MS) : null;
const SAMPLE_FRAMES = Number(process.env.PERF_SAMPLE_FRAMES ?? '240');
/** Tope de tiempo de la muestra: en CI con render por software hay menos frames. */
const SAMPLE_MAX_MS = Number(process.env.PERF_SAMPLE_MAX_MS ?? '8000');

/** Cadencia real: usa el rAF original para no medirse a sí misma. */
async function sampleFrameDeltas(page: Page, frames: number, maxMs: number): Promise<number[]> {
  return page.evaluate(
    async (limit) => {
      const scope = window as unknown as { __rafRaw: (cb: FrameRequestCallback) => number };
      const deltas: number[] = [];
      await new Promise<void>((resolve) => {
        const started = performance.now();
        let last = started;
        let seen = 0;
        const tick = (timestamp: number): void => {
          deltas.push(timestamp - last);
          last = timestamp;
          seen += 1;
          if (seen >= limit.frames || performance.now() - started >= limit.maxMs) resolve();
          else scope.__rafRaw(tick);
        };
        scope.__rafRaw(tick);
      });
      return deltas;
    },
    { frames, maxMs }
  );
}

test('presupuesto de frame time (p95) con la partida en marcha @perf', async ({ browser }, testInfo) => {
  const { context, page, watch } = await openApp(browser, { viewport: DESKTOP, frames: true });
  await startRun(page);
  const firstSample = await page.evaluate(() => (window as unknown as { __frameWork: number[] }).__frameWork.length);

  // Unas jugadas para que haya piezas fijadas, textos, partículas y HUD activos.
  for (let i = 0; i < 18; i += 1) {
    await page.keyboard.press(i % 5 === 0 ? 'ArrowUp' : i % 3 === 0 ? 'ArrowLeft' : 'Space');
    await page.waitForTimeout(120);
  }

  const frameDeltas = await sampleFrameDeltas(page, SAMPLE_FRAMES, SAMPLE_MAX_MS);
  const work = await page.evaluate(
    (from) => (window as unknown as { __frameWork: number[] }).__frameWork.slice(from),
    firstSample
  );

  const workStats = percentiles(work);
  const frameStats = percentiles(frameDeltas);
  const fps = frameStats.p50 > 0 ? 1000 / frameStats.p50 : 0;
  const summary =
    'trabajo/frame p50 ' + workStats.p50.toFixed(2) + ' ms · p95 ' + workStats.p95.toFixed(2) + ' ms · máx ' + workStats.max.toFixed(2) + ' ms' +
    ' | intervalo p50 ' + frameStats.p50.toFixed(2) + ' ms · p95 ' + frameStats.p95.toFixed(2) + ' ms (~' + fps.toFixed(1) + ' fps, ' + work.length + ' frames)';
  console.log('[frame-time] ' + summary);
  testInfo.annotations.push({ type: 'frame-time', description: summary });
  await testInfo.attach('frame-time.json', {
    body: JSON.stringify({ work: workStats, frames: frameStats, samples: work.length }, null, 2),
    contentType: 'application/json',
  });

  expect(work.length, 'muestras de trabajo por frame').toBeGreaterThanOrEqual(20);
  expect(workStats.p95, 'p95 de trabajo por frame ≤ ' + WORK_P95_BUDGET_MS + ' ms').toBeLessThanOrEqual(WORK_P95_BUDGET_MS);
  if (FRAME_P95_BUDGET_MS !== null) {
    expect(frameStats.p95, 'p95 de intervalo entre frames ≤ ' + FRAME_P95_BUDGET_MS + ' ms').toBeLessThanOrEqual(FRAME_P95_BUDGET_MS);
  }

  await context.close();
  expectCleanConsole(watch);
});
