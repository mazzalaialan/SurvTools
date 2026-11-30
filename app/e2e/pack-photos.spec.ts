import { expect, test } from '@playwright/test';

// Fotos con su paquete (pedido del dueño, 2026-11-30): sin Wi-Fi seguro (en las pruebas la conexión es «desconocida»), si a un paquete
// bajado le faltan fotos o cambió alguna, se pregunta arriba de la app y se baja solo lo que falta.
const PASSWORD = 'prueba-segura-123';

test('fotos nuevas de un paquete bajado: aviso con el peso y se baja solo la que falta', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  await page.goto('/#/plants');
  await page.getByTestId('plants-pack-get').click();
  await expect(page.getByTestId('plants-notice')).toBeVisible({ timeout: 30_000 }); // baja también las fotos (unos 20 MB)

  // Simula una actualización de la app con una foto nueva: el teléfono «no la tiene».
  const missing = await page.evaluate(async () => {
    const cache = await caches.open('vikarg-photos');
    const key = (await cache.keys()).find((r) => r.url.endsWith('/plants/.fotos-guardadas.json'))!;
    const list = (await (await cache.match(key))!.json()) as Record<string, [string, number]>;
    const name = Object.keys(list).find((n) => n.startsWith('ricino'))!;
    delete list[name];
    await cache.put(key, new Response(JSON.stringify(list)));
    await cache.delete(key.url.replace('.fotos-guardadas.json', name));
    return name;
  });

  await page.reload();
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  const ask = page.getByTestId('photos-update-ask');
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('Plantas silvestres');
  await expect(ask).toContainText(/KB/);
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.getByTestId('photos-update-yes').click();
  await expect(ask).toHaveCount(0);
  // Bajó esa foto sola, no el ZIP entero.
  expect(asked.some((u) => u.endsWith(`/plants/${missing}`))).toBe(true);
  expect(asked.some((u) => u.endsWith('-fotos.zip'))).toBe(false);
  expect(await page.evaluate(async (n) => !!(await (await caches.open('vikarg-photos')).keys()).find((r) => r.url.endsWith(`/plants/${n}`)), missing)).toBe(true);
});
