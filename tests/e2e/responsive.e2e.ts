import { expect, test } from '@playwright/test';
import { boxOf, closeHelp, expectCleanConsole, horizontalOverflow, openApp } from './support.js';
import type { Box, Viewport } from './support.js';

/**
 * Comprobación visual responsive en los seis tamaños de referencia: sin scroll
 * horizontal, con el HUD y los controles dentro del viewport y con capturas
 * adjuntas al informe (se guardan como artefacto de cada ejecución).
 */
interface ResponsiveCase extends Viewport {
  name: string;
  touch: boolean;
}

const CASES: ResponsiveCase[] = [
  { name: 'movil-vertical', width: 390, height: 844, touch: true },
  { name: 'movil-apaisado', width: 844, height: 390, touch: true },
  { name: 'tableta-vertical', width: 768, height: 1024, touch: true },
  { name: 'tableta-grande', width: 820, height: 1180, touch: true },
  { name: 'escritorio-compacto', width: 1024, height: 768, touch: false },
  { name: 'escritorio', width: 1280, height: 800, touch: false },
];

function expectInside(box: Box, viewport: Viewport, label: string): void {
  expect(box.x, label + ' · borde izquierdo').toBeGreaterThanOrEqual(-1);
  expect(box.y, label + ' · borde superior').toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width, label + ' · borde derecho').toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height, label + ' · borde inferior').toBeLessThanOrEqual(viewport.height + 1);
}

for (const view of CASES) {
  test(`responsive ${view.width}×${view.height} (${view.name}, ${view.touch ? 'táctil' : 'escritorio'})`, async ({ browser }, testInfo) => {
    const { context, page, watch } = await openApp(browser, {
      viewport: { width: view.width, height: view.height },
      touch: view.touch,
    });

    // Inicio: nada desborda en horizontal y «Jugar» queda alcanzable.
    expect(await horizontalOverflow(page), 'desbordamiento horizontal en el inicio').toBeLessThanOrEqual(1);
    // La tarjeta flota (animación CSS) y las acciones con espera de estabilidad
    // no terminan nunca: se desplaza con DOM y se mide la caja.
    await page.locator('#btn-start').evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
    expectInside(await boxOf(page, '#btn-start'), view, '«Jugar» en el inicio');
    const startShot = testInfo.outputPath(`inicio-${view.width}x${view.height}.png`);
    await page.screenshot({ path: startShot });
    await testInfo.attach(`inicio ${view.width}×${view.height}`, { path: startShot, contentType: 'image/png' });

    // Partida en curso: HUD, barra inferior y controles dentro del viewport.
    await closeHelp(page);
    await page.click('#btn-start', { force: true });
    await expect(page.locator('#overlay')).toHaveClass(/hidden-overlay/);
    await page.waitForTimeout(400);

    expect(await horizontalOverflow(page), 'desbordamiento horizontal en partida').toBeLessThanOrEqual(1);
    for (const selector of ['#hud-left', '#hud-previews', '#bottom-bar']) {
      expectInside(await boxOf(page, selector), view, selector);
    }
    if (view.touch) {
      await expect(page.locator('#touch-controls')).toBeVisible();
      for (const selector of ['#tc-down', '#tc-drop', '#tc-hold', '#tc-left', '#tc-right', '#tc-ccw', '#tc-cw']) {
        expectInside(await boxOf(page, selector), view, selector);
      }
      if (view.height <= 480 && view.width > view.height) {
        const hudLeft = await boxOf(page, '#hud-left');
        expect(hudLeft.width, 'HUD lateral compacto en móvil apaisado').toBeLessThan(220);
      }
    } else {
      expectInside(await boxOf(page, '#hud-right'), view, '#hud-right');
      await expect(page.locator('#controls-summary')).toHaveText('Controles');
      await expect(page.locator('#btn-effects .bb-label')).toBeVisible();
    }

    const playShot = testInfo.outputPath(`partida-${view.width}x${view.height}.png`);
    await page.screenshot({ path: playShot });
    await testInfo.attach(`partida ${view.width}×${view.height}`, { path: playShot, contentType: 'image/png' });

    await context.close();
    expectCleanConsole(watch);
  });
}
