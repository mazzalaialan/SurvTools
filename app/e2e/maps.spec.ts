import sharp from 'sharp';
import { expect, test, type Page } from '@playwright/test';
import { waitForServiceWorker } from './serviceWorker';
import { openContinent } from './countryPicker';
import { fakeSpeech, spokenLines } from './fakeSpeech';
import { encode } from '../src/modules/maps/routing/testGraph';

// La copia propia de Open-Meteo del servidor no entra en las pruebas: 404 = «no está ahí», y la app pasa al servicio simulado de abajo.
test.beforeEach(async ({ context }) => {
  await context.route(/\/api\/om\//, (route) => route.fulfill({ status: 404, json: { error: 'sin copia propia' } }));
});

const PASSWORD = 'prueba-segura-123';
const SERVER = 'https://valhallarust2.ddns.net';

// Ventana más chica: el mapa se dibuja sin placa de video y menos píxeles es bastante más rápido.
test.use({ geolocation: { latitude: -34.6037, longitude: -58.3816 }, permissions: ['geolocation'], viewport: { width: 960, height: 640 } });

async function mockMaps(page: Page) {
  // Elevación plana (Terrarium: 0 m = R128 G0 B0).
  const dem = await sharp({ create: { width: 256, height: 256, channels: 3, background: { r: 128, g: 0, b: 0 } } }).png().toBuffer();
  const ctx = page.context();
  await ctx.route('https://tiles.openfreemap.org/planet', (route) => route.fulfill({ json: { tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'] } }));
  // Teselas vacías (válidas para MapLibre) y letras vacías: lo que se prueba es la descarga y el uso sin conexión.
  await ctx.route('https://tiles.openfreemap.org/planet/test/**', (route) => route.fulfill({ body: Buffer.alloc(0), contentType: 'application/x-protobuf' }));
  await ctx.route('https://tiles.openfreemap.org/fonts/**', (route) => route.fulfill({ body: Buffer.alloc(0), contentType: 'application/x-protobuf' }));
  await ctx.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => route.fulfill({ body: dem, contentType: 'image/png' }));
  // El servidor propio que viene cargado, sin mapas (cada prueba lo cambia si hace falta).
  await ctx.route(`${SERVER}/api/maps**`, (route) => route.fulfill({ status: 404, json: { error: 'not_found' } }));
  // Isoterma de 0 °C (para la línea de nieve de la capa de avalanchas) y viento del oeste con nieve, por hora.
  await ctx.route('https://api.open-meteo.com/v1/forecast**', (route) => {
    const H = 3_600_000;
    // La del lugar: de 7 días atrás a 2 adelante. La de la zona (14 días): una vieja, ya vencida, para probar sin isoterma.
    const live = !route.request().url().includes('forecast_days=14');
    const first = live ? Math.floor(Date.now() / H) * H - 7 * 24 * H : Date.UTC(2026, 0, 1);
    const n = live ? 9 * 24 : 4;
    const time = Array.from({ length: n }, (_, i) => new Date(first + i * H).toISOString().slice(0, 16));
    // Lo más bajo de los últimos 3 días: 1380 m (hace un día); hace 5 días, 900 m (no entra en la línea de nieve).
    const freezing = time.map((_, i) => (live && i === 6 * 24 ? 1380 : live && i === 2 * 24 ? 900 : i % 7 === 3 ? null : 2250));
    route.fulfill({
      json: {
        hourly: {
          time,
          freezing_level_height: freezing,
          wind_direction_700hPa: time.map((_, i) => 265 + (i % 3) * 5),
          wind_speed_700hPa: time.map(() => 15),
          snowfall: time.map((_, i) => (i < 6 ? 1 : 0)),
        },
      },
    });
  });
  // Histórico: con nieve, el viento suele venir del sudoeste.
  await ctx.route('https://archive-api.open-meteo.com/v1/archive**', (route) => {
    const days = 20;
    route.fulfill({
      json: {
        daily: {
          time: Array.from({ length: days }, (_, i) => `2025-07-${String(i + 1).padStart(2, '0')}`),
          wind_direction_10m_dominant: Array.from({ length: days }, () => 225),
          wind_speed_10m_max: Array.from({ length: days }, () => 9),
          snowfall_sum: Array.from({ length: days }, () => 2),
        },
      },
    });
  });
}

const cacheKeys = (page: Page) =>
  page.evaluate(async () => {
    const cache = await caches.open('vikarg-maps');
    return (await cache.keys()).map((r) => r.url);
  });

test('mapas offline: descargar una zona, verla sin conexión y borrarla', async ({ page, context }, testInfo) => {
  // Descarga, capas y uso sin conexión: en esta máquina (sin GPU) puede pasar del minuto.
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();

  await page.goto('/#/orientation');
  await page.getByRole('link', { name: /Mapas offline/ }).click();
  await expect(page.getByTestId('offline-map').locator('canvas')).toBeVisible();
  // El mapa ocupa su lugar (MapLibre cambia el posicionamiento del contenedor) y tiene los controles.
  expect((await page.getByTestId('offline-map').locator('canvas').boundingBox())!.height).toBeGreaterThan(250);
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  // Va solo a la ubicación del GPS.
  await expect(page.getByTestId('map-center')).toHaveText(/^Centro: 34°36′\d+(\.\d+)?″ S 58°22′\d+(\.\d+)?″ O · zoom 12$/, { timeout: 15_000 });
  await expect(page.getByText('Todavía no descargaste ninguna zona.')).toBeVisible();

  // Descargar 2 km a la redonda, con todo el detalle.
  await page.getByRole('button', { name: 'Descargar una zona' }).click();
  await page.getByLabel('Nombre').fill('Casa');
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '2 km' });
  await expect(page.getByTestId('zone-estimate')).toHaveText(/^Unas \d+ teselas, ~[\d,]+ MB/);
  // 50 km con todo el detalle supera lo que permite el servicio.
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '50 km' });
  await expect(page.getByTestId('zone-estimate')).toContainText('Es demasiado para bajar de los servidores públicos');
  await expect(page.getByRole('button', { name: 'Descargar', exact: true })).toBeDisabled();
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '2 km' });
  await page.getByRole('button', { name: 'Descargar', exact: true }).click();
  await expect(page.getByTestId('zone-message')).toHaveText(/^Listo: "Casa" quedó disponible sin conexión/, { timeout: 30_000 });
  await expect(page.getByTestId('zone-list')).toContainText('Casa');
  await expect(page.getByTestId('zone-list')).toContainText('2 km de radio');

  // Zona que vino de un backup (el backup no guarda los mapas): sin teselas, se ofrece volver a bajarla con el mismo nombre.
  await page.evaluate(() => caches.delete('vikarg-maps'));
  await page.reload();
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('zone-list')).toContainText('No está en este dispositivo');
  await expect(page.getByRole('button', { name: 'Editar Casa' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Volver a bajar la zona Casa' }).click();
  await expect(page.getByTestId('zone-message')).toHaveText(/^Listo: "Casa" quedó disponible sin conexión/, { timeout: 30_000 });
  await expect(page.getByTestId('zone-list')).toContainText('2 km de radio');
  await expect(page.getByRole('button', { name: 'Editar Casa' })).toBeVisible();

  // Armar otra zona encima de la ya bajada: avisa que eso ya lo tiene.
  await page.getByRole('button', { name: 'Descargar una zona' }).click();
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '2 km' });
  await expect(page.getByTestId('zone-overlap')).toContainText('ya está descargada casi entera');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  // Agrandar la zona ya bajada (solo baja lo que falta) y volver a achicarla (borra lo que queda afuera).
  const before = (await cacheKeys(page)).length;
  await page.getByRole('button', { name: 'Editar Casa' }).click();
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '5 km' });
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByTestId('zone-message')).toContainText('«Casa» actualizada', { timeout: 30_000 });
  await expect(page.getByTestId('zone-list')).toContainText('5 km de radio');
  expect((await cacheKeys(page)).length).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Editar Casa' }).click();
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '2 km' });
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByTestId('zone-list')).toContainText('2 km de radio', { timeout: 30_000 });
  expect((await cacheKeys(page)).length).toBe(before);

  const keys = await cacheKeys(page);
  expect(keys.some((k) => k.startsWith('https://vikarg.local/tiles/14/'))).toBe(true);
  expect(keys.some((k) => k.includes('/elevation-tiles-prod/terrarium/12/'))).toBe(true);
  expect(keys.some((k) => k.includes('/fonts/Noto%20Sans%20Regular/0-255.pbf'))).toBe(true);
  await page.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-18-maps.png`, fullPage: true });

  // Capas: quedan guardadas.
  await page.getByRole('button', { name: 'Curvas de nivel' }).click();
  await expect(page.getByRole('button', { name: 'Curvas de nivel' })).toHaveAttribute('aria-pressed', 'false');

  // Riesgo de avalancha: con los colores del inclinómetro, solo por encima de la línea de nieve.
  const avalanche = page.getByRole('button', { name: 'Riesgo de avalancha' });
  await expect(avalanche).toHaveAttribute('aria-pressed', 'false');
  // Sin datos de isoterma (la consulta falla): se usa la altura que elija el usuario.
  const failing = (route: import('@playwright/test').Route) => route.fulfill({ status: 503, body: '' });
  await page.route('https://api.open-meteo.com/v1/forecast**', failing);
  await avalanche.click();
  await expect(page.getByTestId('snowline-status')).toHaveText(/^Sin datos de isoterma para esta zona.*se pinta desde los 1500 m que elegiste/);
  // Sin datos de viento (la zona tiene el habitual: del sudoeste, sotavento al noreste).
  await expect(page.getByTestId('wind-recent')).toHaveText('Últimos 7 días: sin datos de viento.');
  await expect(page.getByTestId('wind-usual')).toHaveText(/^Habitual: cuando nieva en “Casa”, el viento suele venir del SO .*las laderas que miran al NE/);
  await page.getByLabel('Sin datos de isoterma, hay nieve desde (m)').fill('1800');
  await expect(page.getByTestId('snowline-status')).toContainText('se pinta desde los 1800 m que elegiste');
  // Con datos otra vez, manda la isoterma.
  await page.unroute('https://api.open-meteo.com/v1/forecast**', failing);
  await avalanche.click();
  await avalanche.click();
  const legend = page.getByTestId('slope-legend');
  await expect(legend).toContainText('menos de 25°');
  await expect(legend).toContainText('30° a 45°');
  await expect(legend).toContainText('45° a 55°');
  await expect(legend).toContainText('más de 55°');
  await expect(legend).toContainText('Cargada por viento en los últimos 7 días');
  await expect(legend).toContainText('Sotavento habitual');
  // Viento del oeste con nieve en los últimos días (laderas al este) y, aparte, el habitual de la zona (al noreste).
  await expect(page.getByTestId('wind-recent')).toHaveText(/^Últimos 7 días: el viento del O cargó nieve en las laderas que miran al E/);
  await expect(page.getByTestId('wind-usual')).toContainText('las laderas que miran al NE');
  // Es una subopción: se apaga sin apagar el riesgo de avalancha.
  await page.getByLabel('Marcar las laderas cargadas por viento').uncheck();
  await expect(page.getByTestId('wind-recent')).toHaveCount(0);
  await expect(legend).not.toContainText('Sotavento habitual');
  await expect(legend).toContainText('30° a 45°');
  await page.getByLabel('Marcar las laderas cargadas por viento').check();
  await expect(page.getByTestId('wind-recent')).toBeVisible();
  // Posibles cornisas en violeta: prendidas de entrada, se apagan aparte.
  await expect(page.getByTestId('cornice-legend')).toContainText('Posibles cornisas');
  await page.getByTestId('cornice-toggle').uncheck();
  await expect(page.getByTestId('cornice-legend')).toHaveCount(0);
  await expect(legend).toContainText('30° a 45°');
  await page.getByTestId('cornice-toggle').check();
  await expect(page.getByTestId('cornice-legend')).toBeVisible();
  await expect(page.getByTestId('snowline-status')).toHaveText(/^Se pinta desde los 1100 m: la isoterma de 0 °C más baja de los últimos días en esta zona \(1380 m, Open-Meteo/);
  await page.getByLabel('Poner la línea de nieve a mano').check();
  await page.getByLabel('Hay nieve desde (m)').fill('2500');
  await expect(page.getByTestId('snowline-status')).toHaveText('Se pinta desde los 2500 m (línea de nieve puesta a mano).');
  await page.getByLabel('Poner la línea de nieve a mano').uncheck();
  await expect(page.getByTestId('snowline-status')).toContainText("1100 m");

  // Sin conexión: la zona sigue en el dispositivo y el mapa se dibuja.
  await context.setOffline(true);
  await page.goto('/#/orientation');
  await page.goto('/#/orientation/maps');
  await expect(page.getByText('Sin conexión: se ven las zonas descargadas')).toBeVisible();
  await expect(page.getByTestId('offline-map').locator('canvas')).toBeVisible();
  await expect(page.getByTestId('zone-list')).toContainText('2 km de radio');
  await expect(page.getByRole('button', { name: 'Descargar una zona' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Curvas de nivel' })).toHaveAttribute('aria-pressed', 'false');
  // La línea de nieve guardada sirve sin conexión.
  await expect(page.getByTestId('snowline-status')).toContainText("1100 m");
  await context.setOffline(false);

  // Borrar: se libera el espacio.
  await page.getByRole('button', { name: 'Borrar Casa' }).click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByText('Todavía no descargaste ninguna zona.')).toBeVisible();
  expect((await cacheKeys(page)).filter((k) => k.startsWith('https://vikarg.local/tiles/'))).toHaveLength(0);
});

test('mapa en 3D o plano, y la vista siguiéndome o libre', async ({ page, context }) => {
  // Sin GPU (como en el servidor de pruebas), el 3D se dibuja por software: pasa del minuto.
  test.setTimeout(180_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();

  await page.goto('/#/orientation/maps');
  const map = page.getByTestId('offline-map');
  await expect(page.getByTestId('map-center')).toContainText('zoom 12', { timeout: 15_000 });

  // Arranca plano; en 3D se inclina con relieve, y queda guardado.
  const threeD = page.getByRole('button', { name: 'Mapa en 3D' });
  await expect(threeD).toHaveAttribute('aria-pressed', 'false');
  await expect(threeD).toHaveText('2D');
  await threeD.click();
  await expect(threeD).toHaveText('3D');
  await expect(map).toHaveAttribute('data-pitch', '60');
  await expect(map).toHaveAttribute('data-terrain', 'on');
  await page.goto('/#/orientation');
  await page.goto('/#/orientation/maps');
  await expect(page.getByRole('button', { name: 'Mapa en 3D' })).toHaveAttribute('aria-pressed', 'true');

  // De vuelta a plano. (Lo que sigue, en 2D: sin GPU, el relieve en 3D se dibuja por software y traba la página.)
  await page.getByRole('button', { name: 'Mapa en 3D' }).click();
  await expect(map).toHaveAttribute('data-pitch', '0');
  await expect(map).toHaveAttribute('data-terrain', 'off');

  // Siguiéndome: el mapa va adonde voy.
  const follow = page.getByRole('button', { name: 'Seguir mi posición' });
  await follow.click();
  await expect(follow).toHaveAttribute('aria-pressed', 'true');
  await context.setGeolocation({ latitude: -34.62, longitude: -58.4 });
  await expect(page.getByTestId('map-center')).toHaveText(/^Centro: 34°37′1\d(\.\d+)?″ S 58°24′\d+(\.\d+)?″ O/, { timeout: 10_000 });

  // Arrastrar el mapa pasa a vista libre.
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 40, { steps: 8 });
  await page.mouse.up();
  await expect(follow).toHaveAttribute('aria-pressed', 'false');
});

test('mapas offline desde el servidor propio, con las fuentes públicas de respaldo', async ({ page }) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  const dem = await sharp({ create: { width: 256, height: 256, channels: 3, background: { r: 128, g: 0, b: 0 } } }).png().toBuffer();
  const info = {
    vector: { minZoom: 0, maxZoom: 14, bounds: [-76, -56, -53, -17.4], updatedAt: '2026-11-01T00:00:00Z' },
    elevation: { minZoom: 0, maxZoom: 12, bounds: [-76, -56, -53, -17.4], updatedAt: '2026-11-01T00:00:00Z' },
    maxZoneTiles: 60000,
    maxZoneMb: 1500,
  };
  let busy = false;
  let fromServer = 0;
  await page.context().route(`${SERVER}/api/maps**`, (route) => {
    const url = route.request().url();
    if (url.endsWith('/api/maps')) return route.fulfill({ json: info });
    if (busy) return route.fulfill({ status: 503, headers: { 'retry-after': '60' }, body: '' });
    fromServer++;
    return url.includes('/elevation/') ? route.fulfill({ body: dem, contentType: 'image/png' }) : route.fulfill({ body: Buffer.alloc(0), contentType: 'application/x-protobuf' });
  });
  const fromPublic = { n: 0 };
  page.on('request', (r) => {
    if (r.url().includes('openfreemap.org/planet/test/')) fromPublic.n++;
  });

  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // El origen se elige en Ajustes → Conexiones; por defecto, automático.
  await page.goto('/#/settings?conexiones=1');
  await expect(page.getByLabel('Bajar los mapas de')).toHaveValue('auto');
  await expect(page.getByTestId('map-source-status')).toContainText('Tu servidor tiene mapas');
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-source-hint')).toContainText('Origen de los mapas: Automático');

  // Con el servidor, 50 km con todo el detalle sí se puede.
  await page.getByRole('button', { name: 'Descargar una zona' }).click();
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '50 km' });
  await expect(page.getByTestId('zone-estimate')).toContainText('Se baja de tu servidor.');
  await expect(page.getByRole('button', { name: 'Descargar', exact: true })).toBeEnabled();

  // Una zona chica: sale del servidor.
  await page.getByLabel('Nombre').fill('Del servidor');
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '2 km' });
  await page.getByRole('button', { name: 'Descargar', exact: true }).click();
  await expect(page.getByTestId('zone-message')).toHaveText(/^Listo: "Del servidor"/, { timeout: 30_000 });
  expect(fromServer).toBeGreaterThan(50);
  const publicBefore = fromPublic.n;

  // Servidor sobrecargado: la zona igual se baja, de las fuentes públicas.
  busy = true;
  await page.getByRole('button', { name: 'Descargar una zona' }).click();
  await page.getByLabel('Nombre').fill('De respaldo');
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '5 km' });
  await page.getByRole('button', { name: 'Descargar', exact: true }).click();
  await expect(page.getByTestId('zone-message')).toHaveText(/^Listo: "De respaldo"/, { timeout: 60_000 });
  expect(fromPublic.n).toBeGreaterThan(publicBefore);

  // Solo servidores públicos: vuelve el límite de siempre.
  await page.goto('/#/settings?conexiones=1');
  await page.getByLabel('Bajar los mapas de').selectOption({ label: 'Solo servidores públicos' });
  await expect(page.getByTestId('map-source-status')).toContainText('Se usan OpenFreeMap');
  await page.goto('/#/orientation/maps');
  await page.getByRole('button', { name: 'Descargar una zona' }).click();
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '50 km' });
  await expect(page.getByTestId('zone-estimate')).toContainText('Es demasiado para bajar de los servidores públicos');
});

test('mapas importados a mano: un .pmtiles se copia al dispositivo y se usa sin bajar zonas', async ({ page }) => {
  test.setTimeout(90_000);
  await mockMaps(page);
  const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url).pathname;
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  await page.goto('/#/orientation/maps');
  await expect(page.getByRole('heading', { name: 'Mapas importados' })).toBeVisible();

  // Un mapa con otro esquema (Protomaps): no se importa.
  await page.getByTestId('import-input').setInputFiles(fixture('protomaps.pmtiles'));
  await expect(page.getByTestId('import-message')).toHaveText(/no tiene el esquema OpenMapTiles/);
  await expect(page.getByTestId('imported-list')).toHaveCount(0);

  // Uno de OpenMapTiles alrededor de Buenos Aires: queda en la lista.
  await page.getByTestId('import-input').setInputFiles(fixture('buenos-aires.pmtiles'));
  await expect(page.getByTestId('import-message')).toHaveText('Listo: “buenos-aires.pmtiles” (Mapa) quedó disponible sin conexión.');
  await expect(page.getByTestId('imported-list')).toContainText('Mapa · zoom 0 a 14');
  const stored = await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('maps-imported');
    return (await (await dir.getFileHandle('buenos-aires.pmtiles')).getFile()).size;
  });
  expect(stored).toBe(284);

  // Una zona dentro del mapa importado: avisa que no hace falta bajarla.
  await page.getByRole('button', { name: 'Descargar una zona' }).click();
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '2 km' });
  await expect(page.getByTestId('zone-covered')).toContainText('ya está en el mapa importado “buenos-aires.pmtiles”');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  // Sigue después de recargar, y se borra.
  await page.reload();
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('imported-list')).toContainText('buenos-aires.pmtiles');
  await page.getByRole('button', { name: 'Borrar buenos-aires.pmtiles' }).click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('imported-list')).toHaveCount(0);
});

test('herramientas del mapa: medir distancia y recorrido, y dirección a un punto', async ({ page }) => {
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  await page.goto('/#/orientation/maps');
  const canvas = page.getByTestId('offline-map').locator('canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  const box = (await canvas.boundingBox())!;
  const cx = box.width / 2;
  const cy = box.height / 2;

  // Medir: dos puntos = línea recta; tres = recorrido; deshacer vuelve a dos.
  await page.getByRole('button', { name: 'Medir' }).click();
  await expect(page.getByTestId('measure-panel')).toContainText('Tocá el mapa para marcar el primer punto.');
  await canvas.click({ position: { x: cx, y: cy } });
  await canvas.click({ position: { x: cx + 200, y: cy } });
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-measure', '2');
  await expect(page.getByTestId('measure-distance')).toHaveText(/^\d+,\d+ km · en línea recta$/);
  // Terreno de prueba plano a 0 m.
  await expect(page.getByTestId('measure-climb')).toHaveText('Desnivel: +0 m subiendo, −0 m bajando');
  await canvas.click({ position: { x: cx + 200, y: cy + 150 } });
  await expect(page.getByTestId('measure-distance')).toContainText('2 tramos');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByTestId('measure-distance')).toContainText('en línea recta');

  // Dirección a un punto: desde el GPS hacia el este.
  await page.getByRole('button', { name: 'Dirección a un punto' }).click();
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-measure', '0');
  await canvas.click({ position: { x: cx + 200, y: cy } });
  await expect(page.getByTestId('target-bearing')).toHaveText(/^(89|90|91)° E · \d+,\d+ km$/);
  await expect(page.getByTestId('target-magnetic')).toHaveText(/^En la brújula \(magnético\): (99|100|101)° E$/);
  await expect(page.getByTestId('target-alt')).toContainText('Altura del punto ≈ 0 m');
  const fromGps = await page.getByTestId('target-bearing').textContent();

  // Desde otro punto del mapa aunque haya ubicación: primero el origen, después el punto.
  await page.getByRole('button', { name: 'Un punto del mapa' }).click();
  await expect(page.getByTestId('target-hint')).toContainText('Tocá primero desde dónde querés medir');
  await canvas.click({ position: { x: cx - 200, y: cy } });
  await expect(page.getByTestId('target-hint')).toContainText('Ahora tocá el punto');
  await canvas.click({ position: { x: cx + 200, y: cy } });
  await expect(page.getByTestId('target-bearing')).toHaveText(/^(89|90|91)° E · \d+,\d+ km$/);
  await expect(page.getByTestId('target-panel')).toContainText('Desde el primer punto que tocaste');
  // El doble de lejos que desde el GPS (en el centro).
  const km = (txt: string | null) => Number(txt!.split('·')[1]!.replace(' km', '').replace(',', '.'));
  expect(km(await page.getByTestId('target-bearing').textContent())).toBeCloseTo(2 * km(fromGps), 0);
  await page.getByRole('button', { name: 'Mi ubicación', exact: true }).click();
  await canvas.click({ position: { x: cx + 200, y: cy } });
  await expect(page.getByTestId('target-panel')).toContainText('Desde tu ubicación (GPS)');
  await page.getByRole('link', { name: 'Guardar como waypoint' }).click();
  await expect(page.getByLabel('Coordenadas', { exact: true })).toHaveValue(/^-34\.\d+, -58\.\d+$/);
});

test('herramientas del mapa con clic derecho y en pantalla completa', async ({ page }, testInfo) => {
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  await page.goto('/#/orientation/maps');
  const canvas = page.getByTestId('offline-map').locator('canvas');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  const box = (await canvas.boundingBox())!;
  const cx = box.width / 2;
  const cy = box.height / 2;
  const menu = page.getByTestId('map-menu');

  // Clic derecho: medir desde aquí y agregar un punto.
  await canvas.click({ button: 'right', position: { x: cx - 150, y: cy } });
  await expect(menu).toContainText(/^-34\.\d+, -58\.\d+/);
  await menu.getByRole('menuitem', { name: 'Medir o planificar desde aquí' }).click();
  await expect(menu).toHaveCount(0);
  await canvas.click({ button: 'right', position: { x: cx + 150, y: cy } });
  await menu.getByRole('menuitem', { name: 'Agregar punto' }).click();
  await expect(page.getByTestId('measure-distance')).toContainText('en línea recta');

  // Dirección desde un punto marcado con clic derecho hasta otro.
  await canvas.click({ button: 'right', position: { x: cx - 150, y: cy } });
  await menu.getByRole('menuitem', { name: 'Dirección desde aquí' }).click();
  await canvas.click({ button: 'right', position: { x: cx - 150, y: cy - 150 } });
  await menu.getByRole('menuitem', { name: 'Dirección hasta aquí (desde el origen marcado)' }).click();
  await expect(page.getByTestId('target-bearing')).toHaveText(/^(359|0|1)° N · \d+,\d+ km$/);
  // Escape cierra el menú.
  await canvas.click({ button: 'right', position: { x: cx, y: cy } });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // Pantalla completa: botones sobre el mapa y el resultado arriba.
  await page.getByRole('button', { name: 'Pantalla completa' }).click();
  const overlay = page.getByTestId('tools-overlay');
  await expect(overlay).toContainText(/^(359|0|1)° N · \d+,\d+ km/);
  await expect(overlay).toContainText('Brújula:');
  await page.locator('.maps-tools-float').getByRole('button', { name: 'Medir' }).click();
  await expect(overlay).toContainText('Tocá el mapa para marcar el primer punto.');
  await canvas.click({ position: { x: cx - 100, y: cy + 50 } });
  await canvas.click({ position: { x: cx + 100, y: cy + 50 } });
  await expect(overlay).toContainText(/\d+,\d+ km/);
  await expect(overlay).toContainText('+0 m / −0 m');
  await page.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-75-map-tools-fullscreen.png` });
  await overlay.getByRole('button', { name: 'Borrar' }).click();
  await expect(overlay).toContainText('Tocá el mapa para marcar el primer punto.');
});

