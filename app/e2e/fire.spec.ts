import { expect, test } from '@playwright/test';
import { openContinent } from './countryPicker';

// Sección Fuego (pedido del dueño, 2026-11-30): datos dentro de la app (sin paquete), aviso fijo y llamada, provincia elegida con sus
// teléfonos, técnicas paso a paso, apagar como lista y el hervido según la altura.
const PASSWORD = 'prueba-segura-123';
// GPS simulado en Bariloche: «Usar mi ubicación» tiene que elegir Río Negro (y la región de leñas de la Patagonia andina).
test.use({ geolocation: { latitude: -41.1335, longitude: -71.3103 }, permissions: ['geolocation'] });

test('fuego: aviso y llamada, provincia con sus teléfonos, una fogata paso a paso, apagar bien e incendio con aviso', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  await page.goto('/#/fire');
  await expect(page.getByTestId('fire-notice')).toBeVisible();
  await expect(page.getByTestId('fire-call-100')).toHaveAttribute('href', 'tel:100');
  // Con la provincia elegida aparecen sus teléfonos en la llamada (Río Negro: 103 y la central del SPLIF).
  await page.getByTestId('fire-locate').click();
  await expect(page.getByTestId('fire-province')).toHaveValue('Río Negro');
  await expect(page.getByTestId('fire-call-province')).toContainText('103');

  // Armar la fogata: el tipi con sus pasos.
  await page.locator('main').getByRole('link', { name: /Armar la fogata/ }).click();
  await page.getByTestId('fire-lays-tipi').click();
  await expect(page.getByTestId('fire-steps').locator('li').first()).toBeVisible();

  // Leña y yesca: la región sale de la provincia elegida por la ubicación.
  await page.goto('/#/fire/wood');
  await expect(page.getByTestId('fire-region')).toHaveValue('patagonia-andina');
  // Una provincia sin reglas cargadas igual sirve para la región (Salta → noroeste).
  await page.getByTestId('fire-province').selectOption('Salta');
  await expect(page.getByTestId('fire-region')).not.toHaveValue('patagonia-andina');

  // Apagar bien: al tildar todos los pasos, el aviso de listo.
  await page.goto('/#/fire/out');
  const boxes = page.getByTestId('fire-out-steps').getByRole('checkbox');
  await expect(boxes.first()).toBeVisible();
  for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).check();
  await expect(page.getByTestId('fire-out-ready')).toBeVisible();

  // Usos: sin altura, el hervido más largo (3 minutos).
  await page.goto('/#/fire/uses');
  await expect(page.getByTestId('fire-boil-minutes')).toContainText('3 minutos');

  // Incendio: lo complementario va con el aviso de que no lo revisó un brigadista.
  await page.goto('/#/fire/emergency');
  await expect(page.getByTestId('fire-unreviewed')).toBeVisible();
  await expect(page.getByTestId('fire-national-phones')).toContainText('911');

  // En portugués: el contenido traducido, con el aviso de traducción automática pendiente de revisión.
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Português', exact: true }).click();
  await page.goto('/#/fire/out');
  await expect(page.getByTestId('fire-translation')).toContainText('Tradução automática');
  await expect(page.getByTestId('fire-out-steps')).toContainText('água');
});

// Fuera de Argentina (pedido del dueño, punto 15 de PENDIENTES): con Chile en Ajustes y el GPS en Valdivia, la región es Los Ríos, salen
// las normas de CONAF y no las argentinas, la leña es la del bosque de Nothofagus y «si se escapa» llama a los números de Chile.
test.describe('fuego en Chile', () => {
  test.use({ geolocation: { latitude: -39.8142, longitude: -73.2459 }, permissions: ['geolocation'] });
  test('fuego en Chile: región por ubicación, normas de CONAF, leña del sur y números del país', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Repetir contraseña').fill(PASSWORD);
    await page.getByRole('button', { name: 'Crear bóveda' }).click();
    await page.getByLabel('Ya la anoté en un lugar seguro').check();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();
    await page.goto('/#/settings');
    await openContinent(page);
    await page.getByRole('group', { name: 'País' }).getByRole('button', { name: 'Chile', exact: true }).click();

    await page.goto('/#/fire/before');
    await expect(page.getByText('Tu región', { exact: true })).toBeVisible();
    await page.getByTestId('fire-locate').click();
    await expect(page.getByTestId('fire-province')).toHaveValue('Los Ríos');
    await expect(page.getByTestId('fire-country-authority')).toContainText('CONAF');
    await expect(page.locator('main')).not.toContainText('Ley 26.815');

    await page.goto('/#/fire/wood');
    await expect(page.getByTestId('fire-region')).toHaveValue('patagonia-andina');

    await page.goto('/#/fire/emergency');
    await expect(page.getByTestId('fire-escaped')).toContainText('130');
    await expect(page.getByTestId('fire-escaped')).not.toContainText('103');
    await expect(page.getByTestId('fire-national-phones')).toContainText('132');
  });
});

