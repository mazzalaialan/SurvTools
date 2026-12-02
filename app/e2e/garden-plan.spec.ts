import { expect, test } from '@playwright/test';

// Huerta: «Cuánto plantar para comer» (pedido del dueño, 2026-12-02): m² por cultivo, total contra los canteros,
// proteínas y sugerencias de la zona.
const PASSWORD = 'prueba-segura-123';

test('cuánto plantar: papa y zapallo para dos personas, más parte, sugerencia y sin canteros', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  await page.goto('/#/garden');
  await page.locator('main').getByRole('link', { name: /Cuánto plantar para comer/ }).click();
  await expect(page.getByTestId('plan-eaters')).toContainText('2 personas');

  // Por defecto: papa y zapallo, 3 meses, la mitad de la comida.
  await expect(page.getByTestId('plan-crop-papa')).toBeVisible();
  await expect(page.getByTestId('plan-crop-zapallo')).toBeVisible();
  const papaM2 = async () => Number((await page.getByTestId('plan-m2-papa').innerText()).split(' ')[0]!.replace(',', '.'));
  const before = await papaM2();
  expect(before).toBeGreaterThan(5);
  await expect(page.getByTestId('plan-beds')).toContainText('Todavía no cargaste canteros');
  await expect(page.getByTestId('plan-protein')).toContainText('%');

  // Una persona más: más m².
  await page.getByTestId('plan-add-eater').click();
  await expect(page.getByTestId('plan-eaters')).toContainText('3 personas');
  expect(await papaM2()).toBeGreaterThan(before);

  // Sugerencias de la zona: se suma la primera y aparece en la lista.
  const sugg = page.getByTestId('plan-suggest');
  await expect(sugg).toBeVisible();
  const add = sugg.getByRole('button', { name: 'Sumar' }).first();
  const id = (await add.getAttribute('data-testid'))!.replace('plan-suggest-', '');
  await add.click();
  await expect(page.getByTestId(`plan-crop-${id}`)).toBeVisible();

  // Se guarda en el dispositivo: al volver sigue igual.
  await page.reload();
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: /Desbloquear/ }).click();
  await page.goto('/#/garden/plan');
  await expect(page.getByTestId(`plan-crop-${id}`)).toBeVisible();
  await expect(page.getByTestId('plan-eaters')).toContainText('3 personas');
});

// Plagas y enfermedades (pedido del dueño, 2026-12-02): desde la ficha del tomate a una plaga y su preparado; buscador.
test('plagas: de la ficha del tomate a una plaga, su preparado y el buscador', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  await page.goto('/#/garden/crops/tomate');
  await page.getByTestId('pests-toggle').click();
  const first = page.getByTestId('crop-pests').getByRole('link').first();
  const name = (await first.innerText()).split('\n')[0]!;
  await first.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(page.getByText('Control sin agroquímicos')).toBeVisible();

  // La lista completa con el buscador sin tildes.
  await page.goto('/#/garden/pests');
  await page.getByTestId('pests-search').fill('pulgon');
  await expect(page.getByTestId('pests-list').getByRole('link')).toHaveCount(1);
  await page.getByTestId('pests-list').getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pulgón');
  await page.getByTestId('remedy-purin-ortiga-toggle').click();
  await expect(page.getByTestId('remedy-purin-ortiga')).toContainText('Preparación');
});
