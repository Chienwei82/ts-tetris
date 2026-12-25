import { defineConfig, devices } from '@playwright/test';

/**
 * Tests de navegador: e2e, responsive y presupuesto de frame time.
 *
 * - Los specs viven en `tests/e2e/*.e2e.ts`: Vitest no los recoge (su patrón es
 *   `*.test.ts`/`*.spec.ts`), así `npm test` sigue siendo lógica pura y rápida.
 * - `channel: 'chromium'` usa el Chromium completo de Playwright en headless
 *   nuevo: no depende del `chromium-headless-shell` aparte.
 * - `webServer` construye y sirve el bundle de producción (`npm run preview`),
 *   así lo que se prueba es lo mismo que se despliega en Vercel.
 * - La consola debe quedar limpia: `tests/e2e/support.ts` simula `/api/scores`,
 *   la analítica de Vercel y las fuentes externas para que no haya 404 ni red.
 */
const PORT = 4173;
const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:' + PORT;

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Dos workers: cada test dibuja un contexto WebGL por software (SwiftShader)
  // y con más paralelismo la máquina (y el CI) se satura. `E2E_WORKERS` lo ajusta.
  workers: Number(process.env.E2E_WORKERS ?? 2),
  timeout: 60_000,
  expect: { timeout: 7_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chromium',
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port ' + PORT + ' --strictPort',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
