import { expect, test } from '@playwright/test';

const PASSWORD = 'prueba-segura-123';
test.use({ geolocation: { latitude: -34.92, longitude: -57.95 }, permissions: ['geolocation'] });
test.beforeEach(async ({ context }) => {
  await context.route(/\/api\/om\//, (route) => route.fulfill({ status: 404, json: { error: 'sin copia propia' } }));
  // Pronóstico del corral: mañana 38 °C (pasa el límite de la gallina, 36 °C).
  await context.route('https://api.open-meteo.com/v1/forecast**', (route) => {
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    return route.fulfill({ json: { daily: { time: [0, 1, 2, 3].map(day), temperature_2m_max: [30, 38, 31, 29], temperature_2m_min: [18, 22, 17, 15] } } });
  });
});

test('granja: calculadora, calendario y mis animales (producción al inventario y eventos que suman o restan)', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  // Calculadora: 4 personas al 50 % → 4 gallinas (364 × 4 × 0,5 / 220).
  await page.goto('/#/farm/plan');
  await page.getByTestId('farm-people').fill('4');
  await expect(page.getByTestId('farm-plan-gallina')).toContainText('4 reproductoras');
  await expect(page.getByTestId('farm-plan-meat')).toBeVisible();

  // Calendario: abril en la región pampeana tiene la vacunación obligatoria de aftosa.
  await page.goto('/#/farm/calendar');
  await page.getByTestId('farm-region').selectOption('pampeana');
  while (!/abril/i.test((await page.getByTestId('farm-month').textContent()) ?? '')) await page.getByRole('button', { name: 'Mes siguiente' }).click();
  await expect(page.getByTestId('farm-tasks').locator('[data-kind="obligatorio"]').first()).toContainText(/aftosa/i);

  // Corrales (como los canteros): alta en un diálogo con nombre y lugar.
  await page.goto('/#/farm/herd');
  await page.getByTestId('farm-add-pen').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByTestId('pen-name').fill('Gallinero');
  await dlg.getByRole('button', { name: /marcarlo con el GPS/ }).click();
  await expect(dlg.getByLabel('O un lugar propio (waypoint)')).toHaveValue(/.+/);
  await dlg.getByTestId('pen-save').click();
  await expect(page.getByTestId('farm-pen-card')).toContainText('Gallinero');

  // Grupo de animales: alta en un diálogo (especie, corral, cantidad) y a la ficha.
  await page.getByTestId('farm-pen-card').getByRole('button', { name: 'Agregar animales acá' }).click();
  await page.getByRole('dialog').getByTestId('farm-new-species').selectOption('gallina');
  await expect(page.getByRole('dialog').getByTestId('farm-new-pen').locator('option:checked')).toHaveText('Gallinero');
  await page.getByRole('dialog').getByTestId('herd-save').click();
  await expect(page.getByTestId('farm-herd')).toBeVisible();
  await expect(page.getByTestId('farm-herd')).toContainText('Gallinero');
  // Huevos de un toque, con «Deshacer».
  await page.getByTestId('herd-eggs-6').click();
  await expect(page.getByTestId('undo-toast')).toContainText('6');
  await page.getByTestId('herd-eggs-1').click();
  await page.getByTestId('undo-toast-undo').click();
  await page.getByTestId('herd-history-toggle').click();
  await expect(page.getByTestId('herd-production-list')).toContainText('6 u');
  await expect(page.getByTestId('herd-production-list').locator('li')).toHaveCount(1);
  // Compra de 3 (chip): suma a la cantidad, que ya no se edita a mano.
  await page.getByTestId('herd-event-bought').click();
  await page.getByTestId('herd-event-count').fill('3');
  await page.getByTestId('herd-add-event').click();
  await expect(page.getByTestId('herd-count')).toHaveText('4');
  // Aviso de calor del corral (pronóstico del lugar contra el límite de la especie).
  await page.goto('/#/farm/herd');
  await expect(page.getByTestId('farm-alerts').locator('[data-kind="heat"]')).toContainText('Gallinero');
  await page.goto('/#/farm/vet');
  await expect(page.getByTestId('farm-senasa')).toBeVisible();
  await page.goBack();
  await page.goBack();
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: 'test-results/farm-herd.png', fullPage: true });
  await page.goto('/#/farm/herd');
  await page.screenshot({ path: 'test-results/farm-list.png', fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: 'test-results/farm-list-light.png', fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goBack();

  const herdUrl = page.url();

  // Los huevos quedaron en el inventario (Alimento).
  await page.goto('/#/inventory/items');
  await expect(page.locator('main')).toContainText('Huevos (Gallina');

  // Sincronizados: borrar la producción en Granja borra el lote del inventario…
  await page.goto(herdUrl);
  await page.goto('/#/farm/herd');
  await expect(page.getByTestId('farm-herd-row')).toContainText('4');
  await page.goto(herdUrl);
  await page.getByTestId('herd-history-toggle').click();
  await page.getByTestId('herd-production-list').getByRole('button', { name: /Borrar/ }).click();
  await expect(page.getByTestId('herd-history')).not.toContainText('6 u');
  await page.getByTestId('herd-eggs-12').click();
  await expect(page.getByTestId('herd-production-list')).toContainText('12 u');
  await page.goto('/#/inventory/items');
  await page.locator('main').getByRole('link', { name: /Huevos \(Gallina/ }).click();
  await expect(page.locator('main')).toContainText('12');
  await expect(page.locator('main')).not.toContainText(/\b6 u\b/);
  // …y borrar el artículo del inventario borra la producción anotada en Granja.
  await page.locator('main').getByRole('button', { name: 'Eliminar', exact: true }).last().click();
  await page.getByTestId('confirm-ok').click();
  await expect(page).toHaveURL(/#\/inventory\/items$/);
  await page.goto(herdUrl);
  await page.getByTestId('herd-history-toggle').click();
  await expect(page.getByTestId('herd-history')).not.toContainText('12 u');
});

test('granja: apiario con revisión (varroa de la prueba del frasco) y tratamiento', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  await page.goto('/#/farm/herd');
  await page.getByTestId('farm-add-herd').click();
  await page.getByRole('dialog').getByTestId('farm-new-species').selectOption('abeja');
  // Corral nuevo desde el mismo diálogo: se abre el del corral encima y, al guardar, queda elegido.
  await page.getByTestId('farm-new-pen').selectOption('__new');
  await page.getByTestId('pen-name').fill('Colmenar del fondo');
  await page.getByTestId('pen-save').click();
  await expect(page.getByTestId('farm-new-pen').locator('option:checked')).toHaveText('Colmenar del fondo');
  await page.getByTestId('herd-save').click();
  await expect(page.getByTestId('farm-herd')).toContainText('colmena');
  await expect(page.getByTestId('farm-herd')).toContainText('Colmenar del fondo');
  // Revisión por defecto: 6 ácaros en 300 abejas = 2 %, pasa del 1 %.
  await expect(page.getByTestId('herd-event-inspection')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('herd-event-count')).toHaveCount(0);
  await page.getByTestId('hive-mites').fill('6');
  await page.getByTestId('hive-bees').fill('300');
  await expect(page.getByTestId('hive-varroa')).toContainText('2 %');
  await expect(page.getByTestId('hive-varroa')).toHaveClass(/farm-varroa-high/);
  // El borrador sobrevive a ir a «Qué hago ya» y volver.
  await page.getByRole('link', { name: /Qué hago ya/ }).click();
  await expect(page.getByTestId('farm-senasa')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('hive-mites')).toHaveValue('6');
  await expect(page.getByTestId('hive-varroa')).toContainText('2 %');
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: 'test-results/farm-hive.png', fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByTestId('herd-add-event').click();
  // Aviso del apiario: el conteo pasó del 1 % y todavía no hay tratamiento (también en la lista); con el tratamiento se va.
  await expect(page.getByTestId('hive-alerts').locator('[data-kind="high"]')).toContainText('2 %');
  await page.goto('/#/farm/herd');
  await expect(page.getByTestId('hive-alerts-short')).toContainText('2 %');
  await page.goBack();
  // El botón del aviso pasa al tratamiento, con el foco en el producto.
  await page.getByTestId('hive-alert-do-high').click();
  await expect(page.getByTestId('herd-event-treatment')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Producto y cómo (según el prospecto)')).toBeFocused();
  await page.setViewportSize({ width: 412, height: 915 });
  for (const theme of ['dark', 'light', 'red']) {
    await page.evaluate((x) => (document.documentElement.dataset.theme = x), theme);
    await page.waitForTimeout(600); // que terminen las transiciones de color
    await page.screenshot({ path: `test-results/farm-hive-alert-${theme}.png`, fullPage: true });
  }
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByLabel('Producto y cómo (según el prospecto)').fill('Tiras de otoño');
  await page.getByTestId('herd-add-event').click();
  await expect(page.getByTestId('hive-alerts')).toHaveCount(0);
  // Colmena nueva (núcleo) suma al apiario.
  await page.getByTestId('herd-event-birth').click();
  await page.getByTestId('herd-event-count').fill('2');
  await page.getByTestId('herd-add-event').click();
  await expect(page.getByTestId('herd-count')).toHaveText('3');
  await page.getByTestId('herd-history-toggle').click();
  await expect(page.getByTestId('herd-event-list')).toContainText('varroa 2 %');
  await expect(page.getByTestId('herd-event-list')).toContainText('Tiras de otoño');
  await expect(page.getByTestId('herd-event-list')).toContainText('Colmena nueva');
  // Calendario: en Patagonia hay tareas apícolas del INTA; en el NOA, solo las nacionales y la nota.
  await page.goto('/#/farm/calendar');
  await page.getByTestId('farm-region').selectOption('Patagonia');
  await expect(page.getByTestId('farm-no-bee-calendar')).toHaveCount(0);
  await page.getByTestId('farm-region').selectOption('NOA');
  await expect(page.getByTestId('farm-no-bee-calendar')).toBeVisible();
  await page.goBack();
  // Cuaderno sanitario: planilla con la revisión (2 %) y el tratamiento.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('hive-log').click()]);
  expect(download.suggestedFilename()).toMatch(/^registro-.*\.csv$/);
  const csv = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
  expect(csv).toContain('Fecha;Evento;Colmena');
  expect(csv).toMatch(/;Revisión;;;6;300;2;/);
  expect(csv).toContain('Tiras de otoño');
  // Volver, abajo de todo: al corral del apiario.
  await page.getByTestId('herd-back').click();
  await expect(page).toHaveURL(/#\/farm\/pen\//);
  await expect(page.getByTestId('farm-pen')).toContainText('Colmenar del fondo');
  await page.getByTestId('pen-back').click();
  await expect(page).toHaveURL(/#\/farm\/herd$/);
});
