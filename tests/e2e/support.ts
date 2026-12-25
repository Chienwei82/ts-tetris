/**
 * Utilidades compartidas por los tests de navegador (`tests/e2e/*.e2e.ts`).
 *
 * Todas las pruebas abren la app con:
 *  - almacenamiento sembrado (modo de controles, sin música, efectos ON) para
 *    que el arranque sea determinista y no aparezca el selector de modo;
 *  - servicios simulados (API de puntuaciones, analítica de Vercel y fuentes
 *    externas) para no depender de la red y para que la consola quede limpia;
 *  - un vigilante de consola: cualquier `pageerror` o mensaje `error`/`warning`
 *    hace fallar el test en `expectCleanConsole`.
 */
import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { GameMode, GamePlatform, LeaderboardResponse, ScoreEntry, ScoreSubmission, SubmitScoreResponse } from '../../src/leaderboard/types.js';

export interface Viewport {
  width: number;
  height: number;
}

export interface OpenAppOptions {
  viewport: Viewport;
  /** Modo táctil: controles en pantalla y detección de móvil. */
  touch?: boolean;
  /** Claves extra de `localStorage` (se aplican tras las de por defecto). */
  storage?: Record<string, string>;
  /** Instrumenta `requestAnimationFrame` para medir el trabajo por frame. */
  frames?: boolean;
}

export interface ConsoleWatch {
  problems: string[];
}

export interface OpenedApp {
  context: BrowserContext;
  page: Page;
  watch: ConsoleWatch;
}

export const DESKTOP: Viewport = { width: 1280, height: 800 };

/* ------------------------------------------------------------------ */
/* Consola                                                             */
/* ------------------------------------------------------------------ */

/**
 * Ruido que no viene de la app sino del entorno de Chromium headless:
 * el driver GL por software (SwiftShader) avisa de "GPU stall due to ReadPixels"
 * cuando el navegador lee píxeles (capturas, canvas). Se filtra por patrón
 * estrecho para que cualquier otro aviso siga haciendo fallar el test.
 */
const ENVIRONMENT_NOISE: RegExp[] = [
  /GL Driver Message \(OpenGL, Performance[^)]*\): GPU stall due to ReadPixels/,
];

function isEnvironmentNoise(text: string): boolean {
  return ENVIRONMENT_NOISE.some((pattern) => pattern.test(text));
}

/** Recoge errores de página y mensajes de consola `error`/`warning`. */
export function watchConsole(page: Page): ConsoleWatch {
  const problems: string[] = [];
  page.on('pageerror', (error) => {
    problems.push('pageerror: ' + error.message);
  });
  page.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    const text = message.text();
    if (isEnvironmentNoise(text)) return;
    problems.push(type + ': ' + text);
  });
  return { problems };
}

/** La consola del navegador debe quedar vacía: ni errores ni avisos. */
export function expectCleanConsole(watch: ConsoleWatch): void {
  expect(watch.problems, 'consola del navegador limpia (sin errores ni avisos)').toEqual([]);
}

/* ------------------------------------------------------------------ */
/* Red simulada                                                        */
/* ------------------------------------------------------------------ */

const NICKNAMES: Record<string, string[]> = {
  'classic:pc': ['Ana', 'Beto'],
  'classic:mobile': ['Carla'],
  'chaos:pc': ['Dani'],
  'chaos:mobile': ['Eli', 'Fer'],
};

function fakeEntry(mode: GameMode, platform: GamePlatform, nickname: string, index: number): ScoreEntry {
  return {
    id: mode + '-' + platform + '-' + (index + 1),
    nickname,
    mode,
    platform,
    rulesetVersion: 2,
    score: 20_000 - index * 5_000,
    level: 6 - index,
    lines: 60 - index * 10,
    startLevel: 1,
    createdAt: '2026-01-02T03:04:05.000Z',
  };
}

/** Tablero simulado: cada combinación modo × plataforma tiene sus propios apodos. */
function fakeBoard(mode: GameMode, platform: GamePlatform): LeaderboardResponse {
  const names = NICKNAMES[mode + ':' + platform] ?? [];
  const entries = names.map((nickname, index) => fakeEntry(mode, platform, nickname, index));
  return { mode, platform, rulesetVersion: 2, total: entries.length, entries };
}

function fakeSubmit(body: unknown): SubmitScoreResponse {
  const payload: Partial<ScoreSubmission> = typeof body === 'object' && body !== null ? (body as Partial<ScoreSubmission>) : {};
  const mode: GameMode = payload.mode === 'chaos' ? 'chaos' : 'classic';
  const platform: GamePlatform = payload.platform === 'mobile' ? 'mobile' : 'pc';
  const nickname = typeof payload.nickname === 'string' && payload.nickname !== '' ? payload.nickname : 'Jugador';
  const score = typeof payload.score === 'number' ? payload.score : 0;
  const entry: ScoreEntry = { ...fakeEntry(mode, platform, nickname, 2), score };
  return {
    ranked: true,
    rank: 3,
    entry,
    personalBest: { score, rank: 3, improved: true },
    total: 4,
  };
}

/**
 * Sustituye los servicios externos por dobles locales:
 *  - `/_vercel/**`: analítica de Vercel (no existe en `vite preview` y su 404
 *    ensuciaría la consola);
 *  - fuentes de Google: los tests no deben depender de la red;
 *  - `/api/scores`: API de clasificación simulada con la misma forma que la real.
 */
