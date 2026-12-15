// Rutas en auto: una lista de zonas guardada vieja se renueva al abrir Ajustes, sin esperar a la vez siguiente (se veía solo AMBA).
import { expect, test } from '@playwright/test';
import { openContinent } from './countryPicker';
const SERVER = 'https://valhallarust2.ddns.net';
// También con la misma fecha (pasó en la 0.174.0: la lista de AMBA sola y la de 25 zonas eran las dos del 2026-12-14).
for (const sameDay of [false, true])
test(`rutas en auto: la lista de zonas guardada se renueva con la del servidor${sameDay ? ' (misma fecha)' : ''}`, async ({ page, context }) => {
  let v = 1;
  const day = () => (v === 1 || sameDay ? '2026-12-07' : '2026-12-14');
  const list = () => ({ country: 'AR', osmDate: '2026-12-06', generatedAt: day(), license: 'ODbL', regions: [{ region: 'AMBA', name: 'AMBA', file: 'routes-AR-AMBA.bin', bytes: 10 }, ...(v === 2 ? [{ region: 'AR-Q', name: 'Neuquén', file: 'routes-AR-Q.bin', bytes: 10 }] : [])] });
  await context.route(`${SERVER}/api/data/routes-AR.json`, (r) => r.fulfill({ json: list() }));
  await context.route(`${SERVER}/api/data/index.json`, (r) => r.fulfill({ json: { generatedAt: '2026-12-14', files: { 'routes-AR.json': { date: day(), bytes: 100 } } } }));
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-segura-123');
  await page.getByLabel('Repetir contraseña').fill('prueba-segura-123');
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.goto('/#/settings');
  await openContinent(page);
  await page.getByTestId('country-extras-toggle-AR').click();
  await page.getByTestId('country-routes-toggle-AR').click();
  await expect(page.getByTestId('country-part-AMBA')).toBeVisible();
  await expect(page.getByText('Neuquén', { exact: true })).toHaveCount(0);
  v = 2;
  await page.reload();
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-segura-123');
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await page.goto('/#/settings');
  await openContinent(page);
  await page.getByTestId('country-extras-toggle-AR').click();
  await page.getByTestId('country-routes-toggle-AR').click();
  await expect(page.getByTestId('country-part-AR-Q')).toBeVisible({ timeout: 15_000 });
});
