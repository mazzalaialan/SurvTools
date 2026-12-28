import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'prueba-segura-123';
const EXAMPLE = new URL('../../docs/ejemplos/mascotas-ejemplo.json', import.meta.url);

async function createVault(page: Page) {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
}

async function receive(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('/#/settings/share');
  await page.getByTestId('share-file').setInputFiles(file);
  // Archivo de mascotas: sin contraseña.
  await expect(page.getByTestId('share-pets-file')).toBeVisible();
  await expect(page.getByLabel('Contraseña que te dijo')).toHaveCount(0);
  await page.getByRole('button', { name: 'Abrir' }).click();
  return page.getByTestId('share-preview');
}

test('archivo de mascotas: se recibe sin contraseña, se exporta y recibirlo de nuevo no duplica', async ({ page }, testInfo) => {
  await createVault(page);
  const preview = await receive(page, { name: 'mascotas-2026-12-27.json', mimeType: 'application/json', buffer: readFileSync(EXAMPLE) });
  await expect(preview.getByText('Enviado por VikArg')).toBeVisible();
  await expect(preview.getByTestId('share-new-profiles')).toContainText('Mora');
  await expect(preview.getByTestId('share-pets-notes')).toHaveCount(0);
  await preview.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByTestId('share-done')).toBeVisible();

  // Las fallecidas, aparte y sin avisos de cuidados.
  await page.goto('/#/first-aid/medical');
  await expect(page.getByRole('link', { name: /Mora/ })).toBeVisible();
  const deceased = page.getByTestId('medical-deceased');
  await expect(deceased.getByRole('heading', { name: 'Mascotas fallecidas' })).toBeVisible();
  await expect(deceased.getByRole('link', { name: /Tambor/ })).toContainText('Falleció el 15/8/2026');
  await expect(deceased.getByTestId('pet-care-line')).toHaveCount(0);

  // La ficha: nacimiento aproximado, historial, pesos y la medicación terminada aparte.
  await page.getByRole('link', { name: /Mora/ }).click();
  await expect(page.getByLabel('Qué se sabe del nacimiento')).toHaveValue('month');
  const history = page.getByTestId('pet-history');
  await expect(history.getByTestId('pet-history-line')).toContainText(['Baño medicado', 'Control anual', 'Antirrábica']);
  await expect(history.getByTestId('pet-weight-line')).toHaveText(['1/6/2026 · 11,8 kg']);
  // La «última» con su detalle va junto a su cuidado, una sola vez (no repetida en el historial).
  await expect(page.getByTestId('pet-care-rabies').getByTestId('pet-care-detail')).toHaveText('10:30 · Veterinaria Inventada · Lote 123');
  await expect(page.getByTestId('pet-care-species').getByTestId('pet-care-detail')).toHaveText('Séxtuple');
  await expect(history.getByTestId('pet-history-line').filter({ hasText: 'Lote 123' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Terminados' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('mascota-historial.png'), fullPage: true });

  // Exportar con los estudios: el archivo trae las tres, con sus estudios y sin contraseña.
  await page.goto('/#/settings/share#pets');
  const exp = page.getByTestId('pets-export');
  await expect(exp.getByText('El archivo no tiene contraseña')).toBeVisible();
  await exp.getByTestId('pets-export-studies').check();
  const downloadPromise = page.waitForEvent('download');
  await exp.getByTestId('pets-export-button').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^mascotas-\d{4}-\d{2}-\d{2}\.json$/);
  const path = testInfo.outputPath('mascotas.json');
  await download.saveAs(path);
  const file = JSON.parse(readFileSync(path, 'utf8'));
  expect(file).toMatchObject({ format: 'mascotas', version: 1, app: 'vikarg' });
  expect(file.pets.map((p: { name: string }) => p.name).sort()).toEqual(['Mora', 'Pirata', 'Tambor']);
  expect(file.pets.find((p: { name: string }) => p.name === 'Mora').studies).toHaveLength(3);

  // Recibir lo exportado en la misma bóveda: no hay nada nuevo.
  const again = await receive(page, { name: 'mascotas.json', mimeType: 'application/json', buffer: readFileSync(path) });
  await expect(again.getByRole('button', { name: 'No hay nada nuevo' })).toBeDisabled();
});

test('archivo de mascotas de una versión más nueva: no se importa y pide actualizar', async ({ page }) => {
  await createVault(page);
  await page.goto('/#/settings/share');
  await page.getByTestId('share-file').setInputFiles({ name: 'mascotas.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"mascotas","version":2,"pets":[]}') });
  await page.getByRole('button', { name: 'Abrir' }).click();
  await expect(page.getByRole('alert')).toHaveText('El archivo es de una versión más nueva del formato: actualizá la app para importarlo.');
});