export async function stubServices(context: BrowserContext): Promise<void> {
  const empty = (contentType: string) => ({ status: 200, contentType, body: '' });
  await context.route('**/_vercel/**', (route) => route.fulfill(empty('application/javascript')));
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill(empty('text/css')));
  await context.route('https://fonts.gstatic.com/**', (route) => route.fulfill(empty('font/woff2')));
  await context.route('**/favicon.ico', (route) => route.fulfill({ status: 204, body: '' }));
  await context.route(
    (url) => url.pathname === '/api/scores',
    async (route) => {
      const request = route.request();
      if (request.method() === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(fakeSubmit(request.postDataJSON() as unknown)),
        });
        return;
      }
      const url = new URL(request.url());
      const mode: GameMode = url.searchParams.get('mode') === 'chaos' ? 'chaos' : 'classic';
      const platform: GamePlatform = url.searchParams.get('platform') === 'mobile' ? 'mobile' : 'pc';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(fakeBoard(mode, platform)),
      });
    }
  );
}

/* ------------------------------------------------------------------ */
/* Arranque de la app                                                  */
/* ------------------------------------------------------------------ */

/** Semilla de `localStorage`: modo de controles guardado, efectos ON, música OFF. */
function seedStorage(payload: { touch: boolean; extra: Record<string, string> }): void {
  try {
    window.localStorage.setItem('tetris-3d:controls', payload.touch ? 'touch' : 'desktop');
    window.localStorage.setItem('tetris-3d:fx', '1');
    window.localStorage.setItem('tetris-3d:music', '0');
    for (const key of Object.keys(payload.extra)) {
      const value = payload.extra[key];
      if (value !== undefined) window.localStorage.setItem(key, value);
    }
  } catch {
    /* modo privado sin almacenamiento: la app arranca igual */
  }
}

/**
 * Instrumentación del bucle de render: envuelve `requestAnimationFrame` para
 * medir cuánto tarda el callback de la app en cada frame (trabajo de CPU por
 * frame: simulación + render + HUD). El original queda en `__rafRaw` para que
 * la sonda de cadencia no se contamine a sí misma.
 */
function installFrameProbe(): void {
  const scope = window as unknown as { __frameWork: number[]; __rafRaw: (cb: FrameRequestCallback) => number };
  const samples: number[] = [];
  scope.__frameWork = samples;
  const raw = window.requestAnimationFrame.bind(window);
  scope.__rafRaw = raw;
  window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
    raw((timestamp) => {
      const start = performance.now();
      try {
        callback(timestamp);
      } finally {
        samples.push(performance.now() - start);
      }
    });
}

/** Abre la app en un contexto nuevo con almacenamiento sembrado y red simulada. */
export async function openApp(browser: Browser, options: OpenAppOptions): Promise<OpenedApp> {
  const touch = options.touch === true;
  const context = await browser.newContext({
    viewport: options.viewport,
    deviceScaleFactor: touch ? 2 : 1,
    isMobile: touch,
    hasTouch: touch,
    reducedMotion: 'no-preference',
  });
  await stubServices(context);
  await context.addInitScript(seedStorage, { touch, extra: options.storage ?? {} });
  if (options.frames === true) await context.addInitScript(installFrameProbe);
  const page = await context.newPage();
  const watch = watchConsole(page);
  await page.goto('/');
  // Al arrancar la ayuda está abierta: verla es la señal de que la app montó.
  await page.waitForSelector('#btn-help-close', { state: 'visible' });
  return { context, page, watch };
}

/* ------------------------------------------------------------------ */
/* Pasos de juego                                                      */
/* ------------------------------------------------------------------ */

export async function closeHelp(page: Page): Promise<void> {
  await page.click('#btn-help-close', { force: true });
  await expect(page.locator('#help-overlay')).toHaveClass(/hidden-overlay/);
}

/** Cierra la ayuda y pulsa «▶ Jugar»; deja la partida en curso. */
export async function startRun(page: Page): Promise<void> {
  await closeHelp(page);
  await page.click('#btn-start', { force: true });
  await expect(page.locator('#overlay')).toHaveClass(/hidden-overlay/);
}

/** ¿Está la app en la pantalla de fin de partida? */
export async function isGameOver(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const overlay = document.getElementById('overlay');
    const title = document.getElementById('overlay-title');
    return overlay !== null && !overlay.classList.contains('hidden-overlay') && title !== null && title.textContent === 'FIN DEL JUEGO';
  });
}

/* ------------------------------------------------------------------ */
/* Medidas de layout                                                   */
/* ------------------------------------------------------------------ */

/** Píxeles de desbordamiento horizontal del documento (0 = encaja). */
export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => {
    const widest = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    return Math.max(0, widest - window.innerWidth);
  });
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function boxOf(page: Page, selector: string): Promise<Box> {
  const box = await page.locator(selector).boundingBox();
  expect(box, 'caja visible de ' + selector).not.toBeNull();
  if (!box) return { x: 0, y: 0, width: 0, height: 0 };
  return box;
}

/* ------------------------------------------------------------------ */
/* Estadística                                                         */
/* ------------------------------------------------------------------ */

export interface Percentiles {
  p50: number;
  p95: number;
  max: number;
}

export function percentiles(values: number[]): Percentiles {
  if (values.length === 0) return { p50: 0, p95: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  return { p50: at(0.5), p95: at(0.95), max: sorted[sorted.length - 1] ?? 0 };
}
