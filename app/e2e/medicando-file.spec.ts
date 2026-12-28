import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Fichas de personas con Medicando: el .vikshare versión 2 (lo arma src/modules/share/personFile.test.ts, datos inventados). */
const PASSWORD = 'prueba-segura-123';
const FIXTURE = new URL('./fixtures/medicando-ficha.vikshare', import.meta.url);

async function createVault(page: Page) {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
}

test('ficha de Medicando: se recibe, se ve con sus horarios y «no tiene», y guardarla dos veces no repite contactos', async ({ page }) => {
  await createVault(page);
  await page.goto('/#/settings/share');
  await page.getByTestId('share-file').setInputFiles({ name: 'rosa.vikshare', mimeType: 'application/octet-stream', buffer: readFileSync(FIXTURE) });
  await page.getByLabel('Contraseña que te dijo').fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Abrir' }).click();
  const preview = page.getByTestId('share-preview');
  await expect(preview.getByText('Enviado por Medicando')).toBeVisible();
  await preview.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByTestId('share-done')).toBeVisible();

  await page.goto('/#/first-aid/medical');
  await expect(page.getByTestId('medical-no-allergies')).toHaveText('No tiene alergias conocidas');
  await page.getByRole('link', { name: /Rosa Ejemplo/ }).click();
  const lines = page.getByTestId('med-line');
  await expect(lines).toHaveText([
    'Enalapril 10 mg · 8:00 · 13:00 · 21:00 · hasta el 10/1/2027',
    'Vitamina D 1 gota · lunes y jueves: 9:00',
    'Paracetamol 500 mg · Solo si hace falta',
  ]);
  await expect(page.getByTestId('medical-noAllergies').getByRole('checkbox')).toBeChecked();
  // Un remedio con horas exactas se abre en «Horarios exactos».
  await page.getByRole('button', { name: 'Editar Vitamina D' }).click();
  const vit = page.getByRole('group', { name: 'Medicamento 2' });
  await expect(vit.getByLabel('Cada cuánto')).toHaveValue('times');
  await expect(vit.getByLabel('Hora 1', { exact: true })).toHaveValue('09:00');
  await expect(vit.getByRole('checkbox', { name: 'lunes' })).toBeChecked();
  await expect(vit.getByRole('checkbox', { name: 'jueves' })).toBeChecked();
  await expect(vit.getByRole('checkbox', { name: 'martes' })).not.toBeChecked();

  // Los médicos llegan sin contacto: al guardar se crea uno; al guardar otra vez, no se repite.
  await page.goto('/#/first-aid/contacts');
  await expect(page.getByTestId('ficha-contacts')).toContainText('Dra. Ejemplo');
  for (let i = 0; i < 2; i++) {
    await page.goto('/#/first-aid/medical');
    await page.getByRole('link', { name: /Rosa Ejemplo/ }).click();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Guardado')).toBeVisible();
  }
  await page.goto('/#/first-aid/contacts');
  await expect(page.getByTestId('my-contacts').getByText('Dra. Ejemplo')).toHaveCount(1);
  await expect(page.getByTestId('ficha-contacts')).not.toContainText('Dra. Ejemplo');
  await expect(page.getByTestId('my-contacts').getByText('Cobertura Inventada')).toHaveCount(1);

  // Guardar no perdió nada.
  await page.goto('/#/first-aid/medical');
  await page.getByRole('link', { name: /Rosa Ejemplo/ }).click();
  await expect(lines).toHaveText([
    'Enalapril 10 mg · 8:00 · 13:00 · 21:00 · hasta el 10/1/2027',
    'Vitamina D 1 gota · lunes y jueves: 9:00',
    'Paracetamol 500 mg · Solo si hace falta',
  ]);
  await expect(page.getByTestId('medical-noAllergies').getByRole('checkbox')).toBeChecked();
});

