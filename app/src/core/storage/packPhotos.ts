import { useEffect, useState } from 'react';
import { unzipSync } from 'fflate';
import { PUBLIC_APP_URL } from '@/core/appUrl';
import { isNativePlatform } from '@/core/platform';
import { useSettings } from '@/core/settings/settings';
import SIZES from '@/modules/emergency/data-sizes.json';
import MANIFEST from './pack-photos.json';

/**
 * Fotos de los paquetes que se bajan aparte (Plantas silvestres, Hongos, Fauna, Pesca): viajan en un ZIP junto con su paquete
 * (`data/<carpeta>-fotos.zip`, scripts/pack-photos.mjs; la carpeta es una sola para todos los países) y se guardan en el teléfono (Cache Storage `vikarg-photos`), no dentro de la
 * app (decisión del dueño, 2026-11-30: eran 41 de los 80 MB de la APK y la web las guardaba todas al instalarse). Con el paquete bajado,
 * las fotos se ven sin conexión; sin él, se piden a internet como antes.
 */
export const PHOTO_CACHE = 'vikarg-photos';
/** Carpetas de fotos que van con su paquete (las de Huerta y Granja siguen dentro de la app: esas secciones no tienen paquete). */
export const PACK_PHOTO_DIRS = ['plants', 'fungi', 'fauna', 'fish'] as const;
export type PackPhotoDir = (typeof PACK_PHOTO_DIRS)[number];
export const photosZip = (dir: PackPhotoDir) => `${dir}-fotos.zip`;

const base = () => import.meta.env.BASE_URL;
const photoUrl = (dir: string, name: string) => new URL(`${base()}${dir}/${name}`, location.href).href;
/**
 * Lista de las fotos guardadas de una carpeta (nombre → [huella, bytes]), la misma forma que `pack-photos.json`. Se va escribiendo a
 * medida que baja cada foto: si la descarga se corta, la próxima sigue con lo que falta.
 */
const storedUrl = (dir: PackPhotoDir) => new URL(`${base()}${dir}/.fotos-guardadas.json`, location.href).href;
type PhotoList = Record<string, [string, number]>;
/** Las fotos que tiene esta versión de la app (scripts/pack-photos.mjs). */
export const currentPhotos = (dir: PackPhotoDir): PhotoList => (MANIFEST as unknown as Record<string, PhotoList>)[dir] ?? {};
const zipBytes = (dir: PackPhotoDir): number => (SIZES as Record<string, number>)[photosZip(dir)] ?? 0;
/** Cuántas fotos sueltas se piden a la vez. */
const PARALLEL = 6;
/** Si lo que falta pasa de esta parte del ZIP, conviene bajar el ZIP entero (un pedido en lugar de cientos). */
const ZIP_WHEN = 0.6;

async function storedPhotos(dir: PackPhotoDir): Promise<PhotoList> {
  if (!('caches' in globalThis)) return {};
  try {
    const res = await (await caches.open(PHOTO_CACHE)).match(storedUrl(dir));
    const d = res ? ((await res.json()) as unknown) : null;
    return d && typeof d === 'object' && !Array.isArray(d) ? (d as PhotoList) : {};
  } catch {
    return {};
  }
}
const saveStored = (cache: Cache, dir: PackPhotoDir, list: PhotoList) => cache.put(storedUrl(dir), new Response(JSON.stringify(list), { headers: { 'content-type': 'application/json' } }));

/**
 * Las fotos que se quieren de una carpeta: las que nombran los paquetes bajados (Fauna: las de las especies de cada país, así dos países
 * que comparten el puma lo bajan una vez). `null`: todas las de la carpeta (Plantas, Hongos, Pesca, que todavía no se separan por país).
 */
export type WantedPhotos = ReadonlySet<string> | null;

/** Las fotos de esta versión que se quieren (todas, o las pedidas que existen). */
const wantedOf = (dir: PackPhotoDir, wanted: WantedPhotos): PhotoList => {
  const cur = currentPhotos(dir);
  return wanted ? Object.fromEntries(Object.entries(cur).filter(([n]) => wanted.has(n))) : cur;
};

/**
 * Qué falta bajar de una carpeta: las fotos pedidas nuevas o cambiadas (por su huella) y su peso, y las guardadas que ya no están o que
 * ya no se piden. Si falta casi todo (o es la primera vez y se quiere la carpeta entera), el ZIP entero (`full`; de él se guardan solo
 * las pedidas).
 */
