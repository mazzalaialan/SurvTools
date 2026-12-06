import { expect, test } from '@playwright/test';
import { openContinent } from './countryPicker';

const PASSWORD = 'prueba-segura-123';
test.use({ geolocation: { latitude: -34.6037, longitude: -58.3816 }, permissions: ['geolocation'] });

test('plantas: sección con Huerta y Plantas silvestres, ficha venenosa con el aviso y plantas en mi zona', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  // Portada: los dos grupos.
  await page.goto('/#/garden');
  await expect(page.getByRole('heading', { name: 'Huerta', exact: true, level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Plantas silvestres', level: 2 })).toBeVisible();
  await page.locator('main').getByRole('link', { name: /Venenosas, comestibles silvestres/ }).click();

  // Las plantas son una descarga aparte (como Fauna y Pesca): la sección ofrece bajarlas.
  await expect(page.getByTestId('plants-pack-offer')).toBeVisible();
  await page.getByTestId('plants-pack-get').click();
  // Lista: aviso fijo, filtro de venenosas y búsqueda.
  await expect(page.getByTestId('plants-notice')).toBeVisible({ timeout: 30_000 }); // baja también las fotos (unos 20 MB)
  await page.getByTestId('plants-kind-poison').click();
  await expect(page.getByTestId('plants-poison').getByRole('link').first()).toBeVisible();
  await expect(page.getByTestId('plants-edible')).toHaveCount(0);
  // Pantalla grande por categoría (también fuera de «mi zona»).
  await page.getByTestId('gallery-open-poison').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de \d+$/);
  await page.getByTestId('gallery-close').click();
  await page.getByTestId('plants-kind-all').click();
  await page.getByTestId('plants-search').fill('calafate');
  await expect(page.getByRole('link', { name: /Calafate/ })).toBeVisible();

  // Ficha de una venenosa: el recuadro de qué hacer con el Centro Nacional de Intoxicaciones.
  await page.getByTestId('plants-search').fill('');
  await page.getByTestId('plants-kind-poison').click();
  await page.getByTestId('plants-poison').getByRole('link').first().click();
  await expect(page.getByTestId('plant-poison')).toContainText('0800-333-0160');
  // Deslizador de fotos: el ricino tiene foto principal y fotos de partes (fruto, flor, hojas).
  await page.goto('/#/plants/ricino');
  await expect(page.getByTestId('plant-photos')).toBeVisible();
  // Las fotos vinieron con el paquete (plantas y hongos) y se muestran desde el teléfono, no desde la app ni desde internet.
  await expect(page.getByTestId('plant-photos').locator('img')).toHaveAttribute('src', /^blob:/);
  expect(await page.evaluate(async () => (await (await caches.open('vikarg-photos')).keys()).length)).toBeGreaterThan(330);
  const firstSrc = await page.getByTestId('plant-photos').locator('img').getAttribute('src');
  await page.getByTestId('plant-photo-part-1').click();
  await expect(page.getByTestId('plant-photos').locator('img')).not.toHaveAttribute('src', firstSrc!);

  // En mi zona: los límites del país vienen con el paquete de plantas (ya no hace falta el de fauna).
  await page.goto('/#/plants/zone');
  await expect(page.getByTestId('fauna-pack-get')).toHaveCount(0);
  await expect(page.getByTestId('plants-zone-list')).toBeVisible({ timeout: 30000 });
  // Pantalla grande: foto y «pasar página».
  await page.getByTestId('zone-gallery-open').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de \d+$/);
  const first = await page.getByTestId('gallery-title').textContent();
  // En la pantalla grande, las partes se cambian con botones (deslizar pasa de planta).
  if (await page.getByTestId('gallery-part-1').isVisible()) {
    const src0 = await page.getByTestId('gallery').locator('.gallery-photo img').getAttribute('src');
    await page.getByTestId('gallery-part-1').click();
    await expect(page.getByTestId('gallery').locator('.gallery-photo img')).not.toHaveAttribute('src', src0!);
  }
  await page.getByTestId('gallery-next').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^2 de /);
  await expect(page.getByTestId('gallery-title')).not.toHaveText(first!);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('gallery-title')).toHaveText(first!);
  await page.getByTestId('gallery-close').click();
  await expect(page.getByTestId('gallery')).toHaveCount(0);

  // Lo mismo en «Fauna en mi zona» (el paquete de fauna se baja acá).
  await page.goto('/#/fauna/species');
  await page.getByTestId('fauna-pack-get').click();
  // Sin desplegar: el botón está en el encabezado del grupo.
  await page.getByTestId('gallery-open-mammal').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de \d+$/);
  await page.getByTestId('gallery-close').click();
  await page.goto('/#/fauna/zone');
  await page.getByTestId('zone-gallery-open').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de \d+$/);
  await page.getByTestId('gallery-close').click();

  // Ajustes → País: las descargas opcionales de Argentina se despliegan con un solo botón; plantas, ya bajado.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/settings');
  await openContinent(page);
  await expect(page.getByTestId('country-plants-del-AR')).toHaveCount(0);
  await page.getByTestId('country-extras-toggle-AR').click();
  await expect(page.getByTestId('country-extra-plants-AR')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('country-plants-del-AR')).toBeVisible();
  await page.getByTestId('country-extras-AR').screenshot({ path: `e2e-results/screens/country-extras-mobile.png` });
  await expect(page.getByTestId('country-pack-AR')).toContainText('País actual');

  // El mapa de países muestra las mismas descargas opcionales del país marcado (el actual, de entrada), con sus testid propios.
  await page.getByTestId('country-pack-map-open').click();
  await expect(page.getByTestId('country-map-extra-plants-AR')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('country-map-plants-del-AR')).toBeVisible();
  await expect(page.getByTestId('country-map-extra-fish-AR')).toBeVisible();
  await page.getByTestId('country-map-panel').screenshot({ path: `e2e-results/screens/country-map-extras-mobile.png` });
});
