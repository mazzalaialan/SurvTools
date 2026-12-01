import { expect, test } from '@playwright/test';

// Trampas de supervivencia, dentro de Fauna (pedido del dueño, 2026-11-30): datos dentro de la app (sin paquete), aviso fijo de que solo
// es para una emergencia real, la ley a la vista y cada trampa paso a paso con sus cuidados.
const PASSWORD = 'prueba-segura-123';

test('trampas: desde Fauna, aviso y ley, una trampa con pasos y cuidados, y salud (hantavirus)', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  await page.goto('/#/fauna');
  await page.locator('main').getByRole('link', { name: /Trampas de supervivencia/ }).click();
  await expect(page.getByTestId('traps-notice')).toBeVisible();
  await expect(page.getByTestId('traps-law')).toBeVisible();
  await page.getByTestId('trap-lazo-sendero').click();
  await expect(page.getByTestId('trap-steps').locator('li').first()).toBeVisible();
  await expect(page.getByTestId('traps-notice')).toBeVisible();

  await page.goto('/#/fauna/traps');
  await page.getByTestId('traps-health').getByRole('button').first().click();
  await expect(page.getByTestId('traps-health')).toContainText(/hantavirus/i);

  // En inglés: el contenido traducido, con el aviso de traducción automática pendiente de revisión.
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.goto('/#/fauna/traps');
  await expect(page.getByTestId('traps-translation')).toContainText('Automatic translation');
  await expect(page.getByTestId('traps-list')).toContainText(/snare/i);
});
