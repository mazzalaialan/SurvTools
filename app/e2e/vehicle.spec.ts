import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const PASSWORD = 'prueba-segura-123';
/** Metros por grado de latitud (aprox.). */
const M_PER_DEG = 111_195;

/** Bóveda nueva, caminata empezada y el GPS del navegador con la hora del reloj falso. Devuelve cómo moverse (km/h durante tantos segundos). */
async function startWalk(page: Page, context: BrowserContext) {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -34.6, longitude: -58.4, accuracy: 5 });
  await page.clock.install();
  // El navegador pone a cada posición la hora real, no la del reloj falso: se reescribe para que 5 s del reloj sean 5 s entre puntos.
  await page.addInitScript(() => {
    const geo = navigator.geolocation;
    const watch = geo.watchPosition.bind(geo);
    geo.watchPosition = (ok, err, opts) => watch((p) => ok({ coords: p.coords, timestamp: Date.now(), toJSON: () => ({}) } as GeolocationPosition), err, opts);
  });
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();

  await page.goto('/#/training/workouts');
  await page.getByRole('button', { name: 'A pie' }).click();
  await page.getByLabel('Actividad', { exact: true }).selectOption({ label: 'Caminata' });
  await page.getByRole('button', { name: 'Empezar a grabar' }).click();
  await expect(page).toHaveURL(/#\/training\/live$/);
  await page.getByTestId('rec-warn').getByRole('button', { name: 'Entendido' }).click();

  let lat = -34.6;
  let lon = -58.4;
  let sinceTurn = 0;
  /** `turnS`: cada cuánto dobla (un zigzag de ~7 m), para que al guardar la simplificación deje puntos como en una calle de verdad. */
  const go = async (kmh: number, seconds: number, turnS = 0) => {
    for (let s = 0; s < seconds; s += 5) {
      await page.clock.fastForward(5_000);
      lat += ((kmh / 3.6) * 5) / M_PER_DEG;
      sinceTurn += 5;
      if (turnS && sinceTurn >= turnS) {
        lon = lon === -58.4 ? -58.40008 : -58.4;
        sinceTurn = 0;
      }
      await context.setGeolocation({ latitude: lat, longitude: lon, accuracy: 5 });
      await page.waitForTimeout(150);
    }
  };
  return go;
}

