import { expect, test } from '@playwright/test';

const PASSWORD = 'prueba-segura-123';

test.use({ geolocation: { latitude: -41.16, longitude: -71.42 }, permissions: ['geolocation'] });

/**
 * Banda de pulso: el navegador de prueba no tiene Bluetooth, así que se arma una banda falsa con lo mismo que usa el plugin en la web
 * (Web Bluetooth): manda el dato estándar 0x2A37 cada segundo con el pulso de `window.__hr.bpm`, y `window.__hr.drop()` la corta.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const HR = '0000180d-0000-1000-8000-00805f9b34fb';
    const state = { bpm: 120, timer: 0 as unknown as ReturnType<typeof setInterval>, drops: 0, device: null as unknown as EventTarget };
    class Char extends EventTarget {
      value: DataView | null = null;
      constructor(public service: { uuid: string; device: unknown }, public uuid: string) {
        super();
      }
      async startNotifications() {
        clearInterval(state.timer);
        state.timer = setInterval(() => {
          // Banderas: contacto informado y detectado (0x06), pulso de 8 bits.
          this.value = new DataView(new Uint8Array([0x06, state.bpm]).buffer);
          this.dispatchEvent(new Event('characteristicvaluechanged'));
        }, 1000);
        return this;
      }
      async stopNotifications() {
        clearInterval(state.timer);
        return this;
      }
      async readValue() {
        return new DataView(new Uint8Array([87]).buffer);
      }
    }
    class Device extends EventTarget {
      id = 'banda-1';
      name = 'JetBlack HR';
      gatt = {
        connected: false,
        connect: async () => {
          this.gatt.connected = true;
          return this.gatt;
        },
        disconnect: () => {
          this.gatt.connected = false;
          clearInterval(state.timer);
          this.dispatchEvent(new Event('gattserverdisconnected'));
        },
        getPrimaryService: async (uuid: string) => {
          const service = { uuid, device: this, getCharacteristic: async (c: string) => new Char(service, c) };
          return service;
        },
      };
    }
    const device = new Device();
    state.device = device;
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: {
        getAvailability: async () => true,
        requestDevice: async (o: { filters?: { services?: string[] }[] }) => {
          if (!o.filters?.some((f) => f.services?.includes(HR))) throw new Error('filtro inesperado');
          return device;
        },
        getDevices: async () => [device],
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
    (window as unknown as { __hr: unknown }).__hr = {
      set: (b: number) => (state.bpm = b),
      drop: () => device.gatt.disconnect(),
    };
  });
});

test('banda de pulso: en vivo sin grabar, al grabar y en el resumen', async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Ya la anoté en un lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeVisible();

  // «Pulso en vivo» está en Entrenamiento.
  await page.goto('/#/training');
  await page.getByRole('link', { name: /Pulso en vivo/ }).click();
  await expect(page).toHaveURL(/#\/training\/heart$/);
  await expect(page.getByTestId('hrb-max-info')).toContainText('Máximo: todavía no hay');
  await expect(page.getByTestId('hrb-rest-info')).toContainText('se mide solo');
  await page.getByTestId('hr-connect').click();
  await expect(page.getByTestId('hr-now')).toHaveText('120');
  await expect(page.getByTestId('hr-beat')).toBeVisible();
  await expect(page.getByText('Conectada: JetBlack HR')).toBeVisible();
  await expect(page.getByText('batería 87 %')).toBeVisible();
  // Con el máximo y el reposo, las zonas (reserva: 60 + 70 % de 130 = 151 → 120 es zona 2).
  await page.getByTestId('hrb-max').fill('190');
  await page.getByTestId('hrb-rest').fill('60');
  await page.getByTestId('hrb-rest').blur();
  await expect(page.getByTestId('hrb-max-info')).toHaveText('Máximo: 190 lpm, cargado por vos.');
  await expect(page.getByText(/Zona 2|Base aeróbica/).first()).toBeVisible();

  // Grabar una sesión: el pulso aparece en la pantalla en vivo y se guarda con el recorrido.
  await page.goto('/#/training/workouts');
  await page.getByRole('button', { name: 'A pie' }).click();
  await page.getByLabel('Actividad', { exact: true }).selectOption({ label: 'Correr' });
  await page.getByRole('button', { name: 'Empezar a grabar' }).click();
  await expect(page).toHaveURL(/#\/training\/live$/);
  await page.getByTestId('rec-warn').getByRole('button', { name: 'Entendido' }).click();
  await expect(page.getByTestId('live-hr-value')).toHaveText('120 lpm');
  for (const lat of [-41.161, -41.162, -41.163]) {
    await context.setGeolocation({ latitude: lat, longitude: -71.42, accuracy: 5 });
    await page.waitForTimeout(300);
  }
  await page.evaluate(() => (window as unknown as { __hr: { set: (b: number) => void } }).__hr.set(165));
  await page.waitForTimeout(6000);
  // Se corta la banda: avisa, y se reconecta sola.
  await page.evaluate(() => (window as unknown as { __hr: { drop: () => void } }).__hr.drop());
  await expect(page.getByTestId('live-hr-value')).toHaveText(/Sin señal|165 lpm/);
  await expect(page.getByTestId('live-hr-value')).toHaveText('165 lpm', { timeout: 15_000 });
  await page.waitForTimeout(5500);
  // Tocar el pulso abre el detalle de la sesión: el de ahora, el gráfico y las zonas.
  await page.getByTestId('live-hr').click();
  const detail = page.getByRole('dialog', { name: 'Pulso de la sesión' });
  await expect(detail.getByTestId('hr-detail')).toContainText('165 lpm');
  await expect(detail.getByTestId('hr-chart')).toBeVisible();
  await expect(detail.getByTestId('hr-zone-bars')).toContainText('Umbral anaeróbico (');
  await detail.getByRole('button', { name: 'Cerrar' }).click();
  await expect(detail).toBeHidden();
  await page.getByTestId('live-finish').click();
  const dialog = page.getByRole('dialog', { name: 'Guardar la grabación' });
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(page).toHaveURL(/#\/training\/workouts\/[0-9a-f-]{36}$/);

  // Resumen: promedio, máximo, gráfico y zonas.
  await expect(page.getByTestId('workout-stats')).toContainText('165 lpm');
  await expect(page.getByTestId('hr-chart')).toBeVisible();
  await expect(page.getByTestId('hr-zone-bars')).toContainText('Umbral anaeróbico (');
  // Tocar el gráfico (a la derecha, el final) muestra el pulso de ese momento y su zona, con su nombre y su color.
  const scrub = page.getByTestId('hr-chart-scrub');
  const box = (await scrub.boundingBox())!;
  await scrub.click({ position: { x: box.width - 1, y: box.height / 2 } });
  await expect(page.getByTestId('hr-chart-at')).toHaveText('165 lpmUmbral anaeróbico');
});
