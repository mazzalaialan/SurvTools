import type { LatLon } from '@/core/geo/geo';
import { DATA_CACHE, keyUrl, storedBinaryDate } from '@/modules/emergency/dataFile';
import { loadPopular } from '../popular';
import type { Ring } from './avoid';
import { useRouteStore } from './pack';
import type { CarRoute } from './search';

/** Mensajes al worker de rutas (worker.ts) y su respuesta. */
export type WorkerIn =
  /** El worker lee el binario guardado (caché `cache`, dirección `url`): no pasa por la pantalla principal. */
  | { type: 'load'; file: string; cache: string; url: string }
  | { type: 'drop'; file: string }
  | { type: 'zones'; rings: Ring[] }
  | { type: 'warm'; margin: number | null }
  | { type: 'splice'; id: number; a: CarRoute; b: CarRoute; tap: LatLon; margin: number | null }
  | { type: 'route'; id: number; from: LatLon; to: LatLon; margin: number | null; alts: boolean };

/** 'shared': el tramo tocado ya es de la ruta (al combinar tramos). */
export type RouteError = 'noPack' | 'outside' | 'noRoute' | 'shared';
export interface WorkerOut {
  id: number;
  /** La mejor primero y después las alternativas (vacía si hubo error). */
  routes: CarRoute[];
  error: RouteError | null;
  /** La mejor sola: las alternativas llegan en otro mensaje con el mismo id. */
  more?: boolean;
  /** Milisegundos por parte (abrir, unir, calle, barrios, buscar). */
  ms?: Record<string, number>;
}

let worker: Worker | null = null;
/** Zonas que tiene el worker, con la fecha con que estaban guardadas (si se bajan de nuevo, se le mandan otra vez). */
const sent = new Map<string, string>();
let zonesSent = false;
let nextId = 1;
const waiting = new Map<number, (r: WorkerOut) => void>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<WorkerOut>) => {
      waiting.get(data.id)?.(data);
      if (!data.more) waiting.delete(data.id);
    };
    // Si el worker se cae (por ejemplo, sin memoria), nadie queda esperando y el próximo cálculo arranca uno nuevo.
    worker.onerror = () => {
      for (const [id, done] of waiting) done({ id, routes: [], error: 'noRoute' });
      waiting.clear();
      worker?.terminate();
      worker = null;
      sent.clear();
      zonesSent = false;
    };
  }
  return worker;
}

/** Pone al día las zonas bajadas en el worker. */
async function syncZones(w: Worker) {
  // Sin preguntar al servidor y una vez por sesión (bajar o borrar una zona la vuelve a mirar): en cada ruta tardaba 1,5 a 6 s al abrir la app.
  // La lista se renueva en País, donde se ofrece «Ir en auto» (useHasRouteZone) y sola cada 12 horas con Wi-Fi (updateRouteZones).
  if (!Object.keys(useRouteStore.getState().regions).length) await useRouteStore.getState().check(false);
  const ready = Object.entries(useRouteStore.getState().regions).filter(([, s]) => s !== 'missing').map(([f]) => f);
  for (const f of [...sent.keys()]) if (!ready.includes(f)) (w.postMessage({ type: 'drop', file: f } satisfies WorkerIn), sent.delete(f));
  for (const f of ready) {
    const date = (await storedBinaryDate(f)) ?? '';
    if (sent.get(f) === date) continue;
    w.postMessage({ type: 'load', file: f, cache: DATA_CACHE, url: keyUrl(f) } satisfies WorkerIn);
    sent.set(f, date);
  }
}

/** Anillos exteriores de los barrios populares (avoid.ts no usa los agujeros). */
async function sendPopular(w: Worker, near: LatLon) {
  const packs = await loadPopular(near);
  const rings: Ring[] = packs.flatMap((p) =>
    p.features.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map((poly) => poly[0])) as Ring[]),
  );
  // Sin ningún paquete de barrios todavía, se vuelve a probar en el próximo cálculo.
  if (!rings.length) return;
  w.postMessage({ type: 'zones', rings } satisfies WorkerIn);
  zonesSent = true;
}

let syncing: Promise<void> | null = null, popular: Promise<void> | null = null;
/** Zonas y barrios al día en el worker; si ya se está haciendo (precalentar y pedir la ruta a la vez), se espera ese mismo. */
async function prepare(w: Worker, near: LatLon | null, margin: number | null) {
  await (syncing ??= syncZones(w).finally(() => (syncing = null)));
  if (margin && near && !zonesSent) await (popular ??= sendPopular(w, near).finally(() => (popular = null)));
}

/**
 * Al abrir «En auto», antes de elegir el destino: lee, abre y une las zonas y arma la grilla y la penalidad de los barrios, así la primera ruta
 * no espera eso (en el Motorola, ~18 s con AMBA y la red del país, 2026-12-15).
 */
export async function warmCarRoutes(near: LatLon | null, margin: number | null) {
  const w = getWorker();
  await prepare(w, near, margin);
  w.postMessage({ type: 'warm', margin } satisfies WorkerIn);
}

/**
 * Ruta en auto sin conexión entre dos puntos; `margin` (m) esquiva los barrios populares, null no esquiva. Con `alts`, `onBest` recibe la mejor
 * apenas está y la promesa se cumple con las alternativas (la mejor es el mismo objeto, para que el guiado no arranque de nuevo).
 */
export async function planCarRoute(from: LatLon, to: LatLon, margin: number | null, alts = true, onBest?: (r: WorkerOut) => void): Promise<WorkerOut> {
  const w = getWorker();
  const t0 = performance.now();
  await prepare(w, from, margin);
  const read = Math.round(performance.now() - t0);
  const id = nextId++;
  return new Promise((resolve) => {
    let first: WorkerOut | null = null;
    waiting.set(id, (r) => {
      console.info(`[rutas] leer ${read} ms`, JSON.stringify(r.ms), `total ${Math.round(performance.now() - t0)} ms`);
      if (r.more) return void ((first = r), onBest?.(r));
      if (first && r.routes.length) r.routes[0] = first.routes[0]!;
      resolve(r);
    });
    w.postMessage({ type: 'route', id, from: { lat: from.lat, lon: from.lon }, to: { lat: to.lat, lon: to.lon }, margin, alts } satisfies WorkerIn);
  });
}

/** La ruta `a` con el tramo de `b` que pasa por `tap` (sin búsqueda); `routes` vacío si no se puede empalmar ahí. */
export function spliceCarRoute(a: CarRoute, b: CarRoute, tap: LatLon, margin: number | null): Promise<WorkerOut> {
  const w = getWorker();
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    w.postMessage({ type: 'splice', id, a, b, tap: { lat: tap.lat, lon: tap.lon }, margin } satisfies WorkerIn);
  });
}