test('planificar una ruta en el mapa: piernas con rumbo magnético, sin crear lugares, exportar y seguir', async ({ page }) => {
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  await page.goto('/#/orientation/maps');
  const canvas = page.getByTestId('offline-map').locator('canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  const box = (await canvas.boundingBox())!;
  const cx = box.width / 2;
  const cy = box.height / 2;

  await page.getByRole('button', { name: 'Medir' }).click();
  await canvas.click({ position: { x: cx, y: cy } });
  await canvas.click({ position: { x: cx + 200, y: cy } });
  await canvas.click({ position: { x: cx + 200, y: cy + 150 } });
  // Cada pierna con su distancia y su rumbo magnético.
  await expect(page.getByTestId('measure-legs').getByRole('listitem')).toHaveCount(2);
  await expect(page.getByTestId('measure-legs')).toContainText('magnético');
  await page.getByTestId('plan-name').fill('Ruta al Platita');
  await page.getByTestId('plan-save').click();

  // La ruta guardada: piernas, GPX y seguirla. Sus puntos no son lugares.
  await expect(page).toHaveURL(/#\/orientation\/routes\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('planned-route')).toBeVisible();
  await expect(page.getByTestId('planned-legs').getByRole('listitem')).toHaveCount(3);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('planned-export').click().then(() => page.getByTestId('export-gpx').click())]);
  expect(download.suggestedFilename()).toBe('Ruta-al-Platita.gpx');
  await page.goto('/#/orientation/waypoints');
  await expect(page.getByText('Ruta al Platita')).toBeVisible(); // la ruta sí está en la lista de rutas
  await expect(page.getByText('Todavía no guardaste puntos.')).toBeVisible(); // y sus puntos no son lugares
  await page.getByText('Ruta al Platita').click();
  await page.getByTestId('planned-follow').click();
  await expect(page).toHaveURL(/#\/orientation\/tracks\/[0-9a-f-]{36}\/follow$/);
  // La ruta no ensucia la lista de Tracks.
  await page.goto('/#/orientation/tracks');
  await expect(page.getByText('Ruta al Platita')).toHaveCount(0);
});

test('importar un KML en Tracks y convertirlo en ruta planificada: sin crear lugares, con piernas y exportar a KML', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Cerro Platita</name>
    <Placemark><name>Refugio</name><Point><coordinates>-69.1,-32.9,2100</coordinates></Point></Placemark>
    <Placemark><name>Subida</name><LineString><coordinates>-69.10,-32.90,2000 -69.11,-32.92,2100 -69.13,-32.92,2200</coordinates></LineString></Placemark></Document></kml>`;
  // Un solo lugar para importar: Tracks (GPX, KML, KMZ o TCX).
  await page.goto('/#/orientation/tracks');
  await page.getByTestId('tracks-file').setInputFiles({ name: 'platita.kml', mimeType: 'application/vnd.google-earth.kml+xml', buffer: Buffer.from(kml) });
  await expect(page).toHaveURL(/#\/orientation\/tracks\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'Cerro Platita' })).toBeVisible();
  // El track se exporta desde un solo botón que deja elegir GPX o KML.
  await page.getByTestId('track-export').click();
  await expect(page.getByTestId('export-dialog')).toBeVisible();
  const [trackKml] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-kml').click()]);
  expect(trackKml.suggestedFilename()).toBe('Cerro-Platita.kml');
  // Para tener las piernas con rumbo magnético, se crea la ruta planificada desde el track.
  await page.getByTestId('track-to-route').click();
  await expect(page).toHaveURL(/#\/orientation\/routes\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('planned-route')).toBeVisible();
  await expect(page.getByTestId('planned-legs').getByRole('listitem')).toHaveCount(3);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('planned-export').click().then(() => page.getByTestId('export-kml').click())]);
  expect(download.suggestedFilename()).toBe('Cerro-Platita.kml');
  // El punto del KML quedó en el track; no en la lista de lugares.
  await page.goto('/#/orientation/waypoints');
  await expect(page.getByText('Todavía no guardaste puntos.')).toBeVisible();
  // Un archivo que no sirve da un mensaje claro.
  await page.goto('/#/orientation/tracks');
  await page.getByTestId('tracks-file').setInputFiles({ name: 'nada.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
  await expect(page.getByRole('alert')).toContainText('no es un GPX');
});

test('mapas offline: la capa de ecorregiones dice en cuál está el centro del mapa, también sin conexión', async ({ page, context }) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  // Apagada por defecto: sin línea de ecorregión.
  await expect(page.getByTestId('map-ecoregion')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ecorregiones', exact: true }).click();
  // Buenos Aires (el GPS de la prueba): la Pampa húmeda.
  await expect(page.getByTestId('map-ecoregion')).toContainText('Pampa húmeda', { timeout: 15_000 });
  await expect(page.getByText('RESOLVE Ecoregions 2017')).toBeVisible();
  // Tocar el mapa: la ficha pasa a ser la del punto tocado (con «Descartar»).
  await page.getByTestId('offline-map').locator('canvas').click({ position: { x: 480, y: 300 } });
  await expect(page.getByTestId('map-ecoregion')).toContainText('punto tocado', { timeout: 10_000 });
  await page.getByTestId('eco-pick-clear').click();
  await expect(page.getByTestId('map-ecoregion')).toContainText('centro del mapa');
  // Pantalla completa: el botón de capas elige una a la vez y los datos de la ecorregión se ven sobre el mapa.
  await expect(page.getByTestId('fs-layers-btn')).toBeHidden();
  await page.getByRole('button', { name: 'Pantalla completa' }).click();
  // En pantalla completa no hay nada hasta tocar el mapa; «Descartar» lo saca y otro toque lo vuelve a mostrar.
  await expect(page.getByTestId('fs-area-info')).toHaveCount(0);
  await page.getByTestId('offline-map').locator('canvas').click({ position: { x: 480, y: 300 } });
  await expect(page.getByTestId('fs-area-info')).toContainText('Pampa húmeda');
  await page.getByTestId('fs-eco-pick-clear').click();
  await expect(page.getByTestId('fs-area-info')).toHaveCount(0);
  await page.getByTestId('offline-map').locator('canvas').click({ position: { x: 400, y: 260 } });
  await expect(page.getByTestId('fs-area-info')).toContainText('Pampa húmeda');
  // Elegir una capa deja el menú abierto (pedido del dueño, 2026-12-22); se cierra con su botón.
  const fsMenu = async () => {
    if ((await page.getByTestId('fs-layers-btn').getAttribute('aria-expanded')) !== 'true') await page.getByTestId('fs-layers-btn').click();
  };
  const fsPick = async (key: string) => {
    await fsMenu();
    await page.getByTestId(`fs-layer-${key}`).click();
    await expect(page.getByTestId(`fs-layer-${key}`)).toBeVisible();
  };
  const fsPressed = async (key: string, on: boolean) => {
    await fsMenu();
    await expect(page.getByTestId(`fs-layer-${key}`)).toHaveAttribute('aria-pressed', String(on));
  };
  await fsPick('slope');
  await fsPressed('slope', true);
  // Relieve y curvas de nivel están en el mismo menú y se SUMAN: prenderlas o apagarlas no toca la capa de avalancha (ni las otras).
  await fsPressed('hillshade', true);
  await fsPressed('contours', true);
  await fsPick('hillshade');
  await fsPressed('hillshade', false);
  await fsPick('contours');
  await fsPressed('contours', false);
  await fsPressed('slope', true);
  await fsPressed('ecoregions', false);
  await fsPick('hillshade');
  await fsPick('contours');
  await fsPressed('hillshade', true);
  await fsPressed('contours', true);
  await fsPressed('slope', true);
  await page.getByTestId('fs-layers-btn').click();
  // El cartel de avalancha se cierra con su cruz.
  await expect(page.getByTestId('fs-slope-legend')).toBeVisible();
  await page.getByTestId('fs-slope-close').click();
  await expect(page.getByTestId('fs-slope-legend')).toHaveCount(0);
  await fsPressed('ecoregions', false);
  await fsPick('ecoregions');
  await page.getByTestId('fs-layers-btn').click(); // el menú quedó abierto: se cierra para tocar el mapa
  await page.getByTestId('offline-map').locator('canvas').click({ position: { x: 480, y: 300 } });
  await expect(page.getByTestId('fs-area-info')).toContainText('Pampa húmeda');
  await page.getByRole('button', { name: 'Salir de pantalla completa' }).click();
  // El archivo quedó guardado en el dispositivo (con los datos del país): se usa sin conexión.
  const stored = await page.evaluate(async () => !!(await (await caches.open('vikarg-country')).match(new URL('data/ecoregions.json', location.href).href)));
  expect(stored).toBe(true);
});

test('mapas offline: geología (excluyente con ecorregiones) y zona descargada con el detalle del servidor', async ({ page }) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  // Teselas de geología del servidor propio (una unidad que cubre la zona).
  let tileCalls = 0;
  await page.context().route(`${SERVER}/api/layers/**`, (route) => {
    tileCalls++;
    route.fulfill({
      json: { x: 0, y: 0, units: [{ name: 'Formación Prueba', litho: 'Limos y arcillas', from: 'Pleistoceno', to: 'Holoceno' }], polys: [{ u: 0, p: [[-60, -36, -57, -36, -57, -33, -60, -33, -60, -36]] }], stale: false },
    });
  });
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });

  // Ecorregiones, riesgo de avalancha y geología no se prenden a la vez: la última que se prende apaga las otras.
  const chip = (name: string) => page.getByRole('button', { name, exact: true });
  await chip('Ecorregiones').click();
  await expect(chip('Ecorregiones')).toHaveAttribute('aria-pressed', 'true');
  await chip('Geología').click();
  await expect(chip('Geología')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip('Ecorregiones')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('map-ecoregion')).toHaveCount(0);
  await expect(page.getByTestId('map-geology')).toContainText('Geología en el centro del mapa', { timeout: 15_000 });
  // Tocar el mapa: la geología pasa a ser la del punto tocado (como en ecorregiones), y la cruz vuelve al centro.
  await page.getByTestId('offline-map').locator('canvas').click({ position: { x: 480, y: 300 } });
  await expect(page.getByTestId('map-geology')).toContainText('punto tocado', { timeout: 10_000 });
  await page.getByTestId('geo-pick-clear').click();
  await expect(page.getByTestId('map-geology')).toContainText('centro del mapa');
  await chip('Riesgo de avalancha').click();
  await expect(chip('Geología')).toHaveAttribute('aria-pressed', 'false');
  await chip('Geología').click();
  await expect(chip('Riesgo de avalancha')).toHaveAttribute('aria-pressed', 'false');

  // Una zona de 2 km: baja también el detalle de geología del servidor propio y lo guarda con la zona.
  await page.getByRole('button', { name: 'Descargar una zona' }).click();
  await page.getByLabel('Nombre').fill('Casa');
  await page.getByLabel('Radio alrededor del centro del mapa').selectOption({ label: '2 km' });
  await page.getByRole('button', { name: 'Descargar', exact: true }).click();
  await expect(page.getByTestId('zone-message')).toContainText(/detalle de geología y vegetación/i, { timeout: 60_000 });
  await expect(page.getByTestId('zone-list')).toContainText('con detalle de geología y vegetación');
  expect(tileCalls).toBeGreaterThan(0);
  const stored = (await cacheKeys(page)).filter((k) => k.startsWith('https://vikarg.local/layers/geology/'));
  expect(stored.length).toBeGreaterThan(0);
  // Con el detalle guardado, la ficha usa la unidad de la zona.
  await expect(page.getByTestId('map-geology')).toContainText('Formación Prueba', { timeout: 15_000 });

  // Borrar la zona limpia también sus teselas de geología.
  await page.getByRole('button', { name: 'Borrar Casa' }).click();
  await page.getByTestId('confirm-ok').click();
  await expect.poll(async () => (await cacheKeys(page)).filter((k) => k.startsWith('https://vikarg.local/layers/')).length, { timeout: 15_000 }).toBe(0);
});

test('mapas offline: senderos del paquete del país, con su ficha al tocarlos', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // Los datos del país (Argentina, el de la prueba) bajan solos los dos paquetes reales de senderos.
  const stored = (name: string) => page.evaluate(async (n) => !!(await (await caches.open('vikarg-country')).match(new URL(`data/${n}`, location.href).href)), name);
  await expect.poll(() => stored('trails-AR.json'), { timeout: 30_000 }).toBe(true);
  await expect.poll(() => stored('trails-CL.json'), { timeout: 30_000 }).toBe(true);
  // Para la prueba se reemplazan por unos chicos con la forma real de tools/osm-index/trails.mjs: un sendero partido por la frontera (dos archivos, mismo id) que pasa por el
  // centro del mapa (el GPS de la prueba) y otro sin nombre más al sur.
  const line = (lon1: number, lon2: number, lat: number) => [[[lon1, lat], [lon2, lat]]];
  // Fecha lejana: si no, la app ve más nuevos los paquetes reales y los vuelve a poner al abrir el mapa (loadDataFile espera la copia nueva).
  const pack = (country: string, features: unknown[]) => ({ type: 'FeatureCollection', country, generatedAt: '2099-01-01T00:00:00Z', osmDate: '2026-12-05', source: 'OpenStreetMap (ODbL)', credit: '© colaboradores de OpenStreetMap (ODbL)', features });
  const ar = pack('AR', [
    { type: 'Feature', properties: { id: 'r302249', n: 'Travesía de prueba', o: 'APN', sac: 2, vis: 3, km: 12.1, k: 'official' }, geometry: { type: 'MultiLineString', coordinates: line(-58.45, -58.3816, -34.6037) } },
    { type: 'Feature', properties: { id: 'w1', km: 0.8, k: 'path' }, geometry: { type: 'MultiLineString', coordinates: line(-58.45, -58.31, -34.64) } },
  ]);
  const cl = pack('CL', [{ type: 'Feature', properties: { id: 'r302249', n: 'Travesía de prueba', sac: 1, km: 14.2, k: 'route' }, geometry: { type: 'MultiLineString', coordinates: line(-58.3816, -58.31, -34.6037) } }]);
  await page.evaluate(async (files) => {
    const cache = await caches.open('vikarg-country');
    for (const [name, body] of Object.entries(files)) await cache.put(new URL(`data/${name}`, location.href).href, new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }));
  }, { 'trails-AR.json': ar, 'trails-CL.json': cl });

  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  // Prendida por defecto: los dos paquetes juntos (el sendero partido es uno solo) y la leyenda con el crédito de OSM.
  await expect(page.getByRole('button', { name: 'Senderos', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-trails', '2', { timeout: 15_000 });
  await expect(page.getByTestId('trails-credit')).toContainText('© colaboradores de OpenStreetMap (ODbL)');
  // Tocar el sendero en el centro: la ficha con los dos tramos sumados y la aclaración de que no es oficial.
  const canvas = page.getByTestId('offline-map').locator('canvas');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  const card = page.getByTestId('map-trail');
  await expect(card).toContainText('Travesía de prueba', { timeout: 10_000 });
  await expect(card).toContainText('Sendero con operador público · operador en OSM: APN · senderismo de montaña (T2) · huella intermitente · 26,3 km');
  await expect(card).toContainText('no son información oficial del parque');
  await page.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-maps-trails.png` });
  await card.getByRole('button', { name: 'Cerrar' }).click();
  await expect(card).toHaveCount(0);
  // Apagada: el toque ya no abre la ficha.
  await page.getByRole('button', { name: 'Senderos', exact: true }).click();
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(card).toHaveCount(0);

  // Seguirlo como un track: los dos tramos (uno de cada país) encadenados, en la pantalla de seguimiento de siempre.
  await page.getByRole('button', { name: 'Senderos', exact: true }).click();
  // La capa recién prendida o el mapa recién abierto tardan un instante en dibujarse: se repite el toque hasta que abre la ficha.
  await expect(async () => {
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(card).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await card.getByRole('button', { name: 'Seguir este sendero' }).click();
  await expect(page).toHaveURL(/#\/orientation\/tracks\/[^/]+\/follow/, { timeout: 15_000 });
  await expect(page.getByText('Travesía de prueba').first()).toBeVisible();
  // Queda en Tracks, con el enlace a OSM; seguirlo otra vez no lo duplica.
  await page.goto('/#/orientation/maps');
  // La capa recién prendida o el mapa recién abierto tardan un instante en dibujarse: se repite el toque hasta que abre la ficha.
  await expect(async () => {
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(card).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await card.getByRole('button', { name: 'Seguir este sendero' }).click();
  await expect(page).toHaveURL(/\/follow/, { timeout: 15_000 });
  await page.goto('/#/orientation/tracks');
  await expect(page.getByText('Travesía de prueba')).toHaveCount(1);
});

test('buscador del mapa sin conexión: localidades, senderos y waypoints de lo guardado', async ({ page, context }, testInfo) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // Los senderos reales (Argentina y Chile) bajan con los datos del país; después se busca sin conexión.
  const stored = (name: string) => page.evaluate(async (n) => !!(await (await caches.open('vikarg-country')).match(new URL(`data/${n}`, location.href).href)), name);
  await expect.poll(() => stored('trails-CL.json'), { timeout: 30_000 }).toBe(true);
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toContainText('zoom 12', { timeout: 15_000 });
  // Con el service worker listo, la app entera (también el nomenclátor de localidades) quedó guardada: se busca sin conexión.
  await waitForServiceWorker(page);
  await context.setOffline(true);
  const input = page.getByTestId('map-search-input');
  const items = page.getByTestId('map-search-item');
  // Localidad (Georef, viene con la app), sin tilde: el mapa va ahí y la marca lleva el nombre.
  await input.fill('chalten');
  await expect(items.first()).toContainText('El Chaltén', { timeout: 15_000 });
  await expect(items.first()).toHaveAttribute('data-kind', 'place');
  await expect(page.getByText('Georef (INDEC/IGN) y GeoNames, CC BY 4.0')).toBeVisible();
  await page.getByTestId('map-search-list').screenshot({ path: `e2e-results/screens/${testInfo.project.name}-maps-search.png` });
  await items.first().click();
  await expect(input).toHaveValue('');
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-found', 'El Chaltén');
  await expect(page.getByTestId('map-center')).toHaveText(/^Centro: 49°\d+′\d+(\.\d+)?″ S 72°\d+′\d+(\.\d+)?″ O · zoom 13$/, { timeout: 15_000 });

  // Sendero (OSM, paquete de Chile): el nombre exacto primero; se encuadra y abre su ficha con «Seguir este sendero».
  await input.fill('Circuito O');
  await expect(items.first()).toContainText('Circuito O');
  await expect(items.first()).toHaveAttribute('data-kind', 'trail');
  await items.first().click();
  const card = page.getByTestId('map-trail');
  await expect(card).toContainText('Circuito O', { timeout: 15_000 });
  await expect(card.getByRole('button', { name: 'Seguir este sendero' })).toBeVisible();
  await expect(page.getByTestId('map-center')).toHaveText(/^Centro: 5[01]°\d+′\d+(\.\d+)?″ S 7[23]°/);

  // Cerro, paso y lago (OSM, paquetes geo-AR y geo-CL que bajan con el país): «aconcagua» es el cerro, con su altura, aunque el «Cerro
  // Aconcagua Sur» también coincide; un lago se encuadra con la marca.
  await expect.poll(() => stored('geo-CL.json'), { timeout: 30_000 }).toBe(true);
  await input.fill('aconcagua');
  await expect(items.first()).toContainText('Cerro Aconcagua', { timeout: 15_000 });
  await expect(items.first()).toHaveAttribute('data-kind', 'peak');
  await expect(items.first()).toContainText('6961 m');
  await input.fill('samore');
  await expect(page.locator('[data-testid="map-search-item"][data-kind="pass"]').first()).toContainText('Samoré');
  // Sin conexión, el paso se encuentra igual pero sin estado; los oficiales (passes-AR.json) rellenan los que OSM no tiene.
  await input.fill('cristo redentor');
  await expect(page.locator('[data-testid="map-search-item"][data-kind="pass"]').first()).toContainText('Paso Cristo Redentor');
  await expect(page.getByTestId('map-search-pass-status')).toHaveCount(0);
  await input.fill('lago nahuel huapi');
  const lake = page.locator('[data-testid="map-search-item"][data-kind="lake"]').first();
  await expect(lake).toContainText('Lago Nahuel Huapi');
  await lake.click();
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-found', 'Lago Nahuel Huapi');
  await expect(page.getByTestId('map-center')).toHaveText(/^Centro: 4[01]°\d+′\d+(\.\d+)?″ S 71°/, { timeout: 15_000 });

  // Algo que no está: lo dice, sin ir a buscarlo a la red.
  await input.fill('zzqq lugar inexistente');
  await expect(page.getByTestId('map-search-none')).toBeVisible();

  // Con conexión y servidor: el estado en vivo del paso (listado del Ministerio de Seguridad, por /api/passes/status).
  await context.route(`${SERVER}/api/passes/status`, (route) =>
    route.fulfill({ json: { fetchedAt: Date.now(), stale: false, passes: { 'Paso Jama': { open: true, hours: '09:00-19:15' }, 'Paso Agua Negra': { open: false } } } }),
  );
  await context.setOffline(false);
  await input.fill('jama');
  await expect(page.getByTestId('map-search-pass-status').first()).toHaveText('Abierto ahora', { timeout: 15_000 });
  await input.fill('agua negra');
  await expect(page.locator('[data-testid="map-search-item"][data-kind="pass"]').first().getByTestId('map-search-pass-status')).toHaveText('Cerrado ahora');
});

test('calles y cruces: se baja una provincia en Ajustes → País y se busca sin conexión', async ({ page, context }, testInfo) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  const e5 = (x: number) => Math.round(x * 1e5);
  // El servidor propio sirve la lista de provincias de Argentina y Mendoza (de juguete, con el formato de tools/osm-index/streets.mjs).
  await context.route(`${SERVER}/api/data/streets-AR.json`, (route) =>
    route.fulfill({
      json: {
        country: 'AR', osmDate: '2026-12-05', generatedAt: '2026-12-06', license: 'ODbL',
        regions: [
          { region: 'AR-C', name: 'Ciudad Autónoma de Buenos Aires', file: 'streets-AR-C.json', bytes: 628947 },
          { region: 'AR-M', name: 'Mendoza', file: 'streets-AR-M.json', bytes: 1222515 },
        ],
      },
    }),
  );
  await context.route(`${SERVER}/api/data/streets-AR-M.json`, (route) =>
    route.fulfill({
      json: {
        country: 'AR', region: 'AR-M', regionName: 'Mendoza', generatedAt: '2026-12-06', osmDate: '2026-12-05', license: 'ODbL',
        places: ['Mendoza', 'Godoy Cruz'],
        names: ['San Martín', 'Belgrano'],
        streets: [0, e5(-32.889), e5(-68.838), 0, 0, e5(-32.927), e5(-68.845), 1, 1, e5(-32.89), e5(-68.85), 0],
        crossings: [1, 0, e5(-32.8895), e5(-68.8445), 0],
      },
    }),
  );
  await context.route(`${SERVER}/api/data/streets-CL.json`, (route) => route.fulfill({ status: 404, json: { error: 'not-found' } }));
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();

  // Ajustes → País → Opcionales de Argentina → Calles y cruces: la lista de provincias con su peso; se baja Mendoza sola.
  await page.goto('/#/settings');
  await openContinent(page);
  await page.getByTestId('country-extras-toggle-AR').click();
  await expect(page.getByTestId('country-extra-streets-AR')).toHaveAttribute('data-state', 'missing');
  await page.getByTestId('country-streets-toggle-AR').click();
  await expect(page.getByTestId('country-part-AR-M')).toHaveAttribute('data-state', 'missing');
  await expect(page.getByTestId('country-part-AR-M')).toContainText('1,2 MB');
  await expect(page.getByText('licencia ODbL')).toBeVisible();
  await page.getByTestId('country-part-get-AR-M').click();
  await expect(page.getByTestId('country-part-AR-M')).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
  await expect(page.getByTestId('country-part-AR-C')).toHaveAttribute('data-state', 'missing');
  await expect(page.getByTestId('country-streets-have-AR')).toContainText('1 de 2 bajadas');
  await page.getByTestId('country-extras-AR').screenshot({ path: `e2e-results/screens/${testInfo.project.name}-country-streets.png` });
  // «Bajar todo» (pedido del dueño, 2026-12-07): sin desplegar la lista, baja las que faltan (acá, la Ciudad) y el botón desaparece.
  await context.route(`${SERVER}/api/data/streets-AR-C.json`, (route) =>
    route.fulfill({
      json: {
        country: 'AR', region: 'AR-C', regionName: 'Ciudad Autónoma de Buenos Aires', generatedAt: '2026-12-06', osmDate: '2026-12-05', license: 'ODbL',
        places: ['Palermo'], names: ['Santa Fe'], streets: [0, e5(-34.58), e5(-58.42), 0], crossings: [],
      },
    }),
  );
  await page.getByTestId('country-streets-toggle-AR').click();
  await expect(page.getByTestId('country-part-AR-C')).toHaveCount(0);
  await expect(page.getByTestId('country-streets-all-AR')).toContainText(/^\d[\d,.]* (B|KB|MB)$/);
  await page.getByTestId('country-streets-all-AR').click();
  await expect(page.getByTestId('country-streets-have-AR')).toContainText('2 de 2 bajadas', { timeout: 15_000 });
  await expect(page.getByTestId('country-extra-streets-AR')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('country-streets-all-AR')).toHaveCount(0);

  // Sin conexión, en el mapa: la calle con su localidad y el cruce (escrito al revés que en el archivo).
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toContainText('zoom 12', { timeout: 15_000 });
  await waitForServiceWorker(page);
  await context.setOffline(true);
  const input = page.getByTestId('map-search-input');
  const items = page.getByTestId('map-search-item');
  await input.fill('san martin, godoy cruz');
  await expect(items.first()).toHaveAttribute('data-kind', 'street', { timeout: 15_000 });
  await expect(items.first()).toContainText('San Martín');
  await expect(items.first()).toContainText('Godoy Cruz, Mendoza');
  await expect(items).toHaveCount(1);
  await input.fill('Belgrano esquina San Martín');
  await expect(items.first()).toHaveAttribute('data-kind', 'crossing');
  await expect(items.first()).toContainText('Cruce');
  await expect(items.first()).toContainText('Belgrano y San Martín');
  await page.getByTestId('map-search-list').screenshot({ path: `e2e-results/screens/${testInfo.project.name}-maps-search-streets.png` });
  await items.first().click();
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-found', 'Belgrano y San Martín');
  await expect(page.getByTestId('map-center')).toHaveText(/^Centro: 32°53′\d+(\.\d+)?″ S 68°50′\d+(\.\d+)?″ O · zoom 17$/, { timeout: 15_000 });
});

test('mapas offline: delitos por zona en CABA (hexágonos, dos grupos y ficha con el aviso)', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // Viene con los datos de Argentina (el país de la prueba); si todavía no se bajó, la capa lo lee de la app: el paquete real de
  // tools/crime-data/caba.mjs.

  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  // Apagada por defecto; al prenderla se pintan los hexágonos y aparece la leyenda con la fuente.
  const layer = page.getByRole('button', { name: 'Delitos', exact: true });
  await expect(layer).toHaveAttribute('aria-pressed', 'false');
  await layer.click();
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-crime', /^[1-9]\d+$/, { timeout: 15_000 });
  const legend = page.getByTestId('crime-legend');
  await expect(legend).toContainText('Homicidios, lesiones y robos con arma en la Ciudad de Buenos Aires');
  await expect(legend).toContainText('BA Data');
  // Montevideo por barrio (tools/crime-data/uruguay.mjs): su propio texto y su fuente en la misma leyenda.
  await expect(legend).toContainText('Montevideo, por barrio: se pintan');
  await expect(legend).toContainText('Ministerio del Interior de Uruguay');
  await expect(page.getByTestId('crime-kind-violent')).toHaveAttribute('aria-pressed', 'true');
  // Tocar el centro (el GPS de la prueba, en el Obelisco): la ficha con el barrio, la cuenta y el aviso de que es informativo.
  const canvas = page.getByTestId('offline-map').locator('canvas');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  const card = page.getByTestId('map-crime');
  await expect(card).toContainText('Zona de unos 500 m en San Nicolás', { timeout: 10_000 });
  await expect(card).toContainText('Delitos violentos en 2023-2025');
  await expect(card).toContainText('Delitos en la calle:');
  await expect(card).toContainText('no es un aviso oficial');
  await page.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-maps-crime.png` });
  // El otro grupo: la ficha se rehace con la misma zona.
  await page.getByTestId('crime-kind-street').click();
  await expect(page.getByTestId('crime-kind-street')).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toContainText('Delitos en la calle en 2023-2025');
  // Homicidios de todo el país (SNIC, tools/crime-data/homicides.mjs): otra fuente y otra leyenda.
  await page.getByTestId('crime-kind-homicide').click();
  await expect(legend).toContainText('Homicidios dolosos en toda la Argentina');
  await expect(legend).toContainText('Sistema de Alerta Temprana');
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-crime', /^[1-9]\d*$/, { timeout: 15_000 });
  // Exclusiva con las otras capas de áreas: prender la geología la apaga, y con ella la ficha.
  await page.getByRole('button', { name: 'Geología', exact: true }).click();
  await expect(layer).toHaveAttribute('aria-pressed', 'false');
  await expect(card).toHaveCount(0);
});

test('mapas offline: barrios populares (villas, asentamientos y conjuntos) con su ficha y la fuente', async ({ page, context }, testInfo) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // El GPS dentro del Barrio Padre Mugica (ex Villa 31): el mapa arranca centrado ahí. Paquete real de tools/crime-data/barrios-populares.mjs.
  await context.setGeolocation({ latitude: -34.5795, longitude: -58.388 });
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  const layer = page.getByRole('button', { name: 'Barrios populares', exact: true });
  await expect(layer).toHaveAttribute('aria-pressed', 'false');
  await layer.click();
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-popular', /^\d{4,}$/, { timeout: 30_000 });
  await expect(page.getByTestId('popular-legend')).toContainText('RENABAP');
  // Se suma a los delitos (no es exclusiva): las dos prendidas a la vez.
  await page.getByRole('button', { name: 'Delitos', exact: true }).click();
  await expect(layer).toHaveAttribute('aria-pressed', 'true');
  const canvas = page.getByTestId('offline-map').locator('canvas');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  const card = page.getByTestId('map-popular');
  await expect(card).toContainText('Barrio Padre Mugica', { timeout: 10_000 });
  await expect(card).toContainText('Villa · Ciudad de Buenos Aires');
  await expect(card).toContainText('no indica que sea peligroso');
  await expect(card).toContainText('BA Data');
  await page.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-maps-popular.png` });
  await card.getByRole('button', { name: 'Cerrar' }).click();
  await expect(card).toHaveCount(0);
});

test('mapas offline: farmacias de turno en el mapa, con su ficha, la fuente y cómo llegar', async ({ page, context }, testInfo) => {
  test.setTimeout(120_000);
  // 6/12/2026 al mediodía: en Rosario rige el turno 3 (el mismo de la e2e de Buscar cercanos).
  await page.clock.setFixedTime(new Date(2026, 11, 6, 12));
  await mockMaps(page);
  await context.route('**/api/pharmacy/today', (route) => route.fulfill({ json: { schemes: [] } }));
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // El GPS sobre Bergese (Sarmiento 830), de turno ese día: el mapa arranca centrado ahí.
  await context.setGeolocation({ latitude: -32.94681, longitude: -60.63831 });
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  const layer = page.getByRole('button', { name: 'Farmacias de turno', exact: true });
  await expect(layer).toHaveAttribute('aria-pressed', 'false');
  await layer.click();
  // Todas las localidades con calendario a la vez (no depende de lo que se mira).
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-pharmacies', /^\d{2,}$/, { timeout: 30_000 });
  await expect(page.getByTestId('pharmacy-legend')).toContainText('De turno ahora (verde');
  await expect(page.getByTestId('pharmacy-legend')).toContainText('llamá antes de ir');
  // Se suma a las otras capas (no es exclusiva).
  await page.getByRole('button', { name: 'Barrios populares', exact: true }).click();
  await expect(layer).toHaveAttribute('aria-pressed', 'true');
  const canvas = page.getByTestId('offline-map').locator('canvas');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  const card = page.getByTestId('map-pharmacy');
  await expect(card).toContainText('Rosario', { timeout: 10_000 });
  await expect(page.getByTestId('map-pharmacy-when')).toHaveText(/De turno hasta el .*08|Abierta las 24 horas/);
  await expect(card).toContainText('Colegio de Farmacéuticos de Santa Fe');
  await expect(card).toContainText('llamá antes de ir');
  await page.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-maps-pharmacies.png` });
  await card.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-maps-pharmacy-card.png` });
  // «Cómo llegar» abre el recorrido en Google Maps; «Otra app», la app de navegación que elija el teléfono.
  await expect(page.getByTestId('map-pharmacy-go')).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-32\.\d{6},-60\.\d{6}&travelmode=driving$/);
  await expect(page.getByTestId('map-pharmacy-other')).toHaveAttribute('href', /^geo:-32\.\d{6},-60\.\d{6}\?q=-32\.\d{6},-60\.\d{6}\(.+\)$/);
});

