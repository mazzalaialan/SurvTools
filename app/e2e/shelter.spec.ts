import { expect, test } from '@playwright/test';

// Sección Refugios (pedido del dueño, 2026-12-01): datos dentro de la app (sin paquete), aviso fijo, acceso a la guía de hipotermia,
// refugios con tarp con lo básico y los nudos, el JJ Shelter 2 con el agradecimiento a su autor, la seguridad en la nieve siempre a la
// vista y los créditos dentro de cada refugio.
const PASSWORD = 'prueba-segura-123';

test('refugios: aviso, tarp con nudos, JJ Shelter 2 con su autor, nieve con la seguridad y créditos en cada refugio', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();

  await page.goto('/#/shelter');
  await expect(page.getByTestId('shelter-notice')).toBeVisible();
  await expect(page.getByTestId('shelter-hypothermia')).toHaveAttribute('href', /first-aid\/guides\/hypothermia/);

  // Con tarp: lo básico plegado y los nudos con enlace a su ficha.
  await page.locator('main').getByRole('link', { name: /Con tarp o lona/ }).click();
  await page.getByTestId('shelter-knots').getByRole('button').first().click();
  await expect(page.getByTestId('shelter-knots').getByRole('link').first()).toHaveAttribute('href', /knots\/guide\//);

  // El JJ Shelter 2: pasos y el agradecimiento a su autor con el enlace a la publicación original.
  await page.getByTestId('shelter-tarp-jj-shelter-2').click();
  await expect(page.getByTestId('shelter-steps').locator('li').first()).toBeVisible();
  await expect(page.getByTestId('shelter-author')).toContainText('Gracias');
  await expect(page.getByTestId('shelter-author').getByRole('link')).toHaveAttribute('href', /^https?:\/\//);
  await expect(page.getByTestId('shelter-protection')).toContainText('Viento');
  // Los nudos que usa, con enlace a su ficha de Cabuyería.
  await expect(page.getByTestId('shelter-knots-used').getByRole('link', { name: 'As de guía' })).toHaveAttribute('href', /knots\/guide\/as-de-guia/);

  // En la nieve: la seguridad arriba, antes de los refugios.
  await page.goto('/#/shelter/snow');
  await expect(page.getByTestId('shelter-snow-safety')).toBeVisible();
  await expect(page.getByTestId('shelter-snow').getByRole('link').first()).toBeVisible();
  // En la ficha de un refugio de nieve, los tres puntos críticos también.
  await page.getByTestId('shelter-snow').getByRole('link').first().click();
  await expect(page.getByTestId('shelter-detail-snow-safety')).toContainText('fuego');

  // Los créditos van dentro de cada refugio (sin pantalla de agradecimientos): la tienda Holden acredita a Macpherson.
  await page.goto('/#/shelter/tarp/holden');
  await expect(page.getByTestId('shelter-credits')).toContainText('Macpherson');

  // Anclajes para el refugio (decisión del dueño, 2026-12-02): desde una ficha de nieve, directo a la parte de nieve; la seguridad
  // arriba, el ángulo de la estaca con su dibujo, los cuatro terrenos y los enlaces a Cabuyería.
  await page.goto('/#/shelter/snow');
  await page.getByTestId('shelter-snow').getByRole('link').first().click();
  await page.getByTestId('shelter-anchors-link').first().click();
  await expect(page).toHaveURL(/shelter\/anchors/);
  await expect(page.getByTestId('shelter-anchors-safety')).toContainText('no para sostener personas');
  await expect(page.getByTestId('anchor-svg-stake-angle')).toBeVisible();
  for (const x of ['snow', 'ground', 'rock', 'other']) await expect(page.getByTestId(`shelter-anchors-${x}`)).toBeVisible();
  await expect(page.getByTestId('anchor-svg-snow-deadman')).toBeVisible();
  await expect(page.getByTestId('anchor-svg-rock-tie')).toBeVisible();
  await expect(page.getByTestId('shelter-anchor-nieve-hombre-muerto-palo').getByRole('link', { name: /Cabuyería/ })).toHaveAttribute('href', /knots\/anchors\/hombre-muerto/);

  // En inglés: el contenido traducido, con el aviso de traducción automática pendiente de revisión.
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.goto('/#/shelter');
  await expect(page.getByTestId('shelter-translation')).toContainText('Automatic translation');
});
