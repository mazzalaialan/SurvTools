import { expect, test } from '@playwright/test';

const PASSWORD = 'prueba-segura-123';

test('granja: sección aparte con fichas (sin descargar nada), aviso fijo, sanidad abierta y normas', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  await page.goto('/#/farm');
  // El aviso va en la portada (y en cada ficha); Urgencias veterinarias es la primera tarjeta.
  await expect(page.getByTestId('farm-notice')).toBeVisible();
  await expect(page.locator('main .module-card').first()).toContainText('Urgencias veterinarias');
  await page.locator('main').getByRole('link', { name: /Especies/ }).click();
  await expect(page.getByTestId('farm-aves').getByRole('link')).toHaveCount(6);
  // Pantalla grande: todas (18) y por grupo (aves, 6).
  await page.getByTestId('farm-gallery-open-all').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de 18$/);
  await page.getByTestId('gallery-close').click();
  await page.getByTestId('farm-gallery-open-aves').click();
  await expect(page.getByTestId('gallery-count')).toHaveText(/^1 de 6$/);
  await page.getByTestId('gallery-close').click();
  await page.screenshot({ path: 'test-results/farm-list.png', fullPage: true });
  await page.getByTestId('farm-conejos').getByRole('link').first().click();
  await expect(page.getByTestId('farm-species')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Conejo');
  // Sanidad empieza abierta, con el aviso de veterinario; el resto, cerrado.
  await expect(page.getByTestId('farm-health-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('farm-space-toggle')).toHaveAttribute('aria-expanded', 'false');
  await page.screenshot({ path: 'test-results/farm-species.png', fullPage: true });
  await page.getByRole('link', { name: 'Normas y registro' }).click();
  await expect(page.getByTestId('farm-rules')).toContainText('RENSPA');
  // Ñandú: fauna silvestre, aviso legal fijo arriba de la ficha.
  await page.goto('/#/farm/species/nandu');
  await expect(page.getByTestId('farm-warning')).toBeVisible();
  // Vaca: «Dónde se crían» con las existencias por departamento; el mapa usa los límites del paquete de Fauna (se ofrece bajarlo).
  await page.goto('/#/farm/species/vaca');
  await page.getByTestId('farm-range-toggle').click();
  await expect(page.getByTestId('farm-range')).toContainText('Buenos Aires');
  await page.getByTestId('fauna-pack-get').click();
  await expect(page.getByTestId('farm-range').locator('path.fauna-range-dept[data-level="3"]').first()).toBeVisible();
  await page.getByTestId('farm-range').screenshot({ path: 'test-results/farm-range.png' });
  await page.screenshot({ path: 'test-results/farm-rules.png' });
});