export async function pendingPhotos(dir: PackPhotoDir, wanted: WantedPhotos = null): Promise<{ full: boolean; names: string[]; removed: string[]; bytes: number }> {
  const cur = wantedOf(dir, wanted);
  const st = await storedPhotos(dir);
  const names = Object.keys(cur).filter((n) => st[n]?.[0] !== cur[n]![0]);
  const removed = Object.keys(st).filter((n) => !cur[n]);
  const bytes = names.reduce((t, n) => t + cur[n]![1], 0);
  // La primera vez, el ZIP (un pedido en lugar de cientos), salvo que se pida solo una parte chica de la carpeta: los 17 mariscos de
  // Pesca, con foto en la carpeta de Fauna, no bajan los 15 MB de Fauna.
  const full = names.length > 0 && ((!wanted && !Object.keys(st).length) || bytes > ZIP_WHEN * zipBytes(dir));
  return { full, names, removed, bytes: full ? zipBytes(dir) : bytes };
}

const typeOf = (name: string) => (name.endsWith('.webp') ? 'image/webp' : name.endsWith('.png') ? 'image/png' : name.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream');
const putPhoto = (cache: Cache, dir: PackPhotoDir, name: string, bytes: Uint8Array) =>
  cache.put(photoUrl(dir, name), new Response(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: typeOf(name) }), { headers: { 'content-type': typeOf(name) } }));

/**
 * El servidor propio, si hay uno configurado: sirve la app compilada (APP_DIR, ver server/src/app.ts), así que tiene las mismas fotos y
 * los mismos ZIP que la web (filosofía: lo propio primero; la web publicada queda de respaldo). Puede tener otra versión de la app: por
 * eso lo que viene de él se verifica (el peso del ZIP, la huella de cada foto) y, si no coincide, se pide a la web.
 */
const serverBase = () => useSettings.getState().settings.serverUrl?.trim().replace(/\/+$/, '') || null;

async function sha12(bytes: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes as Uint8Array<ArrayBuffer>));
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

/** Pide un archivo a cada dirección en orden y devuelve el primero que pase `ok`. */
async function firstOk(urls: { url: string; ok: (res: Response, bytes: Uint8Array) => boolean | Promise<boolean> }[], ms: number): Promise<Uint8Array | null> {
  for (const { url, ok } of urls) {
    try {
      const res = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(ms) });
      if (!res.ok) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (await ok(res, bytes)) return bytes;
    } catch {
      /* se prueba la siguiente */
    }
  }
  return null;
}

/** Los bytes del ZIP: del servidor propio, de la propia app (web) o de la web publicada (la APK no los trae). */
async function fetchZip(dir: PackPhotoDir): Promise<Uint8Array> {
  const file = photosZip(dir);
  // Capacitor puede contestar la página de inicio a un archivo que no existe: un ZIP empieza con «PK».
  const isZip = (_: Response, b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;
  const server = serverBase();
  const bytes = await firstOk(
    [
      ...(server ? [{ url: `${server}/data/${file}`, ok: (r: Response, b: Uint8Array) => isZip(r, b) && b.length === zipBytes(dir) }] : []),
      ...(isNativePlatform() ? [] : [{ url: new URL(`${base()}data/${file}`, location.href).href, ok: isZip }]),
      ...(isNativePlatform() ? [{ url: `${PUBLIC_APP_URL}data/${file}`, ok: isZip }] : []),
    ],
    120_000,
  );
  if (!bytes) throw new Error('photos-unavailable');
  return bytes;
}

/** Una foto suelta: del servidor propio, de la propia app (web) o de la web publicada (la APK no las trae). */
async function fetchPhoto(dir: PackPhotoDir, name: string): Promise<Uint8Array> {
  // Tiene que ser una imagen (Capacitor o un servidor pueden contestar la página de inicio a un archivo que no existe).
  const isImage = (r: Response) => (r.headers.get('content-type') ?? '').startsWith('image/');
  const want = currentPhotos(dir)[name]?.[0];
  const server = serverBase();
  const bytes = await firstOk(
    [
      ...(server ? [{ url: `${server}/${dir}/${name}`, ok: async (r: Response, b: Uint8Array) => isImage(r) && !!want && (await sha12(b)) === want }] : []),
      { url: isNativePlatform() ? `${PUBLIC_APP_URL}${dir}/${name}` : photoUrl(dir, name), ok: isImage },
    ],
    60_000,
  );
  if (!bytes) throw new Error('photo-unavailable');
  return bytes;
}

/**
 * Deja al día las fotos de un paquete: la primera vez baja el ZIP entero; después, solo las fotos nuevas o cambiadas, de a una, y borra
 * las que ya no están o ya no se piden. Devuelve cuántas fotos bajó.
 */
export async function syncPackPhotos(dir: PackPhotoDir, wanted: WantedPhotos = null): Promise<number> {
  if (!('caches' in globalThis)) return 0;
  const p = await pendingPhotos(dir, wanted);
  if (!p.names.length && !p.removed.length) return 0;
  const cache = await caches.open(PHOTO_CACHE);
  const cur = wantedOf(dir, wanted);
  const list = await storedPhotos(dir);
  let n = 0;
  if (p.full) {
    const files = unzipSync(await fetchZip(dir));
    for (const [name, bytes] of Object.entries(files)) {
      if (!bytes.length || name.endsWith('/') || (wanted && !cur[name])) continue;
      await putPhoto(cache, dir, name, bytes);
      if (cur[name]) list[name] = cur[name];
      n++;
    }
    await saveStored(cache, dir, list);
  } else {
    // De a varias a la vez (los 17 mariscos de Pesca, o las fotos nuevas de una actualización). Se guarda el avance de a tandas: si se
    // corta, la próxima vez sigue desde acá.
    for (let i = 0; i < p.names.length; i += PARALLEL) {
      const batch = p.names.slice(i, i + PARALLEL);
      const got = await Promise.allSettled(batch.map(async (name) => putPhoto(cache, dir, name, await fetchPhoto(dir, name))));
      got.forEach((r, j) => {
        if (r.status !== 'fulfilled') return;
        list[batch[j]!] = cur[batch[j]!]!;
        n++;
      });
      await saveStored(cache, dir, list);
      const failed = got.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failed) throw failed.reason;
    }
  }
  for (const name of p.removed) {
    await cache.delete(photoUrl(dir, name));
    delete list[name];
  }
  await saveStored(cache, dir, list);
  forgetResolved(dir);
  return n;
}

