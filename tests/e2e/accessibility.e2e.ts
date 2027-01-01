import { expect, test } from '@playwright/test';
import { DESKTOP, closeHelp, expectCleanConsole, horizontalOverflow, openApp, startRun } from './support.js';

/**
 * Accesibilidad y salvaguardas (grupos B5, C1 y C2):
 *  - el fondo queda `inert` mientras un diálogo modal está abierto;
 *  - alto contraste y escala de interfaz se aplican y persisten;
 *  - R no reinicia de golpe una partida larga con puntos: pide confirmación.
 */
test('accesibilidad: inert en diálogos, alto contraste y escala de interfaz', async ({ browser }) => {
  const { context, page, watch } = await openApp(browser, { viewport: DESKTOP });

  // C2: con la ayuda abierta (arranque), el fondo está inerte; al cerrar, no.
  const inertWithHelp = await page.evaluate(() => {
    const hud = document.getElementById('hud-left');
    const bottom = document.getElementById('bottom-bar');
    return { hud: hud?.inert === true, bottom: bottom?.inert === true };
  });
  expect(inertWithHelp).toEqual({ hud: true, bottom: true });
  await closeHelp(page);
  const inertAfter = await page.evaluate(() => {
    const hud = document.getElementById('hud-left');
    const bottom = document.getElementById('bottom-bar');
    return { hud: hud?.inert === true, bottom: bottom?.inert === true };
  });
  expect(inertAfter).toEqual({ hud: false, bottom: false });

  // C1: alto contraste y escala en los ajustes avanzados del inicio.
  await page.click('.advanced-settings summary', { force: true });
  await page.check('#high-contrast', { force: true });
  await expect(page.locator('body')).toHaveAttribute('data-contrast', 'high');
  await page.selectOption('#ui-scale', '125');
  const scale = await page.evaluate(() => document.documentElement.style.getPropertyValue('--ui-scale'));
  expect(scale).toBe('1.25');
  // La interfaz ampliada sigue cabiendo: sin scroll horizontal.
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);

  // Persistencia: al recargar se mantienen los ajustes y la ayuda ya no se abre sola.
  await page.reload();
  await page.waitForSelector('#btn-start', { state: 'visible' });
  await expect(page.locator('#help-overlay')).toHaveClass(/hidden-overlay/);
  await expect(page.locator('body')).toHaveAttribute('data-contrast', 'high');
  const scaleAfterReload = await page.evaluate(() => document.documentElement.style.getPropertyValue('--ui-scale'));
  expect(scaleAfterReload).toBe('1.25');

  await context.close();
  expectCleanConsole(watch);
});

test('R no reinicia de golpe una partida larga con puntos (B5)', async ({ browser }) => {
  test.setTimeout(90_000);
  const { context, page, watch } = await openApp(browser, { viewport: DESKTOP });
  await startRun(page);

  // Un hard drop para tener puntos y dejar pasar la duración mínima protegida.
  await page.keyboard.press('Space');
  await expect(page.locator('#score')).not.toHaveText('0');
  await page.waitForTimeout(21_000);

  // Primer R: solo arma la confirmación (la partida sigue y aparece el aviso).
  await page.keyboard.press('KeyR');
  await expect(page.locator('#toast')).toContainText('Pulsa R otra vez');
  await expect(page.locator('#overlay')).toHaveClass(/hidden-overlay/);
  await expect(page.locator('#score')).not.toHaveText('0');

  // Segundo R dentro de la ventana: reinicia de verdad.
  await page.keyboard.press('KeyR');
  await expect(page.locator('#score')).toHaveText('0');

  await context.close();
  expectCleanConsole(watch);
});
