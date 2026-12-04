import { expect, test } from '@playwright/test';
import { openContinent } from './countryPicker';

const PASSWORD = 'prueba-segura-123';

test('fauna: se baja aparte, mapa por provincia con Entre Ríos judicializada y especies amenazadas en rojo', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  // Portada: solo las fichas de la sección.
  await page.goto('/#/fauna');
  await expect(page.locator('main').getByRole('link', { name: /Caza por provincia/ })).toBeVisible();

  // Fauna es una descarga aparte: la ficha ofrece bajarla.
  await page.locator('main').getByRole('link', { name: /Caza por provincia/ }).click();
  await expect(page.getByTestId('fauna-pack-offer')).toBeVisible();
  await page.getByTestId('fauna-pack-get').click();
  await expect(page.getByTestId('fauna-provinces')).toBeVisible();
  await expect(page.locator('path[data-province="Entre Ríos"]')).toBeVisible();
  // Zoom: el botón + acerca el mapa (cambia el encuadre) y CABA se puede tocar.
  const svg = page.getByTestId('fauna-country-map').locator('svg[role="group"]');
  const before = await svg.getAttribute('viewBox');
  await page.getByTestId('fauna-country-map').getByTestId('zoom-in').click();
  await expect(svg).not.toHaveAttribute('viewBox', before!);

  // Entre Ríos: aviso de judicializada.
  await page.getByTestId('fauna-provinces').getByRole('link', { name: /Entre Ríos/ }).click();
  await expect(page.getByTestId('fauna-warning')).toContainText('judicializada');
  // Mapa por departamentos (plegado cuando hay zonas, debajo del permiso): tocar uno rayado muestra qué dice la norma.
  const deptToggle = page.getByTestId('fauna-dept-map-toggle');
  if ((await deptToggle.getAttribute('aria-expanded')) !== 'true') await deptToggle.click();
  await page.getByTestId('fauna-dept-map').locator('path[data-dept="Diamante"]').click();
  await expect(page.getByTestId('fauna-dept-picked')).toContainText('Se caza solo en una parte');

  // Catamarca: el loro barranquero va como protegido.
  await page.goto('/#/fauna/p/catamarca');
  await expect(page.getByTestId('fauna-protected-species').first()).toContainText('no se caza');

  // Especies: el pecarí (amenazado) en rojo, con «caza no permitida».
  await page.goto('/#/fauna/species');
  // En «Todas», cada grupo empieza cerrado: se abre el de mamíferos.
  await expect(page.locator('.fish-card', { hasText: 'Pecarí de collar' })).toBeHidden();
  await page.getByTestId('fauna-group-mammal-toggle').click();
  const pecari = page.locator('.fish-card[data-threatened]', { hasText: 'Pecarí de collar' });
  await expect(pecari).toContainText('caza no permitida');
  await pecari.click();
  await expect(page.getByTestId('fauna-threatened')).toBeVisible();
  // Dónde se encuentra: plegado; al abrirlo, el mapa con los departamentos donde hay registros.
  await page.getByTestId('fauna-range-toggle').click();
  await expect(page.getByTestId('fauna-range').locator('path[data-level="3"], path[data-level="2"], path[data-level="1"]').first()).toBeVisible();

  // Protegidas: el yaguareté (no se caza en ningún lado) aparece en rojo con el filtro.
  await page.goto('/#/fauna/species');
  await page.getByTestId('fauna-kind-banned').click();
  await expect(page.locator('.fish-card[data-threatened]', { hasText: 'Yaguareté' })).toBeVisible();
  await expect(page.locator('.fish-card', { hasText: 'Jabalí' })).toHaveCount(0);

  // Venenosas: la yarará grande, con su marca y qué hacer ante una mordedura.
  await page.getByTestId('fauna-kind-venomous').click();
  await page.locator('.fish-card', { hasText: 'Yarará grande' }).click();
  await expect(page.getByTestId('fauna-bite')).toContainText('Si te muerde');

  // Insectos y arácnidos: la vinchuca con la enfermedad que transmite.
  await page.goto('/#/fauna/species/vinchuca');
  await expect(page.getByTestId('fauna-vector')).toContainText('Chagas');
});