/**
 * Borra las fotos guardadas de un paquete. Con `keep` (las que todavía piden otros paquetes bajados, p. ej. las especies de fauna que
 * comparte otro país), borra solo las demás.
 */
export async function removePackPhotos(dir: PackPhotoDir, keep: WantedPhotos = null): Promise<void> {
  if (!('caches' in globalThis)) return;
  const cache = await caches.open(PHOTO_CACHE);
  if (keep?.size) {
    // Solo se borra lo que sobra: no se baja nada.
    const list = await storedPhotos(dir);
    for (const name of Object.keys(list))
      if (!keep.has(name)) {
        await cache.delete(photoUrl(dir, name));
        delete list[name];
      }
    await saveStored(cache, dir, list);
    forgetResolved(dir);
    return;
  }
  const prefix = new URL(`${base()}${dir}/`, location.href).href;
  for (const req of await cache.keys()) if (req.url.startsWith(prefix)) await cache.delete(req);
  forgetResolved(dir);
}

/** Direcciones ya resueltas (una por foto, para no crear un objeto por cada vez que se muestra). */
const resolved = new Map<string, string>();
function forgetResolved(dir: string) {
  for (const [k, v] of resolved) if (k.includes(`/${dir}/`)) {
    if (v.startsWith('blob:')) URL.revokeObjectURL(v);
    resolved.delete(k);
  }
}

/** ¿La dirección es de una foto de paquete? Devuelve la carpeta. */
export function packDirOf(src: string): PackPhotoDir | null {
  const path = src.startsWith(base()) ? src.slice(base().length) : src.replace(/^.*?\/(?=(plants|fungi|fauna|fish)\/)/, '');
  const dir = path.split('/')[0] as PackPhotoDir;
  return (PACK_PHOTO_DIRS as readonly string[]).includes(dir) ? dir : null;
}

/** La dirección para mostrar una foto: la guardada en el teléfono; si no está, la de internet (la APK ya no la trae adentro). */
export async function resolvePackPhoto(src: string): Promise<string> {
  if (!packDirOf(src)) return src;
  const abs = new URL(src, location.href).href;
  const hit = resolved.get(abs);
  if (hit) return hit;
  let out = src;
  if ('caches' in globalThis) {
    const res = await (await caches.open(PHOTO_CACHE)).match(abs).catch(() => undefined);
    if (res) out = URL.createObjectURL(await res.blob());
  }
  if (out === src && isNativePlatform()) out = `${PUBLIC_APP_URL}${src.slice(base().length)}`;
  resolved.set(abs, out);
  return out;
}

/** Hook para un `<img>`: la dirección resuelta (en la web arranca con la de siempre; en la APK, vacía hasta resolverla). */
export function usePackPhoto(src: string | undefined): string | undefined {
  const [out, setOut] = useState<string | undefined>(() => (src && (!packDirOf(src) || !isNativePlatform()) ? (resolved.get(new URL(src, location.href).href) ?? src) : undefined));
  useEffect(() => {
    if (!src) return setOut(undefined);
    let alive = true;
    void resolvePackPhoto(src).then((u) => alive && setOut(u));
    return () => {
      alive = false;
    };
  }, [src]);
  return out;
}
