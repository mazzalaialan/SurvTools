import { useSettings } from '@/core/settings/settings';
import { PUBLIC_APP_URL } from '@/core/appUrl';
import { isNativePlatform } from '@/core/platform';
/** Cache Storage de los archivos de `public/data/` (paquetes por país, repetidoras oficiales). */
export const DATA_CACHE = 'vikarg-country';

export class CountryDataError extends Error {
  constructor() {
    super('country-data-unavailable');
    this.name = 'CountryDataError';
  }
}

export const keyUrl = (file: string) => new URL(`${import.meta.env.BASE_URL}data/${file}`, location.href).href;
/** Fecha de generación del archivo (`generatedAt`, AAAA-MM-DD); vacía si no tiene. */
const dateOf = (d: unknown): string => (d && typeof d === 'object' && 'generatedAt' in d ? String((d as { generatedAt: unknown }).generatedAt) : '');
const serverBase = () => useSettings.getState().settings.serverUrl?.trim().replace(/\/+$/, '') || null;

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

/**
 * El archivo tal como viene con la app. La app nativa (APK) solo trae los datos de Argentina: los de los demás países, si no están dentro, se
 * piden a la web publicada (https://mazzalaialan.github.io/SurvTools/data/…, que tiene todos). Capacitor puede contestar con la página de
 * inicio a un archivo que no existe: eso no cuenta como copia.
 */
