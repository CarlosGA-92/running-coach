const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  // Las pruebas son completamente locales: ninguna API externa se consulta.
  await page.route('https://**/*', route => route.abort());
});

async function waitForServiceWorker(page) {
  await page.goto('/');
  await expect(page.locator('#app nav')).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return { scope: registration.scope, active: !!registration.active };
  });
}

test('flujo principal de navegación en escritorio', async ({ page }) => {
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
});

test('CSP propuesta permite cargar la app y navegar sin violaciones', async ({ page }) => {
  await page.addInitScript(() => {
    globalThis.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => {
      globalThis.__cspViolations.push(event.violatedDirective + ':' + event.blockedURI);
    });
  });
  await page.goto('/');
  await page.locator('#app nav').getByRole('button', { name: /Calendario/ }).click();
  await expect(page.locator('#app nav').getByRole('button', { name: /Calendario/ })).toHaveClass(/on/);
  const violations = await page.evaluate(() => globalThis.__cspViolations);
  expect(violations).toEqual([]);
});

test('payload HTML sintético en el estado no crea elementos ejecutables', async ({ page }) => {
  await page.goto('/');
  const payload = '"><img src=x onerror=window.__rcaXss=1>';
  await page.evaluate(value => {
    const profile = globalThis.RCA.defaultProfile();
    const goal = globalThis.RCA.defaultGoal();
    goal.title = value;
    const plan = globalThis.RCA.generatePlan(profile, goal, new Set(), { date: globalThis.RCA.today(), hour: 0 });
    const workout = plan.workouts[0] || { id: 'synthetic-workout', date: globalThis.RCA.today(), status: 'planned', kind: 'rodajeSuave', title: '', objective: '', blocks: [] };
    workout.id = value; workout.date = globalThis.RCA.today(); workout.status = 'planned'; workout.title = value; workout.objective = value;
    const state = {
      v: 1, profile, goal, goals: [goal], weights: [], workouts: [workout],
      extras: plan.extras, unavailable: [], runs: [], chat: [], notes: [value],
      strava: { worker: '', tokens: null, lastSync: null, lastAutoAttempt: null },
      weeklyDecisions: {}, intervals: { sent: {} }, savedAt: null
    };
    if (state.workouts[0]) state.workouts[0].id = value;
    localStorage.setItem('rca_state_v1', JSON.stringify(state));
  }, payload);
  await page.reload();
  await expect(page.locator('#app nav')).toBeVisible();
  await expect(page.locator('#app')).toContainText(payload);
  await expect(page.locator('#app img[src="x"]')).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.__rcaXss)).toBeUndefined();
});

test('la aplicación cabe en viewport móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#app')).toBeVisible();
  const nav = page.locator('#app nav');
  await nav.getByRole('button', { name: /Calendario/ }).click();
  await expect(nav.getByRole('button', { name: /Calendario/ })).toHaveClass(/on/);

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    app: document.querySelector('#app').getBoundingClientRect().width
  }));
  expect(dimensions.app).toBeGreaterThan(0);
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
});

test('arranque limpio sin datos reales ni servicios externos', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('#app nav')).toBeVisible();
  await expect(page.locator('#app nav button')).toHaveCount(5);
  await expect(page.locator('#app')).not.toContainText(/undefined|null/);
});

test('registro de peso persiste en el almacenamiento local', async ({ page }) => {
  await page.goto('/');
  await page.locator('#app nav').getByRole('button', { name: /Progreso/ }).click();
  await page.getByRole('button', { name: 'Peso' }).click();
  await page.locator('#wKg').fill('70.5');
  await page.locator('#wDate').fill(await page.locator('#wDate').inputValue());
  await page.locator('[data-act="wt-save"]').click();

  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('rca_state_v1')));
  expect(state.weights.some(w => w.kg === 70.5)).toBeTruthy();
});

test('registro manual de carrera y valoración de sensaciones', async ({ page }) => {
  await page.goto('/');
  await page.locator('#app nav').getByRole('button', { name: /Progreso/ }).click();
  await page.getByRole('button', { name: /\+ A mano/ }).click();
  await page.locator('#rKm').fill('5');
  await page.locator('#rDur').fill('35:00');
  await page.locator('[data-act="run-add-save"]').click();

  await expect(page.locator('#fRpe')).toBeVisible();
  await page.locator('#fRpe').focus();
  await page.locator('#fRpe').press('ArrowRight');
  await expect(page.locator('#fRpe')).toHaveValue('6');
  await page.locator('#fBr').selectOption('2');
  await page.locator('#fFa').selectOption('2');
  await expect(page.locator('#fBr')).toHaveValue('2');
  await expect(page.locator('#fFa')).toHaveValue('2');
  await page.locator('#fPain').fill('');
  await page.locator('[data-act="feel-save"]').click();

  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('rca_state_v1')));
  const run = state.runs.find(r => r.source === 'manual' && r.distanceM === 5000);
  expect(run).toBeTruthy();
  expect(run.feeling.rpe).toBe(6);
  expect(run.feeling.breathing).toBe(2);
});

