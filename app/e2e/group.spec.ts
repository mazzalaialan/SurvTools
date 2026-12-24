import { expect, test, type Page } from '@playwright/test';

/** Relevo por internet (etapa 4b) falso: nunca se habla con el servidor real; los paquetes subidos quedan en `uploaded`. */
const uploaded: string[] = [];
test.beforeEach(async ({ context }) => {
  uploaded.length = 0;
  await context.route(/\/api\/group-relay\//, (route) => {
    if (route.request().method() === 'POST') uploaded.push(...((route.request().postDataJSON() as { packets: string[] }).packets ?? []));
    return route.fulfill({ json: route.request().method() === 'POST' ? { ok: true } : { packets: [], last: 0 } });
  });
});

/**
 * Modo grupo (celular a celular, etapa 1). En el navegador no hay radio (Nearby es solo de la APK): se prueban las pantallas, crear y
 * unirse con el código, mandar y ver lo propio, y salir. Recibir de otro teléfono lo prueban session.test.ts y transport.test.ts.
 */
async function enter(page: Page) {
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-segura-123');
  await page.getByLabel('Repetir contraseña').fill('prueba-segura-123');
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' }).first()).toBeVisible();
}

test('crear un grupo, mandar mensajes, invitar, salir y volver a unirse con el código', async ({ page }) => {
  await enter(page);
  await page.goto('/#/comms');
  await page.getByRole('link', { name: /^Grupo/ }).click();
  await expect(page.getByTestId('group-page')).toBeVisible();

  // Crear.
  await expect(page.getByTestId('group-submit')).toBeDisabled();
  await page.getByLabel('Tu nombre en el grupo').fill('Vicky');
  await page.getByLabel('Nombre del grupo (la salida)').fill('Cumbre del Lanín');
  await page.getByTestId('group-submit').click();
  await expect(page.getByRole('heading', { name: 'Cumbre del Lanín' })).toBeVisible();
  await expect(page.getByTestId('group-status')).toContainText('Por internet');

  // Mensaje rápido, texto y aviso: lo propio se guarda aunque no haya nadie cerca.
  await page.getByTestId('group-quick-ok').click();
  await page.getByTestId('group-text').fill('Salimos a las 9');
  await page.getByTestId('group-alert').click();
  await expect(page.getByTestId('group-alert')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('group-send').click();
  const messages = page.getByTestId('group-message');
  await expect(messages).toHaveCount(2);
  await expect(messages.first()).toContainText('Salimos a las 9');
  await expect(messages.first()).toContainText('aviso');
  await expect(messages.nth(1)).toContainText('Estoy bien');
  await expect(page.getByTestId('group-text')).toHaveValue('');

  // Sigue ahí después de recargar.
  await page.reload();
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-segura-123');
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(page.getByTestId('group-message')).toHaveCount(2);

  // Pausar: no manda nada y sigue en pausa al recargar; reanudar vuelve.
  await page.getByTestId('group-pause').click();
  await expect(page.getByTestId('group-status')).toContainText('En pausa');
  await expect(page.getByTestId('group-quick-ok')).toBeDisabled();
  await page.reload();
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-segura-123');
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(page.getByTestId('group-status')).toContainText('En pausa');
  await expect(page.getByTestId('group-message')).toHaveCount(2);
  await page.getByTestId('group-pause').click();
  await expect(page.getByTestId('group-status')).toContainText('Por internet');
  await expect(page.getByTestId('group-quick-ok')).toBeEnabled();

  // Ocultar: uno solo, verlos de nuevo y volver a mostrarlo; después todos. No se borran: siguen después de recargar.
  await messages.first().getByTestId('group-message-hide').click();
  await expect(messages).toHaveCount(1);
  await expect(messages.first()).toContainText('Estoy bien');
  await page.getByTestId('group-show-hidden').click();
  await expect(messages).toHaveCount(2);
  await expect(page.getByTestId('group-show-hidden')).toHaveText(/Volver a ocultar/);
  await expect(messages.first().getByTestId('group-message-hide')).toHaveText('Mostrar');
  await page.getByTestId('group-messages').screenshot({ path: 'test-results/group-unhide.png' });
  await messages.first().getByTestId('group-message-hide').click();
  await expect(page.getByTestId('group-show-hidden')).toBeHidden();
  await page.getByTestId('group-hide-all').click();
  await expect(messages).toHaveCount(0);
  await expect(page.getByTestId('group-messages')).toContainText('Todos los mensajes están ocultos');
  await page.reload();
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-segura-123');
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(page.getByTestId('group-show-hidden')).toHaveText(/Ver 2 ocultos/);
  await expect(messages).toHaveCount(0);
  await page.screenshot({ path: 'test-results/group-hidden.png' });

  // Invitar: QR y código de 7 grupos.
  await page.getByTestId('group-invite').click();
  await expect(page.getByTestId('group-invite-card').locator('svg, canvas, img').first()).toBeVisible();
  const code = (await page.getByTestId('group-code').textContent())!.trim();
  expect(code).toMatch(/^([0-9A-Z]{4}-){6}[0-9A-Z]{3}$/);

  // Salir borra todo.
  await page.getByTestId('group-leave').click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('group-mode-join')).toBeVisible();

  // Unirse con un código mal tipeado avisa; con el bueno (en minúsculas y sin guiones) entra.
  await page.getByTestId('group-mode-join').click();
  await page.getByLabel('Tu nombre en el grupo').fill('Alan');
  const wrong = code.slice(0, -1) + (code.endsWith('0') ? '1' : '0');
  await page.getByLabel('O tipeá el código').fill(wrong);
  await page.getByTestId('group-submit').click();
  await expect(page.getByRole('alert')).toContainText('no es válido');
  await page.getByLabel('O tipeá el código').fill(code.replace(/-/g, '').toLowerCase());
  await page.getByTestId('group-submit').click();
  await expect(page.getByRole('heading', { name: 'Grupo y mensajes', exact: true })).toBeVisible();
  await expect(page.getByTestId('group-message')).toHaveCount(0);
  await page.getByTestId('group-invite').click();
  await expect(page.getByTestId('group-code')).toHaveText(code);
});

