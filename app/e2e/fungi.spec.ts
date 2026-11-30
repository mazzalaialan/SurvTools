import { expect, test } from '@playwright/test';

const PASSWORD = 'prueba-segura-123';
test.use({ geolocation: { latitude: -41.1335, longitude: -71.3103 }, permissions: ['geolocation'] });

test('hongos: aviso fijo, mortales primero con qué hacer, comestibles con qué se confunden y hongos en mi zona', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  // Una ficha abierta directo, sin el paquete: el aviso y «¿Alguien comió un hongo?» igual (revisión de QA, 2026-11-30).
  await page.goto('/#/fungi/amanita-phalloides');
  await expect(page.getByTestId('fungi-notice')).toBeVisible();
  await expect(page.getByTestId('fungi-emergency')).toBeVisible();
  await expect(page.getByTestId('fungi-pack-offer')).toBeVisible();

  // Portada de Plantas: el grupo Hongos con su tarjeta.
  await page.goto('/#/garden');
  await expect(page.getByRole('heading', { name: 'Hongos', exact: true, level: 2 })).toBeVisible();
  await page.locator('main').getByRole('link', { name: /Mortales, tóxicos y comestibles/ }).click();

  // El aviso va siempre arriba, aun antes de bajar el paquete (que es el mismo de las plantas silvestres).
  await expect(page.getByTestId('fungi-notice')).toContainText('nunca comas uno por una foto');
  // «¿Alguien comió un hongo?» anda sin el paquete: pasos y el botón para llamar.
  await expect(page.getByTestId('fungi-emergency')).toContainText('Aunque se sienta bien');
  await expect(page.getByTestId('fungi-call-cni')).toHaveAttribute('href', 'tel:08003330160');
  await expect(page.getByTestId('fungi-pack-offer')).toBeVisible();
  await page.getByTestId('fungi-pack-get').click();

  // Mortales primero y abiertos; los comestibles con su recordatorio.
  await expect(page.getByTestId('fungi-deadly').getByRole('link').first()).toBeVisible({ timeout: 30_000 }); // baja también las fotos
  await expect(page.getByTestId('fungi-general')).toBeVisible();
  // Todos en pantalla grande (31) además del botón de cada grupo.
  await page.getByTestId('gallery-open-fungi-all').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de 31$/);
  await page.getByTestId('gallery-close').click();
  await page.getByTestId('fungi-kind-edible').click();
  await expect(page.getByTestId('fungi-edible')).toContainText('no para juntarlos');
  await expect(page.getByTestId('fungi-deadly')).toHaveCount(0);
  await page.getByTestId('fungi-kind-all').click();
  await page.getByTestId('fungi-search').fill('oronja');
  await expect(page.getByRole('link', { name: /Oronja verde/ })).toBeVisible();

  // Ficha de un mortal: recuadro con el Centro Nacional de Intoxicaciones y cuándo aparecen los síntomas.
  await page.goto('/#/fungi/amanita-phalloides');
  await expect(page.getByTestId('fungus-danger')).toContainText('0800-333-0160');
  await expect(page.getByTestId('fungus-call-cni')).toHaveAttribute('href', 'tel:08003330160');
  await expect(page.getByTestId('fungus-field-latencia')).toBeVisible();
  // En un mortal, «Qué hacer» va primero; los datos de consulta, plegados.
  await expect(page.getByTestId('fungus-page').locator('section.card').first()).toHaveAttribute('data-testid', 'fungus-field-que_hacer');

  // Ficha de un comestible: el aviso general y «Con qué se confunde» antes que cualquier otro dato.
  await page.goto('/#/fungi/suillus-luteus');
  await expect(page.getByTestId('fungi-notice')).toBeVisible();
  await expect(page.getByTestId('fungi-emergency')).toBeVisible();
  const first = page.getByTestId('fungus-page').locator('section.card').first();
  await expect(first).toHaveAttribute('data-testid', 'fungus-field-se_confunde_con');

  // En portugués: la ficha traducida, con el aviso de que es traducción automática pendiente de revisión.
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Português', exact: true }).click();
  await page.goto('/#/fungi/amanita-phalloides');
  await expect(page.getByTestId('fungus-translation')).toContainText('Tradução automática');
  await expect(page.getByTestId('fungus-field-que_hacer')).toContainText('Ligue');
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Español', exact: true }).click();

  // En mi zona (Bariloche): usa los límites del paquete de Fauna (se ofrece bajarlo).
  await page.goto('/#/fungi/zone');
  await expect(page.getByTestId('fungi-notice')).toBeVisible();
  await page.getByTestId('fauna-pack-get').click();
  await expect(page.getByTestId('fungi-zone-place')).toBeVisible({ timeout: 30000 });
});
