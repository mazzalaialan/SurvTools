import { useEffect, useState } from 'react';
import { unzipSync } from 'fflate';
import { PUBLIC_APP_URL } from '@/core/appUrl';
import { isNativePlatform } from '@/core/platform';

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
/** Marca de que las fotos de una carpeta están completas, con el peso del ZIP del que salieron (si cambia, hay fotos nuevas). */
const doneUrl = (dir: PackPhotoDir) => new URL(`${base()}${dir}/.fotos-completas`, location.href).href;

/** Los bytes del ZIP: de la propia app (web) o de la web publicada (la APK no los trae). */
async function fetchZip(file: string): Promise<Uint8Array> {
  const urls = [new URL(`${base()}data/${file}`, location.href).href, ...(isNativePlatform() ? [`${PUBLIC_APP_URL}data/${file}`] : [])];
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      // Capacitor puede contestar la página de inicio a un archivo que no existe: un ZIP empieza con «PK».
      if (!res.ok) continue;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf[0] === 0x50 && buf[1] === 0x4b) return buf;
    } catch {
      /* se prueba la siguiente */
    }
  }
  throw new Error('photos-unavailable');
}

/** Baja y guarda las fotos de un paquete (reemplaza las que hubiera). */
export async function downloadPackPhotos(dir: PackPhotoDir): Promise<number> {
  if (!('caches' in globalThis)) return 0;
  const zip = await fetchZip(photosZip(dir));
  const files = unzipSync(zip);
  await removePackPhotos(dir);
  const cache = await caches.open(PHOTO_CACHE);
  let n = 0;
  for (const [name, bytes] of Object.entries(files)) {
    if (!bytes.length || name.endsWith('/')) continue;
    const type = name.endsWith('.webp') ? 'image/webp' : name.endsWith('.png') ? 'image/png' : name.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream';
    await cache.put(photoUrl(dir, name), new Response(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), { headers: { 'content-type': type } }));
    n++;
  }
  await cache.put(doneUrl(dir), new Response(String(zip.length)));
  forgetResolved(dir);
  return n;
}

/** Borra las fotos guardadas de un paquete. */
export async function removePackPhotos(dir: PackPhotoDir): Promise<void> {
  if (!('caches' in globalThis)) return;
  const cache = await caches.open(PHOTO_CACHE);
  const prefix = new URL(`${base()}${dir}/`, location.href).href;
  for (const req of await cache.keys()) if (req.url.startsWith(prefix)) await cache.delete(req);
  forgetResolved(dir);
}

/** Peso del ZIP del que salieron las fotos guardadas de un paquete (0 si no están guardadas). */
export async function storedPhotosBytes(dir: PackPhotoDir): Promise<number> {
  if (!('caches' in globalThis)) return 0;
  const res = await (await caches.open(PHOTO_CACHE)).match(doneUrl(dir)).catch(() => undefined);
  return res ? Number(await res.text()) || 0 : 0;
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
