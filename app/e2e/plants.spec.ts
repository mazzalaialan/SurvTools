import { expect, test } from '@playwright/test';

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
  await page.locator('main').getByRole('link', { name: /Identificar plantas/ }).click();

  // Lista: aviso fijo, filtro de venenosas y búsqueda.
  await expect(page.getByTestId('plants-notice')).toBeVisible();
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

  // En mi zona: usa los límites del paquete de Fauna (se ofrece bajarlo).
  await page.goto('/#/plants/zone');
  await page.getByTestId('fauna-pack-get').click();
  await expect(page.getByTestId('plants-zone-list')).toBeVisible({ timeout: 30000 });
  // Pantalla grande: foto y «pasar página».
  await page.getByTestId('zone-gallery-open').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de \d+$/);
  const first = await page.getByTestId('gallery-title').textContent();
  await page.getByTestId('gallery-next').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^2 de /);
  await expect(page.getByTestId('gallery-title')).not.toHaveText(first!);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('gallery-title')).toHaveText(first!);
  await page.getByTestId('gallery-close').click();
  await expect(page.getByTestId('gallery')).toHaveCount(0);

  // Lo mismo en «Fauna en mi zona».
  await page.goto('/#/fauna/species');
  await page.getByTestId('fauna-group-mammal-toggle').click();
  await page.getByTestId('gallery-open-mammal').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de \d+$/);
  await page.getByTestId('gallery-close').click();
  await page.goto('/#/fauna/zone');
  await page.getByTestId('zone-gallery-open').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de \d+$/);
});
