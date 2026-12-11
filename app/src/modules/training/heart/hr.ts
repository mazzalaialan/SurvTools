import type { HrZone } from '../tools';

/**
 * Pulso de una banda de pecho (perfil estándar de frecuencia cardíaca de Bluetooth, servicio 0x180D): lectura del dato que manda la banda
 * y cuentas sobre la serie guardada. Todo local, sin conexión.
 *
 * La serie va en el recorrido (`Track.heart`) como números planos [hora, pulso, hora, pulso, …] (hora en segundos desde 1970, como los
 * puntos del GPS): una muestra cada `SAMPLE_EVERY_S`, también parado (el GPS no suma puntos si no te movés). El pulso de cada punto del
 * recorrido sale de la muestra más cercana en el tiempo (`hrAt`), y así va en el GPX y el TCX.
 */
export const HR_SERVICE = '0000180d-0000-1000-8000-00805f9b34fb';
export const HR_MEASUREMENT = '00002a37-0000-1000-8000-00805f9b34fb';
export const BATTERY_SERVICE = '0000180f-0000-1000-8000-00805f9b34fb';
export const BATTERY_LEVEL = '00002a19-0000-1000-8000-00805f9b34fb';

/** Cada cuánto se guarda una muestra mientras se graba. */
export const SAMPLE_EVERY_S = 5;
/** Más que esto sin muestras es un hueco (banda desconectada o sin contacto): no se une con una línea ni cuenta para el promedio. */
export const GAP_S = 15;

export interface HrReading {
  bpm: number;
  /** La banda dice si toca la piel (null si no lo informa). Sin contacto, el número no sirve. */
  contact: boolean | null;
  /** Intervalos entre latidos (ms), si los manda. */
  rr: number[];
}

/** Lee la «Heart Rate Measurement» (0x2A37): banderas, pulso de 8 o 16 bits, energía (se salta) e intervalos RR (1/1024 s). */
export function parseHeartRate(v: DataView): HrReading | null {
  if (v.byteLength < 2) return null;
  const flags = v.getUint8(0);
  const wide = (flags & 0x01) !== 0;
  if (wide && v.byteLength < 3) return null;
  const bpm = wide ? v.getUint16(1, true) : v.getUint8(1);
  const contact = (flags & 0x04) !== 0 ? (flags & 0x02) !== 0 : null;
  let i = wide ? 3 : 2;
  if (flags & 0x08) i += 2; // energía gastada
  const rr: number[] = [];
  if (flags & 0x10) for (; i + 1 < v.byteLength; i += 2) rr.push(Math.round((v.getUint16(i, true) * 1000) / 1024));
  return { bpm, contact, rr };
}

/** Un pulso que se puede guardar: con contacto (o sin el dato) y entre 25 y 250 latidos por minuto. */
export const usable = (r: HrReading): boolean => r.contact !== false && r.bpm >= 25 && r.bpm <= 250;

/** Suma una muestra si pasaron `SAMPLE_EVERY_S` desde la última (devuelve la misma serie si no). */
export function appendSample(series: number[] | undefined, t: number, bpm: number, everyS = SAMPLE_EVERY_S): number[] {
  const s = series ?? [];
  const last = s.length >= 2 ? s[s.length - 2]! : -Infinity;
  if (t - last < everyS) return s;
  return [...s, Math.round(t), Math.round(bpm)];
}

export interface HeartSummary {
  avg: number;
  max: number;
  /** Segundos en cada zona (1 a 5; debajo de la 1 cuenta como 1, arriba de la 5 como 5). */
  zoneS: number[] | null;
  /** Segundos con dato (sin los huecos). */
  coveredS: number;
}

/** Zona (1 a 5) de un pulso. */
export function zoneOf(bpm: number, zones: HrZone[]): number {
  for (let i = zones.length - 1; i >= 0; i--) if (bpm >= zones[i]!.fromBpm) return zones[i]!.n;
  return 1;
}

/** Promedio pesado por el tiempo (cada muestra vale hasta la siguiente, sin cruzar huecos), máximo y tiempo por zona. */
export function heartSummary(series: number[] | undefined, zones: HrZone[] | null = null): HeartSummary | null {
  if (!series || series.length < 2) return null;
  let sum = 0, covered = 0, max = 0;
  const zoneS = zones ? [0, 0, 0, 0, 0] : null;
  for (let i = 0; i < series.length; i += 2) {
    const t = series[i]!, bpm = series[i + 1]!;
    max = Math.max(max, bpm);
    const next = series[i + 2];
    const dt = next !== undefined && next - t <= GAP_S ? next - t : SAMPLE_EVERY_S;
    sum += bpm * dt;
    covered += dt;
    if (zoneS && zones) zoneS[zoneOf(bpm, zones) - 1]! += dt;
  }
  return { avg: Math.round(sum / covered), max, zoneS, coveredS: covered };
}

/** El pulso de la muestra más cercana a la hora `t`, si está a menos de `GAP_S` (para cada punto del recorrido al exportar). */
export function hrAt(series: number[] | undefined, t: number): number | null {
  if (!series || series.length < 2) return null;
  let lo = 0, hi = series.length / 2 - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid * 2]! < t) lo = mid + 1;
    else hi = mid;
  }
  let best: number | null = null, bestD = Infinity;
  for (const k of [lo - 1, lo]) {
    if (k < 0 || k * 2 >= series.length) continue;
    const d = Math.abs(series[k * 2]! - t);
    if (d < bestD) (bestD = d), (best = series[k * 2 + 1]!);
  }
  return bestD <= GAP_S ? best : null;
}

