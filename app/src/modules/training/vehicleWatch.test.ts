import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrackPoint } from '@/modules/tracks/gpx';

const shown: { title: string; body: string; tag?: string; url?: string }[] = [];
const closed = vi.fn();
vi.mock('@/core/notifications/backend', () => ({
  canShowLocal: () => true,
  notificationBackend: () => ({
    showLocal: async (n: { title: string; body: string }) => void shown.push(n),
    shownByTag: async () => ({ data: {}, close: closed }),
  }),
}));
vi.mock('@/core/i18n/i18n', () => ({ i18n: { language: 'es', t: (k: string, o?: { from?: string }) => (o?.from ? `${k} ${o.from}` : k) } }));
vi.mock('@/modules/tracks/steps', () => ({ nativeSteps: { available: false } }));
vi.mock('@/modules/tracks/recorder', async () => {
  const { create } = await import('zustand');
  return { useRecorder: create(() => ({ status: 'idle', track: null, pullSteps: async () => undefined })) };
});
const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });

const { useRecorder } = (await import('@/modules/tracks/recorder')) as unknown as { useRecorder: { setState: (s: unknown) => void } };
const { useVehicleAlert, dismissVehicle, chooseVehicleCut, snoozeVehicle, vehicleCutNow } = await import('./vehicleWatch');

const T0 = 1_765_000_000;
/** Caminata de 10 min a 5 km/h y después colectivo a 35 km/h, un punto cada 5 s; pasos solo caminando (como los guarda el grabador). */
function walkThenBus(busS: number, base: number, walkAfterS = 0): { segments: TrackPoint[][]; stepSamples: number[] } {
  const seg: TrackPoint[] = [];
  const samples: number[] = [];
  let lat = -34;
  let steps = 0;
  const walking = (t: number) => t < 600 || t > 600 + busS;
  for (let t = 0; t <= 600 + busS + walkAfterS; t += 5) {
    seg.push([lat, -58, null, base + t]);
    lat += ((walking(t) ? 5 : 35) / 3.6) * 5 / 111_195;
    if (walking(t)) steps += (110 / 60) * 5;
    if (walking(t) && t % 30 === 0) samples.push(base + t, Math.round(steps));
  }
  return { segments: [seg], stepSamples: samples };
}

/** Cada prueba, una hora más tarde (el vigía mira cada 15 s como mucho). */
let base = T0;
function record(id: string, busS: number, kind = 'walk', walkAfterS = 0) {
  vi.setSystemTime((base + 600 + busS + walkAfterS) * 1000);
  useRecorder.setState({ status: 'recording', track: { id, activity: kind, ...walkThenBus(busS, base, walkAfterS) } });
}

describe('vigía del vehículo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    base += 3600;
    shown.length = 0;
    useRecorder.setState({ status: 'idle', track: null });
  });

  it('avisa una vez con cartel y notificación, y ofrece el corte al terminar', async () => {
    record('a', 30);
    await vi.waitFor(() => expect(useVehicleAlert.getState().trackId).toBe('a'));
    expect(useVehicleAlert.getState().hit).toBeNull();
    record('a', 240);
    await vi.waitFor(() => expect(useVehicleAlert.getState().hit).not.toBeNull());
    const hit = useVehicleAlert.getState().hit!;
    expect(hit.cutS).toBeLessThanOrEqual(base + 600);
    expect(shown).toHaveLength(1);
    expect(shown[0]!.url).toBe('#/training/live');
    expect(vehicleCutNow()).toEqual(hit);
    chooseVehicleCut();
    expect(useVehicleAlert.getState().chosen).toBe(true);
  });

  it('«Más tarde» vuelve a avisar a los 10 minutos', async () => {
    record('b', 240);
    await vi.waitFor(() => expect(useVehicleAlert.getState().hit).not.toBeNull());
    snoozeVehicle();
    expect(useVehicleAlert.getState().snoozeUntil).toBeGreaterThan(Date.now());
    record('b', 240 + 11 * 60);
    await vi.waitFor(() => expect(shown).toHaveLength(2));
    expect(useVehicleAlert.getState().snoozeUntil).toBe(0);
  });

  it('«Sigo a pie» no vuelve a avisar mientras siga en el vehículo, y queda guardado para esa grabación', async () => {
    record('c', 240);
    await vi.waitFor(() => expect(useVehicleAlert.getState().hit).not.toBeNull());
    dismissVehicle();
    expect(useVehicleAlert.getState().hit).toBeNull();
    record('c', 600);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(useVehicleAlert.getState().hit).toBeNull();
    expect(vehicleCutNow()).toBeNull();
    // Otra grabación arranca de cero; volver a la misma recupera el «Sigo a pie».
    useRecorder.setState({ status: 'idle', track: null });
    expect(useVehicleAlert.getState().dismissedAtS).toBeNull();
    record('c', 620);
    expect(useVehicleAlert.getState().dismissedAtS).not.toBeNull();
  });

  it('no vigila una salida en bici', async () => {
    record('d', 600, 'mtb');
    await Promise.resolve();
    expect(useVehicleAlert.getState().hit).toBeNull();
    expect(shown).toHaveLength(0);
  });

  it('si se baja y camina 2 minutos, el aviso sabe desde cuándo (lo de después va a ser otra sesión)', async () => {
    record('e', 240);
    await vi.waitFor(() => expect(useVehicleAlert.getState().hit).not.toBeNull());
    expect(useVehicleAlert.getState().hit!.resumeS).toBeUndefined();
    record('e', 240, 'walk', 60);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(useVehicleAlert.getState().hit!.resumeS).toBeUndefined();
    record('e', 240, 'walk', 200);
    await vi.waitFor(() => expect(useVehicleAlert.getState().hit!.resumeS).toBeDefined());
    const back = useVehicleAlert.getState().hit!.resumeS!;
    expect(back).toBeGreaterThan(base + 840);
    expect(back).toBeLessThanOrEqual(base + 880);
    expect(vehicleCutNow()!.resumeS).toBe(back);
  });
});
