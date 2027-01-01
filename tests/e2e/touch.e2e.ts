import { expect, test } from '@playwright/test';
import { boxOf, expectCleanConsole, horizontalOverflow, openApp } from './support.js';

/**
 * Controles táctiles en móvil vertical: la app usa los botones en pantalla,
 * el layout táctil cabe en el viewport y se puede jugar con ellos.
 */
test('controles táctiles: jugables, sin solapes y dentro del viewport', async ({ browser }) => {
  const { context, page, watch } = await openApp(browser, { viewport: { width: 390, height: 844 }, touch: true });

  await page.click('#btn-help-close', { force: true });
  await expect(page.locator('#help-overlay')).toHaveClass(/hidden-overlay/);
  await page.click('#btn-start', { force: true });
  await expect(page.locator('#overlay')).toHaveClass(/hidden-overlay/);

  // Controles visibles y sin desbordamiento horizontal.
  await expect(page.locator('#touch-controls')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);

  const hold = await boxOf(page, '#tc-hold');
  const down = await boxOf(page, '#tc-down');
  const drop = await boxOf(page, '#tc-drop');
  // HOLD aislada por encima de ⇊ para que un barrido hacia el hard drop sea seguro.
  expect(drop.y - (hold.y + hold.height), 'separación vertical HOLD/⇊').toBeGreaterThanOrEqual(20);
  // Objetivos táctiles cómodos y dentro del viewport.
  for (const [name, box] of [['#tc-hold', hold], ['#tc-down', down], ['#tc-drop', drop]] as const) {
    expect(box.width, name + ' ancho ≥ 40px').toBeGreaterThanOrEqual(40);
    expect(box.x, name + ' dentro por la izquierda').toBeGreaterThanOrEqual(-1);
    expect(box.y, name + ' dentro por arriba').toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width, name + ' dentro por la derecha').toBeLessThanOrEqual(391);
    expect(box.y + box.height, name + ' dentro por abajo').toBeLessThanOrEqual(845);
  }

  // Jugar con los botones: mover, rotar, bajar suave, reservar y soltar.
  await page.locator('#tc-left').tap();
  await page.locator('#tc-right').tap();
  await page.locator('#tc-cw').tap();
  await page.locator('#tc-down').tap();
  await page.locator('#tc-hold').tap();
  await page.locator('#tc-drop').tap();
  await expect(page.locator('#score')).not.toHaveText('0');

  // El botón de efectos conserva el icono compacto (sin texto invadiendo el tablero).
  const btnEffects = await boxOf(page, '#btn-effects');
  expect(btnEffects.width, '#btn-effects compacto en táctil').toBeLessThanOrEqual(60);

  // El canvas no recibe tamaño inline en píxeles (manda el CSS 100%/100dvh).
  const inlineSize = await page.evaluate(() => {
    const el = document.getElementById('scene');
    return { w: el?.style.width ?? '', h: el?.style.height ?? '' };
  });
  expect(inlineSize).toEqual({ w: '', h: '' });

  // Los avisos flotantes (#hud-alerts) y el chip de tormenta no están ocultos en móvil.
  const alertsDisplay = await page.evaluate(() => {
    const alerts = document.getElementById('hud-alerts');
    return alerts ? getComputedStyle(alerts).display : 'none';
  });
  expect(alertsDisplay).not.toBe('none');

  // El HUD conserva puntos, nivel, líneas y previews dentro del viewport.
  for (const selector of ['#hud-left', '#next', '#hold', '#bottom-bar']) {
    const box = await boxOf(page, selector);
    expect(box.x, selector + ' izquierda').toBeGreaterThanOrEqual(-1);
    expect(box.y, selector + ' arriba').toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width, selector + ' derecha').toBeLessThanOrEqual(391);
    expect(box.y + box.height, selector + ' abajo').toBeLessThanOrEqual(845);
  }

  // Modo zurdo: invierte horizontalmente los dos clústeres de controles táctiles.
  const padRightHanded = await boxOf(page, '#tc-pad');
  const btnsRightHanded = await boxOf(page, '#tc-buttons');
  expect(padRightHanded.x, 'diestro: pad a la izquierda').toBeLessThan(btnsRightHanded.x);
  await page.evaluate(() => {
    const cb = document.getElementById('touch-left-handed') as HTMLInputElement | null;
    if (cb) { cb.checked = true; cb.dispatchEvent(new Event('change')); }
  });
  const padLeftHanded = await boxOf(page, '#tc-pad');
  const btnsLeftHanded = await boxOf(page, '#tc-buttons');
  expect(btnsLeftHanded.x, 'zurdo: botones a la izquierda').toBeLessThan(padLeftHanded.x);

  await context.close();
  expectCleanConsole(watch);
});