test('fauna en mi zona: con el GPS en Tucumán marca el departamento y lista primero las peligrosas', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -26.83, longitude: -65.2 });
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();
  await page.goto('/#/fauna/zone');
  await page.getByTestId('fauna-pack-get').click();
  await expect(page.getByTestId('fauna-zone-select')).toHaveValue('Capital');
  await expect(page.getByTestId('fauna-zone-summary')).toContainText('venenosas');
  await expect(page.getByRole('heading', { name: 'Peligrosas' })).toBeVisible();
  // Fauna común: el cuis tiene su ficha (con su mapa de registros).
  await page.goto('/#/fauna/species/cuis-campestre');
  await expect(page.getByRole('heading', { name: /Cuis/ })).toBeVisible();
});

test.describe('fauna en Chile', () => {
  test.use({ geolocation: { latitude: -33.45, longitude: -70.66 }, permissions: ['geolocation'] });
  test('regiones y provincias: mapa del país sin islas lejanas, textos de Chile y Fauna en mi zona', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Repetir contraseña').fill(PASSWORD);
    await page.getByRole('button', { name: 'Crear bóveda' }).click();
    await page.getByLabel('Ya la anoté en un lugar seguro').check();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();
    await page.goto('/#/settings');
    await openContinent(page);
    await page.getByTestId('country-pack-CL').getByRole('button', { name: 'Chile', exact: true }).click();

    // En Chile la caza va por región (1.er nivel) y provincia (2.º).
    await page.goto('/#/fauna');
    await page.locator('main').getByRole('link', { name: /Caza por región/ }).click();
    await page.getByTestId('fauna-pack-get').click();
    await expect(page.getByTestId('fauna-provinces')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('fauna-notice')).toContainText('SAG');
    await expect(page.locator('path[data-province="Maule"]')).toBeVisible();
    await expect(page.getByText('Ese lugar está en la provincia de Santiago')).toBeVisible();

    // Valparaíso: el mapa por provincias (Pascua y Juan Fernández quedan fuera del dibujo, pero se pueden elegir en la lista).
    await page.goto('/#/fauna/p/valparaiso');
    const deptToggle = page.getByTestId('fauna-dept-map-toggle');
    if ((await deptToggle.getAttribute('aria-expanded')) !== 'true') await deptToggle.click();
    await page.getByTestId('fauna-dept-map').locator('path[data-dept="Quillota"]').click();
    await expect(page.getByTestId('fauna-dept-picked')).toContainText('Se caza en toda la provincia');
    await expect(page.getByTestId('fauna-dept-select').locator('option', { hasText: 'Isla de Pascua' })).toHaveCount(1);

    // Ficha: registros por provincia.
    await page.goto('/#/fauna/species/puma');
    await page.getByTestId('fauna-range-toggle').click();
    await expect(page.getByTestId('fauna-range')).toContainText('provincias');

    // Fauna en mi zona: provincia de Santiago con sus peligrosas.
    await page.goto('/#/fauna/zone');
    await expect(page.getByTestId('fauna-zone-map')).toContainText('Provincia de Santiago');
    await expect(page.getByTestId('fauna-zone-danger')).toBeVisible();

    // Trampas: el aviso y la ley de Chile (el reglamento prohíbe las trampas), no la ley argentina.
    await page.goto('/#/fauna/traps');
    await expect(page.getByTestId('traps-notice')).toContainText('Chile');
    await page.getByTestId('traps-law-toggle').click();
    await expect(page.getByTestId('traps-law')).toContainText('art. 25');
    await expect(page.getByTestId('traps-law')).not.toContainText('22.421');
    // La vizcacha está protegida en Chile: las trampas no la nombran como presa.
    await expect(page.getByTestId('trap-lazo-cueva')).toContainText('Conejos');
    await expect(page.getByTestId('traps-list')).not.toContainText(/vizcacha/i);
  });
});
