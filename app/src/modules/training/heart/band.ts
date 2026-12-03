import { create } from 'zustand';
import { Capacitor } from '@capacitor/core';
import { useSettings } from '@/core/settings/settings';
import { useRecorder } from '@/modules/tracks/recorder';
import { BATTERY_LEVEL, BATTERY_SERVICE, HR_MEASUREMENT, HR_SERVICE, parseHeartRate, usable } from './hr';

/**
 * Banda de pulso por Bluetooth (pedido del dueño, 2026-12-02: una JetBlack con el perfil estándar de frecuencia cardíaca). En la APK, con
 * @capacitor-community/bluetooth-le (MIT); en la web, el mismo plugin usa Web Bluetooth (Chrome de Android y de escritorio; con la pantalla
 * prendida). Se recuerda la última banda y, si se corta, se reconecta sola mientras siga pedida; el hueco queda en la serie del recorrido.
 * Cada pulso que llega va a la pantalla y, si se está grabando, al recorrido (`useRecorder.heart`, una muestra cada 5 s).
 */
export type BandStatus = 'off' | 'connecting' | 'connected' | 'reconnecting';
export type BandError = 'unsupported' | 'cancelled' | 'denied' | 'disabled' | 'failed';

interface BandState {
  status: BandStatus;
  /** Último pulso que llegó y cuándo (ms). */
  bpm: number | null;
  at: number | null;
  /** La banda dice que no toca la piel. */
  noContact: boolean;
  battery: number | null;
  error: BandError | null;
  /** Elegir una banda (abre la lista del sistema o del navegador) y conectarla. */
  connect: () => Promise<void>;
  /** Volver a conectar la última banda, sin preguntar (si el sistema lo permite). */
  reconnect: () => Promise<void>;
  /** Cortar y no reconectar; con `forget`, olvidar la banda. */
  disconnect: (forget?: boolean) => Promise<void>;
}

/** Sin pulso por más de esto, lo que se muestra ya es viejo. */
export const STALE_MS = 10_000;
const RETRY_MS = [3_000, 5_000, 10_000, 20_000, 30_000];

export const bandSupported = (): boolean => Capacitor.isNativePlatform() || (typeof navigator !== 'undefined' && 'bluetooth' in navigator);

type Ble = typeof import('@capacitor-community/bluetooth-le').BleClient;
let ble: Ble | null = null;
let ready: Promise<Ble> | null = null;
/** El plugin se carga recién al usar la banda (no pesa en el arranque de la app). */
function client(): Promise<Ble> {
  ready ??= import('@capacitor-community/bluetooth-le').then(async (m) => {
    await m.BleClient.initialize();
    ble = m.BleClient;
    return m.BleClient;
  }).catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

let wanted = false;
let deviceId: string | null = null;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function errorOf(err: unknown): BandError {
  const msg = String((err as { message?: string })?.message ?? err).toLowerCase();
  if (/cancel|user/.test(msg) && !/permission/.test(msg)) return 'cancelled';
  if (/permission|denied|not allowed|notallowed/.test(msg)) return 'denied';
  if (/disabled|not enabled|bluetooth is off|turned off/.test(msg)) return 'disabled';
  if (/not available|unavailable|no bluetooth radio/.test(msg)) return 'unsupported';
  return 'failed';
}

function onValue(v: DataView): void {
  const r = parseHeartRate(v);
  if (!r) return;
  if (!usable(r)) {
    // Algunas bandas (la JetBlack, probado el 2026-12-03) no informan el contacto: cuando no leen el corazón mandan pulso 0.
    useBand.setState({ noContact: r.contact === false || r.bpm === 0 });
    return;
  }
  const at = Date.now();
  useBand.setState({ bpm: r.bpm, at, noContact: false });
  useRecorder.getState().heart(r.bpm, at);
}

async function attach(id: string): Promise<void> {
  const c = await client();
  await c.connect(id, () => onLost(id), { timeout: 15_000 });
  await c.startNotifications(id, HR_SERVICE, HR_MEASUREMENT, onValue);
  deviceId = id;
  retry = 0;
  useBand.setState({ status: 'connected', error: null });
  // La batería es opcional (no todas las bandas la dan).
  c.read(id, BATTERY_SERVICE, BATTERY_LEVEL)
    .then((d) => useBand.setState({ battery: d.getUint8(0) }))
    .catch(() => undefined);
}

function onLost(id: string): void {
  if (id !== deviceId) return;
  deviceId = null;
  if (!wanted) {
    useBand.setState({ status: 'off' });
    return;
  }
  useBand.setState({ status: 'reconnecting' });
  scheduleRetry();
}

function scheduleRetry(): void {
  if (retryTimer) clearTimeout(retryTimer);
  const wait = RETRY_MS[Math.min(retry++, RETRY_MS.length - 1)]!;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (wanted && !deviceId) void tryReconnect();
  }, wait);
}

async function tryReconnect(): Promise<void> {
  if (!wanted) return;
  try {
    await tryReconnectOnce();
  } catch {
    if (wanted) scheduleRetry();
  }
}

export const useBand = create<BandState>((set, get) => ({
  status: 'off',
  bpm: null,
  at: null,
  noContact: false,
  battery: null,
  error: null,

  async connect() {
    if (!bandSupported()) return set({ error: 'unsupported' });
    if (get().status === 'connecting') return;
    set({ status: 'connecting', error: null });
    try {
      const c = await client();
      const dev = await c.requestDevice({ services: [HR_SERVICE], optionalServices: [BATTERY_SERVICE] });
      wanted = true;
      await useSettings.getState().update({ hrBand: { id: dev.deviceId, name: dev.name ?? '' } });
      await attach(dev.deviceId);
    } catch (err) {
      wanted = !!deviceId;
      set({ status: deviceId ? 'connected' : 'off', error: errorOf(err) });
    }
  },

  async reconnect() {
    if (!bandSupported() || !useSettings.getState().settings.hrBand) return;
    if (deviceId || get().status === 'connecting') return;
    wanted = true;
    set({ status: 'connecting', error: null });
    retry = 0;
    try {
      await tryReconnectOnce();
    } catch (err) {
      set({ status: 'reconnecting', error: errorOf(err) === 'disabled' ? 'disabled' : null });
      scheduleRetry();
    }
  },

  async disconnect(forget = false) {
    wanted = false;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    const id = deviceId;
    deviceId = null;
    set({ status: 'off', bpm: null, at: null, battery: null, noContact: false });
    if (id && ble) {
      await ble.stopNotifications(id, HR_SERVICE, HR_MEASUREMENT).catch(() => undefined);
      await ble.disconnect(id).catch(() => undefined);
    }
    if (forget) await useSettings.getState().update({ hrBand: null });
  },
}));

async function tryReconnectOnce(): Promise<void> {
  const saved = useSettings.getState().settings.hrBand;
  if (!saved) throw new Error('no band');
  const c = await client();
  if (!Capacitor.isNativePlatform()) {
    const known = await c.getDevices([saved.id]).catch(() => []);
    if (!known.length) throw new Error('not known');
  }
  await attach(saved.id);
}

/** El pulso de ahora, o null si no hay o ya es viejo. */
export function freshBpm(s: Pick<BandState, 'bpm' | 'at'>, now = Date.now()): number | null {
  return s.bpm !== null && s.at !== null && now - s.at <= STALE_MS ? s.bpm : null;
}