/** Tramos sin huecos, para dibujar: [[hora, pulso], …] por tramo. */
export function heartRuns(series: number[] | undefined): [number, number][][] {
  const out: [number, number][][] = [];
  if (!series) return out;
  for (let i = 0; i < series.length; i += 2) {
    const p: [number, number] = [series[i]!, series[i + 1]!];
    const run = out.at(-1);
    if (run && p[0] - run.at(-1)![0] <= GAP_S) run.push(p);
    else out.push([p]);
  }
  return out;
}

/** Sin las muestras de los descansos que se recortaron al guardar (mismas horas que los puntos, ver tracks/idle.ts). */
export function trimHeart(series: number[], spans: { from: number; to: number; tail: boolean }[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < series.length; i += 2) {
    const t = series[i]!;
    if (spans.some((sp) => t >= sp.from && (sp.tail || t <= sp.to))) continue;
    out.push(t, series[i + 1]!);
  }
  return out;
}

/** Cuánto dura la ventana para medir el reposo (s) y cuántas lecturas tiene que tener como mínimo (la banda manda una por segundo). */
export const REST_WINDOW_S = 60;
const REST_MIN_SAMPLES = 45;
/** El reposo medido se renueva: pasado este tiempo, la medición nueva lo reemplaza aunque sea más alta. */
export const REST_RENEW_MS = 30 * 86_400_000;

/**
 * Pulso en reposo medido con la banda (pedido del dueño, 2026-12-03: que no haya que cargarlo a mano): el promedio más bajo de un minuto
 * seguido, con al menos 45 lecturas y sin huecos. Mirando «Pulso en vivo» sentado o acostado da el reposo; si la persona se mueve, el
 * número sale más alto y la próxima medición más baja lo corrige.
 */
export function restFromSeries(series: number[] | undefined): number | null {
  if (!series || series.length < REST_MIN_SAMPLES * 2) return null;
  let best: number | null = null;
  let from = 0;
  let sum = 0;
  for (let i = 0; i < series.length; i += 2) {
    // Un hueco reinicia la ventana.
    if (i > 0 && series[i]! - series[i - 2]! > GAP_S) {
      from = i;
      sum = 0;
    }
    sum += series[i + 1]!;
    while (series[i]! - series[from]! > REST_WINDOW_S) {
      sum -= series[from + 1]!;
      from += 2;
    }
    const n = (i - from) / 2 + 1;
    if (n >= REST_MIN_SAMPLES && series[i]! - series[from]! >= REST_WINDOW_S - 5) {
      const avg = Math.round(sum / n);
      if (best === null || avg < best) best = avg;
    }
  }
  return best !== null && best >= 30 && best <= 120 ? best : null;
}

/** Si el reposo medido reemplaza al guardado: si no había, si es más bajo o si el guardado ya tiene más de 30 días. */
export function newRest(prev: number | null, prevAt: string | null, measured: number | null, now = Date.now()): boolean {
  if (measured === null) return false;
  if (prev === null || prevAt === null) return true;
  return measured < prev || now - Date.parse(prevAt) > REST_RENEW_MS;
}

/**
 * Máximo medido en una sesión, a prueba de lecturas falsas (un roce de la banda puede dar un pico suelto): el pulso más alto que se
 * mantuvo en dos muestras seguidas (unos 5 s). null si no hay o si no es creíble.
 */
export function sustainedMax(series: number[] | undefined): number | null {
  if (!series) return null;
  let best: number | null = null;
  for (let i = 2; i < series.length; i += 2) {
    if (series[i]! - series[i - 2]! > GAP_S) continue;
    const v = Math.min(series[i - 1]!, series[i + 1]!);
    if (best === null || v > best) best = v;
  }
  return best !== null && best > 100 && best < 230 ? best : null;
}

/**
 * Junta a la serie del recorrido las muestras que guardó el lado nativo con la app cerrada (`[ms, lpm, …]`): ordena todo por hora y deja
 * una cada 5 s como mínimo, así lo que llegó por los dos lados mientras la app estaba abierta no queda repetido.
 */
export function mergeHeart(series: number[] | undefined, extraMs: number[], everyS = SAMPLE_EVERY_S): number[] | undefined {
  if (!extraMs.length) return series;
  const all: [number, number][] = [];
  for (let i = 0; i + 1 < (series?.length ?? 0); i += 2) all.push([series![i]!, series![i + 1]!]);
  for (let i = 0; i + 1 < extraMs.length; i += 2) all.push([Math.round(extraMs[i]! / 1000), extraMs[i + 1]!]);
  all.sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  for (const [t, b] of all) {
    if (out.length && t - out[out.length - 2]! < everyS - 0.5) continue;
    out.push(t, b);
  }
  return out;
}

/** Cuánto se busca la banda antes de cada reconexión (Android, band.ts). */
const SCAN_MS = 12_000;

/**
 * Android: antes de reconectar hay que VER la banda en un escaneo. La JetBlack usa una dirección aleatoria estática y, si Android no la
 * vio hace poco, la toma como pública y la conexión queda esperando sin fin: el 2026-12-08 no conectó hasta que el dueño abrió la app
 * original de la banda (que escanea). `false` si no apareció en `ms` (apagada, lejos o sin contacto con la piel): se reintenta después.
 */
export function scanFor(
  c: { requestLEScan(o: { services: string[] }, cb: (r: { device: { deviceId: string } }) => void): Promise<void>; stopLEScan(): Promise<void> },
  id: string,
  ms = SCAN_MS,
): Promise<boolean> {
  return new Promise((resolve) => {
    let over = false;
    const done = (found: boolean) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      void c.stopLEScan().catch(() => undefined);
      resolve(found);
    };
    const timer = setTimeout(() => done(false), ms);
    c.requestLEScan({ services: [HR_SERVICE] }, (r) => {
      if (r.device.deviceId === id) done(true);
    }).catch(() => done(false));
  });
}