test('mapas offline: zonas restringidas para drones (aeródromo controlado) con su ficha, el aviso no oficial y la ANAC', async ({ page, context }, testInfo) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // El GPS en el aeropuerto de Rosario (SAAR, controlado): el centro del mapa cae en su círculo de 5 km. Paquete real de tools/airspace-data.
  await context.setGeolocation({ latitude: -32.91, longitude: -60.79 });
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  const layer = page.getByRole('button', { name: 'Zonas restringidas', exact: true });
  await expect(layer).toHaveAttribute('aria-pressed', 'false');
  await layer.click();
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-restricted', /^\d{3,}$/, { timeout: 30_000 });
  await expect(page.getByTestId('restricted-legend')).toContainText('Madhel');
  await expect(page.getByTestId('restricted-legend')).toContainText('GEN 0.1');
  await expect(page.getByTestId('restricted-notam')).toHaveAttribute('href', 'https://ais.anac.gob.ar/notam');
  // Reglas generales (RAAC 100), plegadas en la leyenda.
  const rules = page.getByTestId('drone-rules');
  await rules.locator('summary').click();
  await expect(rules).toContainText('122 m');
  await expect(rules).toContainText('Registro Nacional de Aeronaves');
  await expect(rules.getByRole('link', { name: /Res\. ANAC 312\/2026/ })).toBeVisible();
  await page.getByTestId('restricted-legend').screenshot({ path: `e2e-results/screens/${testInfo.project.name}-maps-drone-rules.png` });
  const canvas = page.getByTestId('offline-map').locator('canvas');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  const card = page.getByTestId('map-restricted');
  await expect(card).toContainText('SAAR', { timeout: 10_000 });
  await expect(card).toContainText('43 m');
  await expect(card).toContainText('no es información aeronáutica oficial');
  await expect(card).toContainText('ANAC');
  await page.screenshot({ path: `e2e-results/screens/${testInfo.project.name}-maps-restricted.png` });
  await card.getByRole('button', { name: 'Cerrar' }).click();
  await expect(card).toHaveCount(0);
  // Subcapa Antenas: el mismo punto cae en los 3 km de la RAAC 77.
  await page.getByTestId('restricted-kind-antennas').click();
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(card).toContainText('77.405', { timeout: 10_000 });
  // El VOR de Rosario está dentro del aeropuerto: se ven las dos reglas.
  await expect(card).toContainText('77.110');
  await expect(page.getByTestId('restricted-legend')).toContainText('45 m');
});

