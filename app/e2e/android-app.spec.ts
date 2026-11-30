import { expect, test, type Page } from '@playwright/test';

// Recomendación de la app para Android: solo en el navegador de un teléfono Android (pedido del dueño, 2026-11-30).
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; moto g) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

async function enter(page: Page) {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-segura-123');
  await page.getByLabel('Repetir contraseña').fill('prueba-segura-123');
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();
}

test.describe('en el navegador de un Android', () => {
  test.use({ userAgent: ANDROID_UA, viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });
  test('recomienda la APK de esta versión, se puede descartar y queda la línea en Recorridos', async ({ page }) => {
    await enter(page);
    const card = page.getByTestId('android-app-card');
    await expect(card).toBeVisible();
    await expect(page.getByTestId('android-app-get')).toHaveAttribute('href', /\/releases\/download\/v[\d.]+\/VikArg-[\d.]+\.apk$/);
    await page.getByTestId('android-app-dismiss').click();
    await expect(card).toHaveCount(0);
    // Después de recargar sigue descartada (se guarda en Ajustes).
    await page.reload();
    await page.getByLabel('Contraseña', { exact: true }).fill('prueba-segura-123');
    await page.getByRole('button', { name: 'Desbloquear' }).click();
    await expect(page.getByTestId('quick-actions')).toBeVisible();
    await expect(page.getByTestId('android-app-card')).toHaveCount(0);
    await page.goto('/#/orientation/tracks');
    await expect(page.getByTestId('android-app-line')).toBeVisible();
  });
});

test('en la computadora no aparece', async ({ page }) => {
  await enter(page);
  await expect(page.getByTestId('quick-actions')).toBeVisible();
  await expect(page.getByTestId('android-app-card')).toHaveCount(0);
});