test('formulario: «Horarios exactos» pide una hora; «no tiene» se deshabilita con texto y no lo borra', async ({ page }) => {
  await createVault(page);
  await page.goto('/#/first-aid/medical/new');
  await page.getByLabel('Nombre', { exact: true }).fill('Ana');
  const none = page.getByTestId('medical-noAllergies').getByRole('checkbox');
  await none.check();
  await page.getByLabel('Alergias', { exact: true }).fill('Penicilina');
  await expect(none).not.toBeChecked();
  await expect(none).toBeDisabled();
  await expect(page.getByLabel('Alergias', { exact: true })).toHaveValue('Penicilina');
  await page.getByLabel('Alergias', { exact: true }).fill('');
  await expect(none).toBeEnabled();

  await page.getByRole('button', { name: 'Agregar medicamento' }).click();
  const m = page.getByRole('group', { name: 'Medicamento 1' });
  await m.getByLabel('Medicamento', { exact: true }).fill('Enalapril');
  await m.getByLabel('Cada cuánto').selectOption({ label: 'Horarios exactos' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(m.getByRole('alert')).toHaveText('Poné al menos una hora, o elegí otra frecuencia.');
  await expect(page).toHaveURL(/medical\/new$/);
  await m.getByLabel('Hora 1', { exact: true }).fill('21:00');
  await m.getByRole('button', { name: 'Hora', exact: true }).click();
  await m.getByLabel('Hora 2', { exact: true }).fill('08:00');
  await m.getByRole('checkbox', { name: 'lunes' }).check();
  await m.getByLabel('Hasta (opcional)').fill('2020-01-31');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page).toHaveURL(/medical\/[0-9a-f-]{36}$/);
  // Ya vencido: no se borra, va a «Terminados».
  await expect(page.getByRole('heading', { name: 'Terminados' })).toBeVisible();
  await expect(page.getByTestId('med-line')).toHaveText('Enalapril · lunes: 8:00 · 21:00 · hasta el 31/1/2020');
});

test('mascota: «día por medio a las 8:00 y 20:00» no se pierde al editar y guardar', async ({ page }) => {
  await createVault(page);
  await page.goto('/#/first-aid/medical/new');
  await page.getByLabel('Nombre', { exact: true }).fill('Mora');
  await page.getByRole('button', { name: 'Mascota' }).click();
  await page.getByRole('button', { name: 'Agregar medicamento' }).click();
  const m = page.getByRole('group', { name: 'Medicamento 1' });
  await expect(m.getByLabel('Cada cuánto').locator('option[value="times"]')).toHaveCount(0);
  await m.getByLabel('Medicamento', { exact: true }).fill('Gotas');
  await m.getByLabel('Cada cuánto').selectOption({ label: 'Día por medio' });
  await m.getByLabel('Horarios (si no son parejos)').fill('8, 20');
  await m.getByLabel('Horarios (si no son parejos)').blur();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page).toHaveURL(/medical\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('med-line')).toHaveText('Gotas · Día por medio: 8:00 · 20:00');
  await page.getByLabel('Raza').fill('Mestiza');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Guardado')).toBeVisible();
  await page.goto('/#/first-aid/medical');
  await page.getByRole('link', { name: /Mora/ }).click();
  await expect(page.getByTestId('med-line')).toHaveText('Gotas · Día por medio: 8:00 · 20:00');
});

test('«Compartir esta ficha»: va solo esa, y su contacto de emergencia que es otra ficha llega como texto', async ({ page, browser }, testInfo) => {
  await createVault(page);
  // Juan, con teléfono; Rosa, con Juan como contacto de emergencia.
  await page.goto('/#/first-aid/medical/new');
  await page.getByLabel('Nombre', { exact: true }).fill('Juan');
  await page.getByLabel('Parentesco').fill('Hijo');
  await page.getByLabel('Teléfono', { exact: true }).fill('11 5555-0200');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page).toHaveURL(/medical\/[0-9a-f-]{36}$/);
  await page.goto('/#/first-aid/medical/new');
  await page.getByLabel('Nombre', { exact: true }).fill('Rosa');
  await page.getByRole('button', { name: 'Agregar contacto' }).click();
  await page.getByLabel('Contacto de emergencia 1').selectOption({ label: 'Juan (Hijo)' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page).toHaveURL(/medical\/[0-9a-f-]{36}$/);

  await page.getByTestId('medical-share').click();
  const which = page.getByTestId('share-which-profiles');
  await expect(which.getByRole('checkbox', { name: 'Rosa' })).toBeChecked();
  await expect(which.getByRole('checkbox', { name: 'Juan' })).not.toBeChecked();
  await expect(page.getByLabel('Contactos (policía, vecinos, frecuencias…)')).not.toBeChecked();
  await page.getByLabel('Contraseña del envío').fill('envio-familia');
  await page.getByLabel('Repetir contraseña').fill('envio-familia');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Crear archivo para compartir' }).click();
  const file = testInfo.outputPath('rosa.vikshare');
  await (await downloadPromise).saveAs(file);

  const other = await browser.newContext({ ...testInfo.project.use });
  const ana = await other.newPage();
  await createVault(ana);
  await ana.goto('/#/settings/share');
  await ana.getByTestId('share-file').setInputFiles(file);
  await ana.getByLabel('Contraseña que te dijo').fill('envio-familia');
  await ana.getByRole('button', { name: 'Abrir' }).click();
  const fichas = ana.getByTestId('share-new-profiles');
  await expect(fichas).toContainText('Rosa');
  await expect(fichas).not.toContainText('Juan');
  await ana.getByTestId('share-preview').getByRole('button', { name: 'Guardar' }).click();
  await expect(ana.getByTestId('share-done')).toBeVisible();
  await ana.goto('/#/first-aid/medical');
  await ana.getByRole('link', { name: /Rosa/ }).click();
  await expect(ana.getByLabel('Nombre y teléfono del contacto 1')).toHaveValue('Juan 11 5555-0200');
  await other.close();
});
