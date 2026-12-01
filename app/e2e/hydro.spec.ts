import { expect, test } from '@playwright/test';

// Hidroponía y acuaponía (pedido del dueño, 2026-11-30): asistente, sistema con macetines, plantar, anotar una medición fuera de rango y
// ver que avisa, calculadora, plan de corte de luz, diagnóstico y fichas.
const PASSWORD = 'prueba-segura-123';

test('hidroponía: asistente sin luz, Kratky con lechuga, medición fuera de rango, calculadora, diagnóstico y fichas', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  await page.goto('/#/garden');
  await page.locator('main').getByRole('link', { name: /Hidroponía y acuaponía/ }).click();
  await expect(page.getByTestId('hydro-notice')).toBeVisible();

  // Asistente: sin luz eléctrica no aparece ningún sistema con bomba; se crea un Kratky.
  await page.getByTestId('hydro-wizard-link').click();
  await page.getByRole('button', { name: 'No', exact: true }).first().click();
  const result = page.getByTestId('hydro-wizard-result');
  await expect(result).toContainText('Kratky');
  await expect(result).not.toContainText(/NFT/);
  await page.getByTestId('hydro-wizard-create-kratky').click();

  // Sistema: 8 macetines; se plantan 2 de lechuga.
  await expect(page.getByTestId('hydro-grid')).toBeVisible();
  await page.getByTestId('hydro-slot-0').click();
  await page.getByTestId('hydro-slot-1').click();
  await page.locator('#hydro-crop').selectOption('lechuga');
  await page.getByTestId('hydro-plant-save').click();
  await expect(page.getByTestId('hydro-plantings')).toContainText('Lechuga');

  // Medición con pH alto: queda marcada fuera de rango (lechuga: 5,5 a 6,5).
  await page.getByTestId('hydro-log-ph').fill('7,4');
  await page.getByTestId('hydro-log-ec').fill('1,5');
  await page.getByTestId('hydro-log-waterC').fill('20');
  await page.getByTestId('hydro-log-save').click();
  await expect(page.getByTestId('hydro-log')).toContainText('pH 7.4');
  await expect(page.getByTestId('hydro-fix-ph')).toContainText('pH alto');

  // Calculadora: la dosis cambia con los litros.
  await page.getByTestId('hydro-calc').getByRole('button').first().click();
  await page.getByTestId('hydro-calc-liters').fill('10');
  await expect(page.getByTestId('hydro-calc-result')).toBeVisible();

  // Portada: el sistema con su resumen; diagnóstico y fichas.
  await page.goto('/#/garden/hydro');
  await expect(page.getByTestId('hydro-systems')).toContainText('2 de 8 macetines');
  await expect(page.getByTestId('hydro-systems')).toContainText('fuera de rango');
  await page.getByTestId('hydro-diagnosis-link').click();
  await expect(page.getByTestId('hydro-diagnosis').locator('li').first()).toBeVisible();
  await page.goto('/#/garden/hydro/guides');
  await expect(page.getByTestId('hydro-mistakes')).toBeVisible();
  await expect(page.getByTestId('hydro-guide-sin-medidores')).toBeVisible();

  // En portugués: el contenido traducido, con el aviso de traducción automática pendiente de revisión.
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Português', exact: true }).click();
  await page.goto('/#/garden/hydro/systems');
  await expect(page.getByTestId('hydro-translation')).toContainText('Tradução automática');
  await expect(page.getByTestId('hydro-info-kratky')).toContainText(/sem/i);
});