test('«Necesito ayuda» manda la ubicación y se abre en el mapa', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -41.1335, longitude: -71.3103, accuracy: 12 });
  await enter(page);
  await page.goto('/#/first-aid/group');
  await page.getByLabel('Tu nombre en el grupo').fill('Vicky');
  await page.getByLabel('Nombre del grupo (la salida)').fill('Cerro Otto');
  await page.getByTestId('group-submit').click();
  await page.getByTestId('group-quick-needHelp').click();
  const messages = page.getByTestId('group-message');
  await expect(messages).toHaveCount(2);
  await expect(messages.first()).toContainText('Ubicación (±12 m)');
  await messages.first().getByTestId('group-message-map').click();
  await expect(page).toHaveURL(/orientation\/go\?lat=-41\.133500&lon=-71\.310300/);

  // Llamar a emergencias desde «Pedir ayuda» avisa al grupo como un pedido de ayuda, con la ubicación (el tel: no se sigue en la prueba).
  await page.goto('/#/first-aid/location');
  await page.evaluate(() => document.addEventListener('click', (e) => (e.target as Element).closest('a[href^="tel:"]') && e.preventDefault()));
  await page.getByTestId('call-emergency').click();
  await page.goto('/#/first-aid/group');
  await expect(messages).toHaveCount(4);
  await expect(page.getByTestId('group-messages')).toContainText('Llamó a emergencias');
  await expect(messages.filter({ hasText: 'Ubicación (±12 m)' })).toHaveCount(2);
});