// SAP 03 (planta de enriquecimiento de uranio de Pilcaniyeu, coordenadas de la ENR 5.1) y SAR 64 Córdoba (descrita por la
// Circunvalación: contorno de OSM, outlines.mjs). AMDT AIRAC 1/2026.
for (const z of [
  { id: 'SAP 3', lat: -41.183, lon: -70.85, kind: 'zona prohibida de la AIP', limits: 'GND – 3000 FT', text: 'Planta de enriquecimiento de Uranio' },
  { id: 'SAR 64', lat: -31.37, lon: -64.15, kind: 'zona restringida de la AIP', limits: 'GND – 2500 FT', text: 'OpenStreetMap' },
  // Áreas protegidas provinciales (contornos de OSM): Río Negro prohíbe el uso recreativo; el Aconcagua pide autorización.
  { id: 'Meseta de Somuncurá', lat: -41.3, lon: -66.8, kind: 'uso recreativo y deportivo de drones está prohibido', limits: 'Prohibido:', text: 'Río Negro' },
  { id: 'Parque Provincial Aconcagua', lat: -32.65, lon: -70.0, kind: 'sin autorización del parque', limits: 'Con límites o a consultar:', text: 'Aconcagua' },
]) {
test(`mapas offline: zonas restringidas para drones, ${z.id} con su regla`, async ({ page, context }) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  await context.setGeolocation({ latitude: z.lat, longitude: z.lon });
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Zonas restringidas', exact: true }).click();
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-restricted', /^\d{3,}$/, { timeout: 30_000 });
  await expect(page.getByTestId('restricted-legend')).toContainText('ENR 5.1');
  const canvas = page.getByTestId('offline-map').locator('canvas');
  const box = (await canvas.boundingBox())!;
  const card = page.getByTestId('map-restricted');
  // Los datos llegan antes de que el mapa termine de dibujar todos los círculos (con los de Bolivia y Paraguay, más): se toca de nuevo.
  await expect(async () => {
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(card).toContainText(z.id, { timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await expect(card).toContainText(z.kind);
  await expect(card).toContainText(z.limits);
  await expect(card).toContainText(z.text);
});
}

test('mapas offline: zonas restringidas, subcapa Militares (Campo de Mayo) con la regla de 1 NM y OpenStreetMap', async ({ page, context }) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // El GPS en el medio de Campo de Mayo (guarnición, polígono de OpenStreetMap del paquete real de tools/airspace-data/military.mjs).
  await context.setGeolocation({ latitude: -34.535, longitude: -58.65 });
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Zonas restringidas', exact: true }).click();
  await page.getByTestId('restricted-kind-military').click();
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-restricted', /^\d{3,}$/, { timeout: 30_000 });
  await expect(page.getByTestId('restricted-legend')).toContainText('OpenStreetMap');
  const canvas = page.getByTestId('offline-map').locator('canvas');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  const card = page.getByTestId('map-restricted');
  await expect(card).toContainText('RAAC 100.17 g', { timeout: 10_000 });
  await expect(card).toContainText('no una lista oficial');
  await page.screenshot({ path: `e2e-results/screens/desktop-maps-military.png` });
  // Solo en la franja de 1 NM (unida): la ficha dice de qué instalación sale (Escuadrón Hurlingham de Gendarmería, a unos 980 m).
  await card.getByRole('button', { name: 'Cerrar' }).click();
  await context.setGeolocation({ latitude: -34.6, longitude: -58.67 });
  await page.locator('.maps-locate').click();
  await expect(page.getByTestId('map-center')).toHaveText(/34°36′00\.0″ S 58°40′12\.0″ O/, { timeout: 15_000 });
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(card).toContainText('Cerca de una instalación militar, de seguridad o penitenciaria', { timeout: 10_000 });
  await expect(page.getByTestId('mil-near')).toContainText('Escuadrón Hurlingham (Gendarmería Nacional)');
  await page.screenshot({ path: `e2e-results/screens/desktop-maps-military-near.png` });
});

test('mapas offline: barrios populares del país que se mira (Uruguay con el país en Argentina)', async ({ page, context }) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // En Montevideo (el país de la prueba es Argentina, pero el mapa mira Uruguay): se suma el paquete de Uruguay con su crédito.
  await context.setGeolocation({ latitude: -34.87, longitude: -56.2 });
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Barrios populares', exact: true }).click();
  await expect(page.getByTestId('popular-legend')).toContainText('MVOT', { timeout: 30_000 });
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-popular', /^\d{4,}$/);
  // Mirarlo no lo guarda: Uruguay no queda bajado a medias (aviso del dueño, 2026-12-07).
  const stored = await page.evaluate(async () => {
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) if (r.url.includes('popular-UY')) return true;
    return false;
  });
  expect(stored).toBe(false);
});