async function fetchAppText(file: string): Promise<string | null> {
  const local = await fetchText(keyUrl(file));
  if (local !== null && /^[[{]/.test(local.trimStart().slice(0, 1))) return local;
  if (!isNativePlatform()) return local;
  const web = await fetchText(`${PUBLIC_APP_URL}data/${file}`);
  return web !== null && /^[[{]/.test(web.trimStart().slice(0, 1)) ? web : null;
}

/**
 * Un archivo de `data/` leído de la app SIN guardarlo (por ejemplo, los barrios populares de un país que se mira en el mapa pero no se
 * bajó: si se guardara, la app creería que ese país está a medio bajar). null si no se pudo.
 */
export async function peekDataFile<T>(file: string): Promise<T | null> {
  const text = await fetchAppText(file);
  try {
    return text === null ? null : (JSON.parse(text) as T);
  } catch {
    return null;
  }
}

async function fetchAppJson(file: string): Promise<unknown | null> {
  const text = await fetchAppText(file);
  try {
    return text === null ? null : (JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Qué dice un índice (`index.json`) de cada archivo: fecha de generación (vacía si no la tiene) y peso. */
export interface DataIndex {
  files: Record<string, { date: string; bytes: number }>;
}

const isIndex = (d: unknown): d is DataIndex => !!d && typeof d === 'object' && typeof (d as DataIndex).files === 'object' && (d as DataIndex).files !== null;

const INDEX_TTL_MS = 10 * 60_000;
let indexes: { at: number; app: DataIndex | null; server: DataIndex | null; serverBase: string | null } | null = null;

/**
 * Los índices de la app y del servidor propio (unos pocos KB cada uno): con ellos se sabe qué archivos guardados cambiaron sin bajarlos
 * enteros. Se guardan 10 minutos en memoria. Un servidor viejo sin índice da `null`.
 */
export async function loadIndexes(force = false): Promise<{ app: DataIndex | null; server: DataIndex | null }> {
  const server = serverBase();
  if (!force && indexes && indexes.serverBase === server && Date.now() - indexes.at < INDEX_TTL_MS) return indexes;
  const [app, srv] = await Promise.all([fetchJson(keyUrl('index.json')), server ? fetchJson(`${server}/api/data/index.json`) : null]);
  indexes = { at: Date.now(), app: isIndex(app) ? app : null, server: isIndex(srv) ? srv : null, serverBase: server };
  return indexes;
}

/** De dónde bajar la copia más nueva de un archivo según los índices; `null` si ninguna es más nueva que `storedDate`. */
export function newerSource(file: string, storedDate: string, idx: { app: DataIndex | null; server: DataIndex | null }): 'app' | 'server' | null {
  const app = idx.app?.files[file]?.date ?? '';
  const server = idx.server?.files[file]?.date ?? '';
  const best = server > app ? 'server' : 'app';
  const bestDate = best === 'server' ? server : app;
  return bestDate && bestDate > storedDate ? best : null;
}

const CHECKED = 'vikarg.data.legacyChecked';
const LEGACY_EVERY_MS = 24 * 3_600_000;
/** Los archivos sin fecha (o sin índice en ningún lado) se revisan como antes, pero como mucho una vez al día. */
function legacyDue(file: string): boolean {
  try {
    const all = JSON.parse(localStorage.getItem(CHECKED) ?? '{}') as Record<string, number>;
    if (Date.now() - (all[file] ?? 0) < LEGACY_EVERY_MS) return false;
    localStorage.setItem(CHECKED, JSON.stringify({ ...all, [file]: Date.now() }));
  } catch {
    /* sin almacenamiento: se revisa */
  }
  return true;
}

/** Revisión de siempre: baja la copia de la app y la del servidor y se queda con la más nueva (por fecha). */
async function refreshLegacy(file: string, current: unknown, cache: Cache, onFetch?: () => void): Promise<boolean> {
  if (!legacyDue(file)) return false;
  onFetch?.();
  const server = serverBase();
  const [fromApp, fromServer] = await Promise.all([fetchAppJson(file), server ? fetchJson(`${server}/api/data/${file}`) : null]);
  let best = current;
  // La de la app reemplaza si es más nueva o si ninguna tiene fecha (archivos viejos, como antes).
  if (fromApp && (dateOf(fromApp) > dateOf(best) || (!dateOf(fromApp) && !dateOf(best)))) best = fromApp;
  // La del servidor, solo si es más nueva.
  if (fromServer && dateOf(fromServer) > dateOf(best)) best = fromServer;
  if (best === current) return false;
  await cache.put(keyUrl(file), new Response(JSON.stringify(best), { headers: { 'content-type': 'application/json' } }));
  return true;
}

/**
 * Con conexión, actualiza un archivo guardado solo si hay una copia más nueva (la que viene con la app o la del servidor propio, que
 * vuelve a generar los paquetes cada mes, ver server/src/data/update-data.sh). Mira los índices (unos pocos KB) y baja únicamente el
 * archivo que cambió; sin índice, o si el archivo no tiene fecha, revisa a la antigua pero una vez al día. Devuelve si lo actualizó.
 */
async function refresh(file: string, current: unknown, cache: Cache | null, onFetch?: () => void): Promise<boolean> {
  if (!cache || !navigator.onLine) return false;
  const idx = await loadIndexes();
  const storedDate = dateOf(current);
  const known = idx.app?.files[file] ?? idx.server?.files[file];
  // Sin índice que lo conozca o sin fecha en el archivo: la revisión de siempre (una vez al día).
  if (!known || !storedDate || (!idx.app?.files[file]?.date && !idx.server?.files[file]?.date)) return refreshLegacy(file, current, cache, onFetch);
  const from = newerSource(file, storedDate, idx);
  if (!from) return false;
  onFetch?.();
  const fresh = await (from === 'server' ? fetchJson(`${serverBase()}/api/data/${file}`) : fetchAppJson(file));
  if (!fresh || dateOf(fresh) <= storedDate) return false;
  await cache.put(keyUrl(file), new Response(JSON.stringify(fresh), { headers: { 'content-type': 'application/json' } }));
  return true;
}

/** Actualiza ya (sin esperar a la revisión de cada 12 horas) un archivo guardado, si hay una copia más nueva. Para listas chicas que se
 * muestran enseguida (las zonas de rutas): `loadDataFile` devuelve la guardada y la renueva en segundo plano, así que sin esto la lista
 * nueva aparecía recién la vez siguiente. */
export async function refreshDataFile(file: string): Promise<boolean> {
  if (!('caches' in globalThis) || !navigator.onLine) return false;
  const cache = await caches.open(DATA_CACHE);
  const stored = await cache.match(keyUrl(file));
  const data = stored && (await stored.json().catch(() => null));
  if (!data) return false;
  // La fecha es solo el día: una lista regenerada el mismo día (la de AMBA sola y la de 25 zonas, ambas del 2026-12-14) no se veía
  // como más nueva. Como son listas chicas, se baja la del servidor y se cambia si es del mismo día o posterior y dice otra cosa.
  const server = serverBase();
  const fresh = server ? await fetchJson(`${server}/api/data/${file}`) : null;
  if (fresh && dateOf(fresh) >= dateOf(data) && JSON.stringify(fresh) !== JSON.stringify(data)) {
    await cache.put(keyUrl(file), new Response(JSON.stringify(fresh), { headers: { 'content-type': 'application/json' } }));
    return true;
  }
  return refresh(file, data, cache);
}

/** Cuántos archivos se están actualizando mientras una pantalla los espera (para la barra de `DataUpdatingBar`). */
let updating = 0;
const updatingListeners = new Set<() => void>();
function setUpdating(delta: number) {
  updating += delta;
  updatingListeners.forEach((l) => l());
}
export const updatingStore = {
  subscribe: (l: () => void) => (updatingListeners.add(l), () => void updatingListeners.delete(l)),
  get: () => updating > 0,
};

const REFRESHED = 'vikarg.data.refreshedAt';
/** Cada cuánto se revisa en bloque todo lo guardado (al abrir la app o al detectar un país). */
export const REFRESH_EVERY_MS = 12 * 3_600_000;

/**
 * Revisa los archivos de esta lista que ya están guardados y baja solo los que cambiaron (ver `refresh`). Como mucho una vez cada 12
 * horas, salvo `force`. Los que no están guardados no se bajan acá: eso lo hace `prefetchCountry`. Devuelve cuántos actualizó.
 */
export async function refreshStored(files: string[], force = false): Promise<number> {
  if (!('caches' in globalThis) || !navigator.onLine) return 0;
  try {
    if (!force && Date.now() - Number(localStorage.getItem(REFRESHED) ?? 0) < REFRESH_EVERY_MS) return 0;
    localStorage.setItem(REFRESHED, String(Date.now()));
  } catch {
    /* sin almacenamiento: se revisa igual */
  }
  const cache = await caches.open(DATA_CACHE);
  let updated = 0;
  for (const file of [...new Set(files)]) {
    const stored = await cache.match(keyUrl(file));
    if (!stored) continue;
    const data = await stored.json().catch(() => null);
    if (data && (await refresh(file, data, cache).catch(() => false))) updated++;
  }
  return updated;
}

/**
 * Un archivo de datos de `data/`: guardado si ya se bajó; si no, se baja y se
 * guarda. Con conexión, en segundo plano, se queda con la copia más nueva
 * (la de la app o la del servidor propio).
 */
export async function loadDataFile<T>(file: string): Promise<T> {
  const url = keyUrl(file);
  const cache = 'caches' in globalThis ? await caches.open(DATA_CACHE) : null;
  const stored = await cache?.match(url);
  if (stored) {
    const data = (await stored.json()) as T;
    // Si hay una copia más nueva (la de una APK recién instalada o la del servidor), se espera a tenerla, con la barra de «Actualizando
    // datos» arriba: antes se mostraba la vieja y la nueva recién al volver a entrar. Con red lenta, a los 8 s se sigue con la guardada y
    // la nueva queda para la próxima.
    let fetching = false;
    const updated = refresh(file, data, cache, () => {
      fetching = true;
      setUpdating(1);
    })
      .catch(() => false)
      .finally(() => fetching && setUpdating(-1));
    if (!(await Promise.race([updated, new Promise<false>((r) => setTimeout(() => r(false), 8_000))]))) return data;
    const fresh = await cache?.match(url);
    return fresh ? ((await fresh.json()) as T) : data;
  }
  // El texto de la app se guarda tal cual (sin volver a serializar: los archivos grandes, como la geología, tardaban en el hilo principal).
  const fromApp = await fetchAppText(file);
  let data: unknown = null;
  try {
    data = fromApp === null ? null : (JSON.parse(fromApp) as unknown);
  } catch {
    data = null;
  }
  let text = data === null ? null : fromApp;
  const server = serverBase();
  if (server && navigator.onLine) {
    const fromServer = await fetchJson(`${server}/api/data/${file}`);
    if (fromServer && dateOf(fromServer) > dateOf(data)) {
      data = fromServer;
      text = null;
    }
  }
  if (data === null) throw new CountryDataError();
  await cache?.put(url, new Response(text ?? JSON.stringify(data), { headers: { 'content-type': 'application/json' } }));
  return data as T;
}

/**
 * Baja del servidor propio un archivo que la app no trae (por ejemplo, las calles de una provincia: hasta 13 MB) y lo guarda tal cual, sin
 * volver a serializarlo. Con un plazo largo: en el celular, con poca señal, 30 s no alcanzan. Devuelve si quedó guardado.
 */
export async function downloadServerFile(file: string, timeoutMs = 10 * 60_000): Promise<boolean> {
  const server = serverBase();
  if (!server || !('caches' in globalThis)) return false;
  let text: string;
  try {
    const res = await fetch(`${server}/api/data/${file}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return false;
    text = await res.text();
    if (!dateOf(JSON.parse(text))) return false;
  } catch {
    return false;
  }
  await (await caches.open(DATA_CACHE)).put(keyUrl(file), new Response(text, { headers: { 'content-type': 'application/json' } }));
  return true;
}

const DATE_HEADER = 'x-vikarg-date';

/**
 * Baja del servidor propio un archivo binario (el grafo de rutas en auto, maps/routing) y lo guarda con `date` (la fecha de su lista) en
 * un encabezado, porque no tiene un `generatedAt` adentro. El servidor lo manda comprimido y el navegador lo descomprime solo. Si `valid`
 * lo rechaza, no se guarda.
 */
export async function downloadServerBinary(file: string, date: string, valid: (b: ArrayBuffer) => boolean, timeoutMs = 10 * 60_000): Promise<boolean> {
  const server = serverBase();
  if (!server || !('caches' in globalThis)) return false;
  let body: ArrayBuffer;
  try {
    const res = await fetch(`${server}/api/data/${file}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return false;
    body = await res.arrayBuffer();
    if (!valid(body)) return false;
  } catch {
    return false;
  }
  await (await caches.open(DATA_CACHE)).put(keyUrl(file), new Response(body, { headers: { 'content-type': 'application/octet-stream', [DATE_HEADER]: date } }));
  return true;
}

/** Un binario guardado con downloadServerBinary, o null. */
export async function readStoredBinary(file: string): Promise<ArrayBuffer | null> {
  if (!('caches' in globalThis)) return null;
  const res = await (await caches.open(DATA_CACHE)).match(keyUrl(file));
  return res ? res.arrayBuffer() : null;
}

/** Fecha con la que se guardó un binario: null si no está guardado. */
export async function storedBinaryDate(file: string): Promise<string | null> {
  if (!('caches' in globalThis)) return null;
  const res = await (await caches.open(DATA_CACHE)).match(keyUrl(file));
  return res ? (res.headers.get(DATE_HEADER) ?? '') : null;
}

/**
 * Un archivo guardado, sin revisar si hay uno más nuevo (`loadDataFile` lo actualiza solo en segundo plano: con las calles de una provincia
 * serían megas sin que nadie los pida; esas se actualizan a mano). `null` si no está guardado.
 */
export async function readStoredFile<T>(file: string): Promise<T | null> {
  if (!('caches' in globalThis)) return null;
  const res = await (await caches.open(DATA_CACHE)).match(keyUrl(file));
  return res ? ((await res.json()) as T) : null;
}

/** ¿Hay un servidor propio configurado? (las descargas que solo están ahí no se ofrecen sin él). */
export const hasServer = (): boolean => !!serverBase();

/** Borra la copia guardada de un archivo de `data/` (p. ej. si quedó con un formato viejo): la próxima carga lo vuelve a bajar. */
export async function forgetDataFile(file: string): Promise<void> {
  if ('caches' in globalThis) await (await caches.open(DATA_CACHE)).delete(keyUrl(file));
}

/**
 * Fecha de generación (`generatedAt`) de un archivo guardado, leyendo solo los primeros bytes (el campo está al comienzo de todos los
 * paquetes): `null` si no está guardado, cadena vacía si no trae fecha.
 */
export async function storedDate(file: string): Promise<string | null> {
  if (!('caches' in globalThis)) return null;
  const res = await (await caches.open(DATA_CACHE)).match(keyUrl(file));
  if (!res) return null;
  if (!res.body) return dateOf(await res.json().catch(() => null));
  const reader = res.body.getReader();
  let head = '';
  const decoder = new TextDecoder();
  try {
    while (head.length < 1024) {
      const { done, value } = await reader.read();
      if (done) break;
      head += decoder.decode(value, { stream: true });
      if (/"generatedAt":"\d{4}-\d{2}-\d{2}[^"]*"/.test(head)) break;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  // Con hora o sin ella (los paquetes nuevos traen «2026-12-04T14:59:54Z»; antes solo se reconocía la fecha y daba vacío).
  return /"generatedAt":"(\d{4}-\d{2}-\d{2}[^"]*)"/.exec(head)?.[1] ?? '';
}

export type FileState = 'ok' | 'stale' | 'missing';

/**
 * Cómo está cada archivo en este dispositivo: `missing` (no se bajó), `stale` (hay una copia más nueva en la app o en el servidor propio
 * según los índices) u `ok`. Sin conexión no se puede saber si hay algo más nuevo: queda `ok` si está guardado. Un archivo que ningún
 * índice conoce (no existe para ese país) cuenta como `ok`.
 */
export async function fileStates(files: string[], force = false): Promise<Record<string, FileState>> {
  const idx = navigator.onLine ? await loadIndexes(force) : { app: null, server: null };
  const haveIndex = !!(idx.app || idx.server);
  const out: Record<string, FileState> = {};
  for (const file of files) {
    const known = !!(idx.app?.files[file] || idx.server?.files[file]);
    const date = await storedDate(file);
    if (date === null) out[file] = haveIndex && !known ? 'ok' : 'missing';
    else out[file] = date && haveIndex && newerSource(file, date, idx) ? 'stale' : 'ok';
  }
  return out;
}

/** ¿Ya está guardado este archivo de `data/`? (sin leerlo) */
export async function hasDataFile(file: string): Promise<boolean> {
  if (!('caches' in globalThis)) return false;
  return !!(await (await caches.open(DATA_CACHE)).match(keyUrl(file)));
}

/**
 * Datos que vienen dentro de la app (por ejemplo, los parques de Argentina):
 * si el servidor propio tiene una copia más nueva, se guarda y se usa esa.
 */
export async function preferNewer<T>(file: string, bundled: T): Promise<T> {
  const cache = 'caches' in globalThis ? await caches.open(DATA_CACHE) : null;
  const stored = await cache?.match(keyUrl(file));
  let best: T = bundled;
  if (stored) {
    const data = (await stored.json().catch(() => null)) as T | null;
    if (data && dateOf(data) > dateOf(bundled)) best = data;
  }
  const server = serverBase();
  if (cache && server && navigator.onLine) {
    // Primero el índice del servidor (pocos KB): el archivo se baja solo si allá hay uno más nuevo (los datos de emergencia de Argentina
    // pesan 2 MB). Un servidor viejo sin índice: se baja como antes.
    const current = dateOf(best);
    void loadIndexes()
      .then(({ server: idx }) => (idx ? (idx.files[file]?.date ?? '') > current : true))
      .then((worth) => (worth ? fetchJson(`${server}/api/data/${file}`) : null))
      .then((c) => (c && dateOf(c) > current ? cache.put(keyUrl(file), new Response(JSON.stringify(c), { headers: { 'content-type': 'application/json' } })) : undefined))
      .catch(() => undefined);
  }
  return best;
}
