const { test, expect } = require('@playwright/test');

test('flujo principal de navegación en escritorio', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#app')).toBeVisible();
  const nav = page.locator('#app nav');
  await expect(nav.getByRole('button', { name: /Inicio/ })).toBeVisible();

  for (const tab of ['Calendario', 'Entrenar', 'Progreso', 'Coach', 'Inicio']) {
    const button = nav.getByRole('button', { name: new RegExp(tab) });
    await button.click();
    await expect(button).toHaveClass(/on/);
    await expect(page.locator('#app')).toBeVisible();
  }

  const screenshot = await page.screenshot({ path: testInfo.outputPath('desktop-main.png'), fullPage: true });
  expect(screenshot.byteLength).toBeGreaterThan(1000);
});

test('la aplicación y navegación principal caben en viewport móvil', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#app')).toBeVisible();
  const nav = page.locator('#app nav');
  await expect(nav.getByRole('button', { name: /Inicio/ })).toBeVisible();
  await nav.getByRole('button', { name: /Calendario/ }).click();
  await expect(nav.getByRole('button', { name: /Calendario/ })).toHaveClass(/on/);

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    app: document.querySelector('#app').getBoundingClientRect().width
  }));
  expect(dimensions.app).toBeGreaterThan(0);
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);

  const screenshot = await page.screenshot({ path: testInfo.outputPath('mobile-main.png'), fullPage: true });
  expect(screenshot.byteLength).toBeGreaterThan(1000);
});

test('arranque limpio sin datos reales ni servicios externos', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('#app nav')).toBeVisible();
  await expect(page.locator('#app nav button')).toHaveCount(5);
  await expect(page.locator('#app')).not.toContainText(/undefined|null/);
});