test('mapas offline: barrios populares del país que se mira (Chile con el país en Argentina)', async ({ page, context }) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();
  // En Santiago (el país de la prueba es Argentina, pero el mapa mira Chile): se suma el paquete de Chile con su crédito.
  await context.setGeolocation({ latitude: -33.48399, longitude: -70.79248 });
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toHaveText(/zoom 12$/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Barrios populares', exact: true }).click();
  await expect(page.getByTestId('popular-legend')).toContainText('MINVU', { timeout: 30_000 });
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-popular', /^\d{4,}$/);
  // Tocar el campamento del centro (Pueblito La Farfana, Maipú) abre su ficha con el crédito del MINVU.
  const canvas = page.getByTestId('offline-map').locator('canvas');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.getByTestId('map-popular')).toContainText('Pueblito La Farfana', { timeout: 10_000 });
  await expect(page.getByTestId('map-popular')).toContainText('MINVU');
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-popular', /^\d{4,}$/);
  // Mirarlo no lo guarda: Chile no queda bajado a medias (aviso del dueño, 2026-12-07).
  const stored = await page.evaluate(async () => {
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) if (r.url.includes('popular-CL')) return true;
    return false;
  });
  expect(stored).toBe(false);
});

test('rutas en auto: se baja la zona, se traza y se maneja con voz, radar, recálculo y llegada', async ({ page, context }, testInfo) => {
  test.setTimeout(120_000);
  await mockMaps(page);
  await fakeSpeech(page);
  // Zona de juguete desde el centro del mapa (el Obelisco): 1,4 km al este por Corrientes (máx. 60), a la izquierda por Callao (máx. 40)
  // 1,4 km al norte con un radar de 40 a los 600 m, y una calle al sur para salirse de la ruta. Corrientes tiene 3 carriles al llegar a
  // Callao: el de la izquierda para doblar y dos derecho. Un semáforo sobre Corrientes, 1,1 km después del Obelisco.
  const [lat0, lon0] = [-34.6037, -58.3816];
  const nodes: [number, number][] = [[lat0, lon0], [lat0, -58.3666], [-34.5907, -58.3666], [-34.6137, lon0]];
  const bin = Buffer.from(
    encode(
      nodes,
      [
        { a: 0, b: 1, speed: 45, cls: 2, name: 'Avenida Corrientes', max: 60 },
        { a: 1, b: 2, speed: 45, cls: 2, name: 'Avenida Callao', max: 40 },
        { a: 0, b: 3, speed: 22, name: 'Sur' },
        { a: 3, b: 1, speed: 22, name: 'Diagonal' },
      ],
      [],
      { cams: [[-34.5983, -58.3666, 40]], lanes: [[0, 'left|through|through', '', '']], lights: [[lat0, -58.37]] },
    ),
  );
  await context.route(`${SERVER}/api/data/routes-AR.json`, (route) =>
    route.fulfill({
      json: { country: 'AR', osmDate: '2026-12-06', generatedAt: '2026-12-07', license: 'ODbL', regions: [{ region: 'AMBA', name: 'AMBA', file: 'routes-AR-AMBA.bin', bytes: bin.length }] },
    }),
  );
  await context.route(`${SERVER}/api/data/routes-AR-AMBA.bin`, (route) => route.fulfill({ body: bin, contentType: 'application/octet-stream' }));
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();

  await page.goto('/#/settings');
  await openContinent(page);
  await page.getByTestId('country-extras-toggle-AR').click();
  await page.getByTestId('country-routes-toggle-AR').click();
  await page.getByTestId('country-part-get-AMBA').click();
  await expect(page.getByTestId('country-part-AMBA')).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });

  // Destino: un toque en el mapa cerca del final de Callao (zoom 12: ~31 m por píxel).
  await page.goto('/#/orientation/maps');
  const canvas = page.getByTestId('offline-map').locator('canvas');
  await expect(page.getByTestId('map-center')).toContainText('zoom 12', { timeout: 15_000 });
  const box = (await canvas.boundingBox())!;
  await page.getByTestId('tool-car').click();
  await canvas.click({ position: { x: box.width / 2 + 44, y: box.height / 2 - 46 } });
  await expect(page.getByTestId('car-result')).toContainText(/2,\d km/, { timeout: 15_000 });
  await expect(page.getByTestId('car-to').locator('.chosen-pick')).toBeVisible();
  await page.getByTestId('car-panel').screenshot({ path: `e2e-results/screens/${testInfo.project.name}-car-panel.png` });
  // Radar y semáforo también marcados en el mapa, sobre la ruta.
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-car-marks', /^[1-9]\d*,[1-9]\d*$/);
  await page.getByTestId('car-drive').click();

  const go = async (lat: number, lon: number) => {
    await context.setGeolocation({ latitude: lat, longitude: lon });
    await page.waitForTimeout(400);
  };
  const said = async (text: string) => expect.poll(async () => (await spokenLines(page)).join(' | '), { timeout: 10_000 }).toContain(text);
  const next = page.getByTestId('drive-next');
  await go(lat0, -58.3794);
  await expect(next.locator('.drive-what')).toHaveText('Doblá a la izquierda');
  await expect(next.locator('.drive-name')).toHaveText('Avenida Callao');
  await expect(page.getByTestId('drive-speed')).toContainText('máx. 60');
  await expect(page.getByTestId('drive-lanes')).toHaveCount(0); // a más de 1 km todavía no
  await expect(page.getByTestId('drive-light')).toHaveCount(0); // a 860 m todavía no
  await go(lat0, -58.3721);
  await said('En 500 metros, doblá a la izquierda en Avenida Callao, por el carril de la izquierda');
  // El aviso también se ve: el recuadro se resalta y aparecen los carriles, con el de la izquierda marcado.
  await expect(page.getByTestId('drive-maneuver')).toHaveClass(/flash/);
  const lanes = page.getByTestId('drive-lanes').locator('svg');
  await expect(lanes).toHaveCount(3);
  await expect(lanes.nth(0)).toHaveAttribute('data-good', 'true');
  await expect(lanes.nth(1)).toHaveAttribute('data-good', 'false');
  // El semáforo, a unos 190 m, también se ve.
  await expect(page.getByTestId('drive-light')).toHaveAttribute('aria-label', /Semáforo a 1\d\d m/);
  // Los semáforos se apagan aparte de los radares (queda guardado).
  await page.getByTestId('drive-lights').click();
  await expect(page.getByTestId('drive-lights')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('drive-light')).toHaveCount(0);
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-car-marks', /^[1-9]\d*,0$/);
  await expect(page.getByTestId('drive-radar')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.fs-overlay').screenshot({ path: 'e2e-results/screens/drive-lanes.png' });
  await go(lat0, -58.3668);
  await said('Doblá a la izquierda en Avenida Callao');
  await go(-34.6019, -58.3666);
  await said('Radar de velocidad en 400 metros, máxima 40');
  await expect(page.getByTestId('drive-cam')).toBeVisible();
  await expect(page.getByTestId('drive-cam').locator('text')).toHaveText('40'); // el cartel de máxima
  await expect(page.getByTestId('drive-cam')).toHaveClass(/flash/);
  await page.getByTestId('drive-cam').screenshot({ path: 'e2e-results/screens/drive-cam.png' });
  await expect(page.getByTestId('drive-speed')).toContainText('máx. 40');

  // Con los radares apagados (queda guardado) ya no se muestra el aviso.
  await page.getByTestId('drive-radar').click();
  await expect(page.getByTestId('drive-radar')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('drive-cam')).toHaveCount(0);
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-car-marks', '0,0');

  // Tres lecturas a 100 m de la ruta: recalcula desde ahí.
  for (const lat of [-34.6015, -34.6012, -34.6009]) await go(lat, -58.3655);
  await said('Te saliste de la ruta. Recalculando.');
  await go(-34.6005, -58.3666);
  // El destino es el toque en el mapa, sobre Callao pero no justo en la punta: se avanza de a 17 m hasta llegar.
  for (let lat = -34.6003; lat < -34.5895 && !(await spokenLines(page)).includes('Llegaste a destino.'); lat += 0.00015) await go(lat, -58.3666);
  await said('Llegaste a destino.');

  // «Ir en auto» de Cercanos: el mapa abre con la herramienta «En auto», ese destino escrito y la ruta desde tu ubicación.
  await go(lat0, -58.3794);
  await page.goto(`/#/orientation/maps?auto=-34.5950,-58.3666&nombre=${encodeURIComponent('Farmacia Callao')}`);
  await expect(page.getByTestId('car-to').locator('.chosen-pick')).toContainText('Farmacia Callao');
  await expect(page.getByTestId('car-result')).toContainText(/\d,\d+ km/, { timeout: 15_000 });

  // Pantalla completa: «En auto» pregunta primero desde dónde y después adónde.
  await page.goto('/#/orientation/maps');
  await expect(page.getByTestId('map-center')).toContainText('zoom', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Pantalla completa' }).click();
  // La herramienta quedó elegida de antes («Ir en auto»): se apaga y se vuelve a prender.
  if ((await page.getByTestId('fs-tool-car').getAttribute('aria-pressed')) === 'true') await page.getByTestId('fs-tool-car').click();
  await page.getByTestId('fs-tool-car').click();
  const fsOverlay = page.getByTestId('tools-overlay');
  await expect(fsOverlay).toContainText('¿Desde dónde salís?');
  await expect(page.getByTestId('fs-car-from-search')).toBeVisible();
  await page.screenshot({ path: '/tmp/claude-1000/s/895561751332/scratchpad/fs-from.png' });
  await page.getByTestId('fs-car-here').click();
  await expect(fsOverlay).toContainText('¿Adónde vas?');
  await expect(page.getByTestId('fs-car-to-search')).toBeVisible();
  const fsBox = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: fsBox.width / 2 + 44, y: fsBox.height / 2 - 46 } });
  // Con tu ubicación ya se maneja: el recuadro de guiado.
  await expect(page.getByTestId('drive-next')).toBeVisible({ timeout: 15_000 });
  // Un toque sin querer en el mapa, manejando, no cambia el destino.
  const route0 = await page.getByTestId('offline-map').getAttribute('data-car');
  await canvas.click({ position: { x: fsBox.width / 2 - 120, y: fsBox.height / 2 + 80 } });
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('offline-map')).toHaveAttribute('data-car', route0!);
  await expect(page.getByTestId('drive-next')).toBeVisible();
  // Con un punto tocado como origen: el primer toque es la salida y el segundo, el destino.
  await page.getByTestId('fs-tool-car').click();
  await page.getByTestId('fs-tool-car').click();
  await expect(fsOverlay).toContainText('¿Desde dónde salís?');
  await canvas.click({ position: { x: fsBox.width / 2 - 60, y: fsBox.height / 2 } });
  await expect(fsOverlay).toContainText('¿Adónde vas?');
  await page.screenshot({ path: '/tmp/claude-1000/s/895561751332/scratchpad/fs-to.png' });
});