test('PWA instala Service Worker, funciona offline y recupera conexión', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit se reserva aquí para compatibilidad funcional; SW se valida en Chromium.');
  const registration = await waitForServiceWorker(page);
  expect(registration.active).toBeTruthy();
  expect(registration.scope).toContain('4173');

  const manifest = await page.evaluate(async () => (await (await fetch('./manifest.webmanifest')).json()));
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app nav')).toBeVisible();

  await context.setOffline(false);
  await expect.poll(() => page.evaluate(async () => {
    try { return await (await fetch('/__test__/health')).text(); } catch { return ''; }
  })).toBe('online');
});

test('actualizar Service Worker conserva datos de usuario y solo renueva sus caches', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'El ciclo de actualización/cache se valida en Chromium; WebKit cubre flujos funcionales.');
  // Cada intento/reintento empieza desde la versión publicada base.
  await page.goto('/__test__/health');
  await page.evaluate(() => fetch('/__test__/build-revision?sha=' + 'a'.repeat(40), { method: 'POST' }));
  await waitForServiceWorker(page);

  // Crear datos sintéticos a través de la interfaz real.
  await page.locator('#app nav').getByRole('button', { name: /Progreso/ }).click();
  await page.getByRole('button', { name: 'Peso' }).click();
  await page.locator('#wKg').fill('71.2');
  await page.locator('[data-act="wt-save"]').click();

  const marker = 'pwa-preservation-check';
  await page.evaluate(markerValue => localStorage.setItem('rca_pwa_test_marker', markerValue), marker);

  await page.evaluate(async () => {
    await caches.open('rca-v90');
    const unrelated = await caches.open('unrelated-app-cache');
    await unrelated.put('/other-app-resource', new Response('keep-this-cache'));
  });
  const before = await page.evaluate(() => caches.keys());
  expect(before).toContain('rca-static-' + 'a'.repeat(40));
  expect(before).toContain('rca-v90');

  // Un asset viejo en caché no debe mezclarse con el HTML de un despliegue nuevo.
  const appUrl = await page.evaluate(() => document.querySelector('script[src*="app.js"]').src);
  const initialFingerprint = await page.evaluate(() =>
    new URL(document.querySelector('script[src*="app.js"]').src).searchParams.get('v'));
  expect(initialFingerprint).toBe('a'.repeat(40));

  const servedAsset = await page.evaluate(async assetUrl => {
    const cache = await caches.open('rca-static-' + 'a'.repeat(40));
    await cache.put(assetUrl, new Response('stale-cache'));
    return (await fetch(assetUrl)).text();
  }, appUrl);
  expect(servedAsset).toContain('Running Coach AI');
  expect(servedAsset).not.toContain('stale-cache');

  await page.evaluate(async () => {
    await fetch('/__test__/build-revision?sha=' + 'b'.repeat(40), { method: 'POST' });
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });

  await expect.poll(() => page.evaluate(() => caches.keys())).toContain('rca-static-' + 'b'.repeat(40));
  await expect.poll(() => page.evaluate(async () => !(await caches.keys()).includes('rca-static-' + 'a'.repeat(40)))).toBeTruthy();
  const remainingCaches = await page.evaluate(() => caches.keys());
  expect(remainingCaches).not.toContain('rca-v90');
  expect(remainingCaches).toContain('unrelated-app-cache');
  const unrelatedValue = await page.evaluate(async () => {
    const cache = await caches.open('unrelated-app-cache');
    return (await cache.match('/other-app-resource')).text();
  });
  expect(unrelatedValue).toBe('keep-this-cache');

  await page.reload();
  await expect(page.locator('#app nav')).toBeVisible();
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('rca_state_v1')));
  const storedMarker = await page.evaluate(() => localStorage.getItem('rca_pwa_test_marker'));
  const updatedFingerprint = await page.evaluate(() =>
    new URL(document.querySelector('script[src*="app.js"]').src).searchParams.get('v'));
  expect(updatedFingerprint).toBe('b'.repeat(40));
  expect(storedMarker).toBe(marker);
  expect(state.weights.some(w => w.kg === 71.2)).toBeTruthy();
});

test('regresión visual de navegación en escritorio', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Los snapshots aprobados son específicos de Chromium/Linux.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#app nav')).toHaveScreenshot('navigation-desktop.png', { animations: 'disabled' });
});

test('regresión visual de navegación en móvil', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Los snapshots aprobados son específicos de Chromium/Linux.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#app nav')).toHaveScreenshot('navigation-mobile.png', { animations: 'disabled' });
});
