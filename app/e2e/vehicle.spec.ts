import { expect, test } from '@playwright/test';

const PASSWORD = 'prueba-segura-123';
/** Metros por grado de latitud (aprox.). */
const M_PER_DEG = 111_195;

// Pendiente 29: grabando una caminata, la persona se sube a un colectivo. En el navegador no hay contador de pasos, así que vale solo la
// velocidad (más de 20 km/h durante 90 s). Se ofrece terminar y recortar: el tramo en colectivo se borra.
test('caminata que sigue en colectivo: avisa, ofrece terminar y recortar, y borra el tramo en vehículo', async ({ page, context }, testInfo) => {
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
  const go = async (kmh: number, seconds: number) => {
    for (let s = 0; s < seconds; s += 5) {
      await page.clock.fastForward(5_000);
      lat += ((kmh / 3.6) * 5) / M_PER_DEG;
      await context.setGeolocation({ latitude: lat, longitude: -58.4, accuracy: 5 });
      await page.waitForTimeout(150);
    }
  };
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
