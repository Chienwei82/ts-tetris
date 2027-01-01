import { expect, test } from '@playwright/test';
import { DESKTOP, closeHelp, expectCleanConsole, horizontalOverflow, isGameOver, openApp, startRun } from './support.js';
import type { Page } from '@playwright/test';

/** Deja correr la partida en curso hasta que la pila sale por arriba (block-out). */
async function playUntilGameOver(page: Page): Promise<void> {
  // El envío de puntaje exige una duración mínima de 5 s: se juega antes de caer.
  await page.waitForTimeout(5_200);
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(110);
    if (await isGameOver(page)) return;
  }
}

test('flujo completo: inicio → jugar → pausa → ayuda → Top → fin de partida → reinicio', async ({ browser }) => {
  const { context, page, watch } = await openApp(browser, { viewport: DESKTOP });

  // 1) Inicio: la ayuda se abre sola y el overlay muestra el título y «Jugar».
  await expect(page.locator('#overlay-title')).toHaveText('TETRIS 3D');
  await expect(page.locator('#btn-start')).toBeVisible();
  await closeHelp(page);
  await expect(page.locator('#btn-start')).toBeVisible();

  // 2) Jugar: se mueve, rota y suelta una pieza; el marcador reacciona.
  await startRun(page);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await expect(page.locator('#score')).not.toHaveText('0');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);

  // 3) Pausa con P y reanudación con P (cuenta atrás 3·2·1 antes de volver a caer).
  await page.keyboard.press('KeyP');
  await expect(page.locator('#overlay')).not.toHaveClass(/hidden-overlay/);
  await expect(page.locator('#overlay-title')).toHaveText('PAUSA');
  await page.keyboard.press('KeyP');
  await expect(page.locator('#overlay')).toHaveClass(/hidden-overlay/);
  await expect(page.locator('#resume-countdown')).not.toHaveClass(/hidden/);
  await expect(page.locator('#resume-countdown')).toHaveClass(/hidden/, { timeout: 3000 });

  // 4) Ayuda con H (pausa el juego) y se cierra con H.
  await page.keyboard.press('KeyH');
  await expect(page.locator('#help-overlay')).not.toHaveClass(/hidden-overlay/);
  await page.keyboard.press('KeyH');
  await expect(page.locator('#help-overlay')).toHaveClass(/hidden-overlay/);

  // 5) Top de Puntajes: tableros independientes por modo y plataforma (API simulada).
  // Las tarjetas del overlay flotan (animación CSS): los clics van con `force`.
  await page.click('#btn-scoreboard');
  await expect(page.locator('#scoreboard-overlay')).not.toHaveClass(/hidden-overlay/);
  await expect(page.locator('#sb-list li')).toHaveCount(2);
  await expect(page.locator('#sb-list')).toContainText('Ana');
  await expect(page.locator('#sb-status')).toHaveText('2 partidas guardadas');
  await page.click('#sb-tab-chaos', { force: true });
  await expect(page.locator('#sb-list li')).toHaveCount(1);
  await expect(page.locator('#sb-list')).toContainText('Dani');
  await page.click('#sb-plat-mobile', { force: true });
  await expect(page.locator('#sb-list li')).toHaveCount(2);
  await expect(page.locator('#sb-list')).toContainText('Eli');
  await page.click('#btn-sb-close', { force: true });
  await expect(page.locator('#scoreboard-overlay')).toHaveClass(/hidden-overlay/);

  // Abrir el Top durante la partida la pausa: se reanuda con P.
  await page.keyboard.press('KeyP');
  await expect(page.locator('#overlay')).toHaveClass(/hidden-overlay/);

  // 6) Fin de partida: resumen de 8 filas, envío del puntaje y puesto en el tablero.
  await playUntilGameOver(page);
  await expect(page.locator('#overlay-title')).toHaveText('FIN DEL JUEGO');
  await expect(page.locator('#run-summary')).toBeVisible();
  await expect(page.locator('#run-summary .rs-row')).toHaveCount(8);
  await expect(page.locator('#score-submit')).toBeVisible();
  await expect(page.locator('#btn-score-send')).toBeEnabled();
  await page.fill('#score-nickname', 'Tester E2E');
  await page.click('#btn-score-send', { force: true });
  await expect(page.locator('#score-submit-status')).toHaveText('¡Puesto #3 en Tradicional · 💻 PC!');

  // 7) Reinicio con R: overlay oculto, marcador a cero y resumen limpio.
  await page.keyboard.press('KeyR');
  await expect(page.locator('#overlay')).toHaveClass(/hidden-overlay/);
  await expect(page.locator('#run-summary')).toHaveClass(/hidden/);
  await expect(page.locator('#score')).toHaveText('0');

  await context.close();
  expectCleanConsole(watch);
});