test('compañeros en el mapa: el punto, «Ver a todos», la ficha con «Ir hacia acá» y compartir o no la ubicación propia', async ({ page }) => {
  await enter(page);
  await page.goto('/#/first-aid/group');
  await page.getByLabel('Tu nombre en el grupo').fill('Vicky');
  await page.getByLabel('Nombre del grupo (la salida)').fill('Cerro Otto');
  await page.getByTestId('group-submit').click();
  await expect(page.getByTestId('group-status')).toBeVisible();
  // Compartir la ubicación: prendido por defecto; se apaga por privacidad y queda guardado.
  const share = page.getByTestId('group-share-location');
  await expect(share).toHaveAttribute('aria-pressed', 'true');
  await expect(share).toHaveText(/Ubicación compartida/);
  await share.click();
  await expect(share).toHaveAttribute('aria-pressed', 'false');
  await expect(share).toHaveText(/Ubicación desactivada/);
  await expect(page.getByTestId('group-share-hint')).toContainText('No se manda tu posición');
  await page.getByTestId('group-status').screenshot({ path: 'test-results/group-share-off.png' });
  // Internet como complemento (etapa 4b): prendido por defecto; apagado, todo queda de teléfono a teléfono.
  const internet = page.getByTestId('group-internet');
  await expect(internet).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('group-internet-hint')).toContainText(/servidor/);
  // En la web, internet es el transporte: el «hola» ya subió al relevo, cifrado.
  await expect.poll(() => uploaded.length).toBeGreaterThan(0);
  await internet.click();
  await expect(internet).toHaveText(/Sin internet/);
  await expect(page.getByTestId('group-internet-hint')).toContainText('Solo de teléfono a teléfono');
  await expect(page.getByTestId('group-status')).toContainText('Solo la app de Android');
  await internet.click();
  await expect(internet).toHaveAttribute('aria-pressed', 'true');
  // En el navegador no hay radio: la posición de un compañero se siembra directo en la base del grupo, como la guardaría la sesión.
  await page.evaluate(async () => {
    const now = Math.floor(Date.now() / 1000);
    const db = await new Promise<IDBDatabase>((ok, ko) => {
      const r = indexedDB.open('vikarg-group');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
    const tx = db.transaction(['members', 'positions'], 'readwrite');
    tx.objectStore('members').put({ origin: '0707070707070707', name: 'Alan', seenAt: now });
    tx.objectStore('positions').put({ origin: '0707070707070707', lat: -41.1335, lon: -71.3103, alt: 1400, accuracy: 15, time: now - 4 * 60, battery: 72, trail: [[-71.31, -41.13], [-71.3103, -41.1335]], since: now - 7 * 3600 - 60, sinceLat: -41.1335, sinceLon: -71.3103 });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });
  // Desde el grupo, «Ver 1 compañero en el mapa» abre el mapa ya encuadrado en él.
  await page.goto('/#/');
  await page.goto('/#/first-aid/group');
  await page.getByTestId('group-mates-map').click();
  await expect(page.getByTestId('map-mates')).toContainText('1 compañero del grupo en el mapa');
  await expect(page.getByTestId('map-center')).toHaveText(/^Centro: 41°08′\d+(\.\d+)?″ S 71°18′\d+(\.\d+)?″ O · zoom 16$/, { timeout: 15_000 });
  // El compañero queda en el centro del mapa: tocarlo abre su ficha.
  const canvas = page.getByTestId('offline-map').locator('canvas');
  const box = (await canvas.boundingBox())!;
  await expect(async () => {
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(page.getByTestId('map-mate')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  const card = page.getByTestId('map-mate');
  await expect(card).toContainText('Alan');
  await expect(card.getByTestId('map-mate-when')).toContainText('hace 4 min');
  await expect(card.getByTestId('map-mate-here')).toHaveText('Alan está aquí desde hace 7 horas');
  await expect(card).toContainText('1400 m de altura · batería 72 %');
  await page.screenshot({ path: 'test-results/group-mates-map.png' });
  await card.getByTestId('map-mate-go').click();
  await expect(page).toHaveURL(/orientation\/go\?lat=-41\.133500&lon=-71\.310300&name=Alan/);
  await page.goto('/#/first-aid/group');
  await expect(share).toHaveAttribute('aria-pressed', 'false');
  await share.click();
  await expect(share).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('group-share-hint')).toContainText('te ven en el mapa');

  // Confirmaciones (etapa 4): con Alan en el grupo, lo propio dice a cuántos les llegó.
  await page.getByTestId('group-quick-ok').click();
  const acks = page.getByTestId('group-message-acks');
  await expect(acks).toHaveText('Todavía no le llegó a nadie');
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, ko) => {
      const r = indexedDB.open('vikarg-group');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
    const tx = db.transaction('messages', 'readwrite');
    const store = tx.objectStore('messages');
    const all = await new Promise<{ id: string; ackedBy?: string[] }[]>((ok) => (store.getAll().onsuccess = (e) => ok((e.target as IDBRequest).result)));
    for (const m of all) store.put({ ...m, ackedBy: ['0707070707070707'] });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });
  await page.reload();
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-segura-123');
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(acks).toHaveText('Lo recibieron 1 de 1');
  await expect(acks).toHaveAttribute('title', 'Alan');
});