// Pendiente 29: grabando una caminata, la persona se sube a un colectivo. En el navegador no hay contador de pasos, así que vale solo la
// velocidad (más de 20 km/h durante 90 s). Se ofrece terminar y recortar: el tramo en colectivo se borra.
test('caminata que sigue en colectivo: avisa, ofrece terminar y recortar, y borra el tramo en vehículo', async ({ page, context }, testInfo) => {
  const go = await startWalk(page, context);
  // Dos minutos caminando (unos 170 m) y dos minutos y medio en colectivo (unos 1,7 km).
  await go(5, 120);
  await expect(page.getByTestId('rec-vehicle-alert')).toHaveCount(0);
  await go(40, 150);
  const alert = page.getByTestId('rec-vehicle-alert');
  await expect(alert).toContainText('Parece que vas en un vehículo desde las');
  await page.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-vehicle-alert.png` });

  await alert.getByTestId('rec-vehicle-finish').click();
  await expect(page.getByTestId('rec-vehicle')).toContainText('Recortar desde las');
  await expect(page.getByTestId('rec-vehicle-cut')).toBeChecked();
  await page.getByTestId('rec-save-btn').click();
  await expect(page).toHaveURL(/#\/training\/workouts\//);
  // Queda solo la caminata: unos 170 m, no los casi 2 km del colectivo.
  await expect(page.getByTestId('w-distance')).toHaveText(/^1[4-9]\d m$/);
});

// Decisión del dueño (2026-12-09): si se bajó del vehículo y siguió caminando, se borra solo el tramo en vehículo y lo de después queda como
// otra sesión.
test('se baja del colectivo y sigue caminando: se borra solo el tramo en vehículo y la segunda caminata queda como otra sesión', async ({ page, context }) => {
  const go = await startWalk(page, context);
  await go(5, 120);
  await go(40, 150);
  const alert = page.getByTestId('rec-vehicle-alert');
  await expect(alert).toContainText('Parece que vas en un vehículo desde las');
  // Se baja y camina tres minutos (unos 250 m; la bajada se confirma con dos minutos a pie, que empiezan a contar cuando la ventana de
  // 30 s de la velocidad ya no tiene colectivo).
  await go(5, 180);
  // Siete minutos sin tocar nada: la app se bloqueó (la grabación sigue). Se desbloquea.
  const unlock = page.getByRole('button', { name: 'Desbloquear' });
  if (await unlock.isVisible().catch(() => false)) {
    await page.getByLabel('Contraseña').fill(PASSWORD);
    await unlock.click();
  }
  await expect(alert).toContainText(/Fuiste en un vehículo de las \d\d:\d\d a las \d\d:\d\d/);
  await alert.getByTestId('rec-vehicle-finish').click();
  await expect(page.getByTestId('rec-vehicle')).toContainText('lo que caminaste después queda como otra sesión');
  await page.getByTestId('rec-save-btn').click();
  await expect(page).toHaveURL(/#\/training\/workouts\//);
  await expect(page.getByTestId('w-distance')).toHaveText(/^1[4-9]\d m$/);
  // La segunda caminata, aparte.
  await page.goto('/#/training/workouts');
  await page.getByTestId('train-row').filter({ hasText: '(2)' }).click();
  await expect(page.getByTestId('w-distance')).toHaveText(/^(1[89]\d|2[0-5]\d) m$/);
});

// Etapa 3: la sesión se guardó sin recortar (el cuadro de terminar lo ofrece sin marcar). En su ficha aparece «Tramo en vehículo» y se recorta
// ahí: se borra el colectivo y lo de después queda como otra sesión.
test('sesión guardada con un colectivo en el medio: la ficha ofrece recortarlo y lo de después queda como otra sesión', async ({ page, context }, testInfo) => {
  const go = await startWalk(page, context);
  await go(5, 120, 20);
  await go(40, 150, 30);
  await go(5, 180, 20);
  const unlock = page.getByRole('button', { name: 'Desbloquear' });
  if (await unlock.isVisible().catch(() => false)) {
    await page.getByLabel('Contraseña').fill(PASSWORD);
    await unlock.click();
  }
  const alert = page.getByTestId('rec-vehicle-alert');
  await expect(alert).toContainText(/Fuiste en un vehículo/);
  await alert.getByTestId('rec-vehicle-finish').click();
  // Se guarda entera: sin el recorte.
  await page.getByTestId('rec-vehicle-cut').uncheck();
  await page.getByTestId('rec-save-btn').click();
  await expect(page).toHaveURL(/#\/training\/workouts\//);
  await expect(page.getByTestId('w-distance')).toHaveText(/^2[,.]\d+ km$/);

  const section = page.getByTestId('w-vehicle');
  await expect(section.getByTestId('w-vehicle-hit')).toContainText(/de las \d\d:\d\d a las \d\d:\d\d/);
  await page.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-vehicle-saved.png`, fullPage: true });
  await section.getByTestId('w-vehicle-cut').click();
  await expect(page.getByTestId('confirm-message')).toContainText('queda como otra sesión');
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('w-vehicle-done')).toContainText('(2)');
  await expect(page.getByTestId('w-distance')).toHaveText(/^1[4-9]\d m$/);
  await expect(section.getByTestId('w-vehicle-hit')).toHaveCount(0);
  await section.getByRole('link', { name: /Abrir/ }).click();
  await expect(page.getByTestId('w-distance')).toHaveText(/^(1[89]\d|2[0-5]\d) m$/);
});

// Etapa 3, recorte a mano (cualquier actividad con GPS): en la ficha se elige desde dónde borrar con el deslizador; pegado al final, la sesión
// termina antes.
test('recorte a mano: se borra el final elegido con el deslizador', async ({ page, context }, testInfo) => {
  const go = await startWalk(page, context);
  await go(5, 240, 20);
  await page.getByTestId('rec-bar').locator('.rec-finish').click();
  await page.getByTestId('rec-save-btn').click();
  await expect(page).toHaveURL(/#\/training\/workouts\//);
  await expect(page.getByTestId('w-distance')).toHaveText(/^(3[3-9]\d|4[0-2]\d) m$/);

  const section = page.getByTestId('w-vehicle');
  await expect(section.getByTestId('w-vehicle-hit')).toHaveCount(0);
  await section.getByTestId('w-cut-manual').click();
  const from = section.getByTestId('w-cut-from');
  const min = Number(await from.getAttribute('min'));
  await from.fill(String(min + 120));
  await expect(section.getByTestId('w-cut-what')).toContainText('hasta el final');
  await section.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-vehicle-manual.png` });
  await section.getByTestId('w-cut-manual-ok').click();
  await expect(page.getByTestId('confirm-message')).toContainText('No se puede deshacer');
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('w-vehicle-done')).toBeVisible();
  await expect(page.getByTestId('w-distance')).toHaveText(/^(1[4-9]\d|2[0-2]\d) m$/);
});
