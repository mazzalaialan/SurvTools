import { AIRSPACE_FILES_BY_COUNTRY, MILITARY_FILES_BY_COUNTRY } from '@/modules/maps/airspace';
import { COUNTRIES, useSettings, type BrSector, type Country } from '@/core/settings/settings';
import { PACK_PHOTO_DIRS, pendingPhotos, photosZip, removePackPhotos, syncPackPhotos, type PackPhotoDir, type WantedPhotos } from '@/core/storage/packPhotos';
import { sectorFiles } from './sectors';
import { fileStates, hasDataFile } from './dataFile';
import { SERVICE_CATEGORIES } from './services';
import { dutyFile } from './pharmacyDuty';
import sizes from './data-sizes.json';
import { availablePacks, geologyFile } from '@/modules/layers/geology';
import { FAUNA_CATALOG, FAUNA_COUNTRIES } from '@/modules/fauna/fauna';
import { FISH_CATALOG } from '@/modules/fishing/fishing';
import { PLANTS_CATALOG } from '@/modules/plants/plants';
import { FUNGI_CATALOG } from '@/modules/fungi/fungi';
import { wantedPackPhotos } from '@/modules/species/photos';
import { areasOf, PASS_FILES } from '@/modules/maps/packAreas';
import { CRIME_FILES_BY_COUNTRY } from '@/modules/maps/crime';
import { popularFile } from '@/modules/maps/popular';

/**
 * Qué se baja para usar un país sin conexión, cuánto falta y si conviene bajarlo solo o preguntar antes.
 * Los archivos son los mismos que baja `prefetchCountry` (country.ts).
 */

/** Senderos, vías de tren (el grupo: «va en tren») y accidentes geográficos (OSM) de las zonas del país (maps/packAreas.ts) que tienen paquete. */
export function areaPackFiles(country: Country): string[] {
  const areas = areasOf(country, useSettings.getState().settings.brSectors);
  // Brasil sin sectores elegidos no baja nada propio (tampoco los pasos).
  const passes = areas.length > 0 ? Object.keys(PASS_FILES).filter((f) => PASS_FILES[f]!.includes(country)) : [];
  return [...areas.flatMap((a) => [`trails-${a}.json`, `geo-${a}.json`, `rails-${a}.json`]), ...passes].filter((f) => fileBytes(f) > 0);
}

/** Senderos y accidentes geográficos de un sector de Brasil (van y se borran con el sector). */
export const sectorPackFiles = (id: BrSector): string[] => [`trails-BR-${id}.json`, `geo-BR-${id}.json`, `rails-BR-${id}.json`].filter((f) => fileBytes(f) > 0);

/** Los archivos de `public/data/` que usa un país (los que se guardan en el dispositivo). */
export function countryFiles(country: Country): string[] {
  // Ecorregiones: un solo archivo para todos los países (se baja una vez; ver modules/ecoregions).
  const files: string[] = ['ecoregions.json'];
  // Geología del país (base nacional de la capa de geología del mapa sin conexión), si hay paquete y esta copia puede usarlo.
  const geology = geologyFile(country);
  const withGeology = geology && fileBytes(geology) > 0 && availablePacks().some((p) => p.file === geology) ? [geology] : [];
  // Brasil se baja por sectores: sus archivos son los de los sectores que se eligieron (ver sectors.ts). La geología es una sola para
  // todo el país (Macrostrat 1:5.000.000, 0,9 MB) y va con el primer sector que se elija.
  // Zonas restringidas para drones (ver modules/maps/airspace.ts): un archivo por país, también en Brasil.
  const airspace = [AIRSPACE_FILES_BY_COUNTRY[country], MILITARY_FILES_BY_COUNTRY[country]].filter((f): f is string => !!f && fileBytes(f) > 0);
  if (country === 'BR') {
    const sectors = useSettings.getState().settings.brSectors;
    return [...files, ...sectors.flatMap(sectorFiles), ...areaPackFiles(country), ...(sectors.length ? withGeology : []), ...airspace];
  }
  if (country !== 'AR') files.push(`${country}.json`);
  files.push(...withGeology);
  // Tablas de marea oficiales (SHN de Argentina y SOHMA de Uruguay), un archivo con los dos.
  if (country === 'AR' || country === 'UY') files.push('tides-official.json');
  // Pisos de vegetación de Chile (Luebert y Pliscoff, ~3,5 MB): ecorregión fina de Chile.
  if (country === 'CL') files.push('vegetation-CL.json');
  for (const cat of SERVICE_CATEGORIES) files.push(`${cat}-${country}.json`);
  // Farmacias de turno (calendarios de los Colegios, sin conexión; ver pharmacyDuty.ts): solo los países que tienen.
  if (fileBytes(dutyFile(country)) > 0) files.push(dutyFile(country));
  // Parques y repetidoras oficiales de Chile también sirven con Argentina (por la cordillera).
  if (country === 'AR' || country === 'CL') files.push('parks-CL.json', 'repeaters-CL.json');
  // Senderos (OpenStreetMap, ODbL; ver modules/maps/trails.ts): por la cordillera, Argentina y Chile bajan los dos.
  // y cerros, volcanes, pasos, glaciares y lagos del buscador del mapa (OSM; ver modules/maps/geoFeatures.ts), igual.
  files.push(...areaPackFiles(country));
  // Delitos por zona (pendiente 18; ver modules/maps/crime.ts): la Ciudad de Buenos Aires y los homicidios de Argentina; Montevideo.
  files.push(...(CRIME_FILES_BY_COUNTRY[country] ?? []).filter((f) => fileBytes(f) > 0));
  files.push(...airspace);
  // Barrios populares del país (ver modules/maps/popular.ts): cada uno con su paquete.
  if (fileBytes(popularFile(country)) > 0) files.push(popularFile(country));
  if (country === 'BO' || country === 'PE' || country === 'PY' || country === 'UY') files.push(`parks-${country}.json`);
  return files;
}

/**
 * Pesca (tramos, vedas, permisos y fichas de peces): es una descarga APARTE de la del país (decisión del dueño, 2026-11-24), con su botón
 * con un pez al lado del de los datos generales. Solo los países que tienen paquete (ver modules/fishing).
 */
export function fishFiles(country: Country): string[] {
  // Con el catálogo común de peces y el de Fauna, que tiene las fichas y fotos de los crustáceos y moluscos.
  return fileBytes(`fish-${country}.json`) > 0 ? [FISH_CATALOG, `fish-${country}.json`, FAUNA_CATALOG] : [];
}

/** Cómo está el paquete de pesca de un país (null si el país no tiene). */
export const fishPackState = (country: Country, force = false) => packState(fishFiles(country), force);

/** Límites de 2.º nivel del país (modules/regions/limits.ts): van con el paquete de fauna y con el de plantas. */
const limitsOf = (country: Country): string[] => (fileBytes(`limites-${country}.json`) > 0 ? [`limites-${country}.json`] : []);

/**
 * Archivos que comparten varios paquetes o varios países (los catálogos comunes de especies, `<sección>-especies.json`, y los límites del
 * país): no cuentan para saber si un paquete está bajado (eso lo dice el archivo propio del paquete) y no se borran mientras otro paquete
 * bajado los use.
 */
export const isSharedPackFile = (file: string): boolean => file.endsWith('-especies.json') || file.startsWith('limites-');

/**
 * Fauna (caza por provincia y fichas de especies): otra descarga aparte, con su botón con una huella al lado del de pesca. Son el
 * paquete del país (`fauna-<país>.json`), el catálogo común de fichas y los límites del país.
 */
export function faunaFiles(country: Country): string[] {
  // Solo los países habilitados en Fauna: un paquete en preparación (en el índice pero sin sus fichas) no se ofrece para bajar.
  return FAUNA_COUNTRIES.includes(country) && fileBytes(`fauna-${country}.json`) > 0 ? [FAUNA_CATALOG, `fauna-${country}.json`, ...limitsOf(country)] : [];
}

/** Cómo está el paquete de fauna de un país (null si el país no tiene). */
export const faunaPackState = (country: Country, force = false) => packState(faunaFiles(country), force);

/**
 * Plantas silvestres (venenosas, comestibles y frutales) y hongos (mortales, tóxicos y comestibles): otra descarga aparte, con su botón
 * con una hoja. Los hongos van en su propio archivo pero se bajan y se borran junto con las plantas (comparten zona, avisos y fuente).
 */
export function plantsFiles(country: Country): string[] {
  const own = [
    ...(fileBytes(`plants-${country}.json`) > 0 ? [PLANTS_CATALOG, `plants-${country}.json`] : []),
    ...(fileBytes(`fungi-${country}.json`) > 0 ? [FUNGI_CATALOG, `fungi-${country}.json`] : []),
  ];
  // «Plantas y hongos en mi zona» usan los límites del país: van con este paquete también (si ya están por fauna, no se repiten).
  return own.length ? [...own, ...limitsOf(country)] : [];
}

/** Los paquetes aparte de un país (pesca, fauna, plantas): sus archivos, para saber cuáles están bajados. */
export const packsOf = (country: Country): string[][] => [fishFiles(country), faunaFiles(country), plantsFiles(country)].filter((p) => p.length);

/**
 * Los archivos de los paquetes aparte que están bajados (alcanza con el archivo propio del paquete): todos los del paquete, incluso los
 * compartidos que todavía falten (por ejemplo, quien tenía el `fauna-AR.json` de antes, con todo adentro, y ahora le falta el catálogo).
 */
export async function storedPackFiles(countries: Country[]): Promise<string[]> {
  const packs = countries.flatMap(packsOf);
  const have = await Promise.all(packs.map(async (p) => (await Promise.all(p.filter((f) => !isSharedPackFile(f)).map((f) => hasDataFile(f)))).some(Boolean)));
  return [...new Set(packs.filter((_, i) => have[i]).flat())];
}

/** Cómo está el paquete de plantas de un país (null si el país no tiene). */
export const plantsPackState = (country: Country, force = false) => packState(plantsFiles(country), force);

/**
 * Las carpetas de fotos que van con estos archivos de un paquete (`plants-AR.json` → `plants`): las fotos se bajan con su paquete, no
 * vienen dentro de la app (core/storage/packPhotos.ts). Solo las que tienen ZIP.
 */
export function photoDirsOf(files: string[]): PackPhotoDir[] {
  const dirs = files.map((f) => f.split('-')[0]).filter((d): d is PackPhotoDir => (PACK_PHOTO_DIRS as readonly string[]).includes(d ?? ''));
  return [...new Set(dirs)].filter((d) => fileBytes(photosZip(d)) > 0);
}

/**
 * Cómo está un paquete que se baja aparte (pesca, fauna, plantas): sus archivos de datos y sus fotos. Si faltan fotos o cambió alguna
 * (por su huella, ver core/storage/packPhotos.ts), el paquete queda «para actualizar» y el peso a bajar incluye solo esas.
 */
async function packState(all: string[], force: boolean): Promise<{ state: PackState; bytes: number; total: number } | null> {
  if (!all.length) return null;
  const states = await fileStates(all, force);
  const files = all.filter((f) => states[f] !== 'ok');
  const dirs = photoDirsOf(all);
  const photos = await pendingPhotosOf(all);
  // Si falta un archivo compartido (el catálogo, los límites) pero el propio del paquete está, el paquete está bajado y falta completarlo.
  const state: PackState = all.some((f) => states[f] === 'missing' && !isSharedPackFile(f)) ? 'missing' : files.length || photos.dirs.length ? 'outdated' : 'ready';
  const zips = dirs.reduce((n, d) => n + fileBytes(photosZip(d)), 0);
  return { state, bytes: files.reduce((n, f) => n + fileBytes(f), 0) + photos.bytes, total: all.reduce((n, f) => n + fileBytes(f), 0) + zips };
}

/**
 * Qué fotos de cada carpeta se bajan: las que piden los paquetes guardados, de todos los países y secciones (modules/species/photos.ts).
 * Si ninguno pide fotos de una carpeta, ninguna (los mariscos de un paquete viejo de Pesca no piden la carpeta de Fauna); si no se puede
 * saber, todas (`null`), como antes. Se calcula una vez por descarga: lee todos los paquetes.
 */
async function wantedFor(dirs: PackPhotoDir[]): Promise<(d: PackPhotoDir) => WantedPhotos> {
  const w = dirs.length ? await wantedPackPhotos().catch(() => null) : null;
  return (d) => (w ? (w[d] ?? new Set<string>()) : null);
}

/** Las carpetas de fotos de estos archivos que tienen algo para bajar (o borrar), y cuánto pesa lo que falta. */
export async function pendingPhotosOf(files: string[]): Promise<{ dirs: PackPhotoDir[]; bytes: number }> {
  const dirs = photoDirsOf(files);
  const wanted = await wantedFor(dirs);
  const p = await Promise.all(dirs.map((d) => pendingPhotos(d, wanted(d))));
  return { dirs: dirs.filter((_, i) => p[i]!.names.length || p[i]!.removed.length), bytes: p.reduce((n, x) => n + x.bytes, 0) };
}

/** Baja las fotos de un paquete que falten o hayan cambiado (solo esas; la primera vez, el ZIP entero). Devuelve cuántas bajó. */
export async function downloadPhotosOf(files: string[]): Promise<number> {
  const dirs = photoDirsOf(files);
  const wanted = await wantedFor(dirs);
  let n = 0;
  for (const d of dirs) n += await syncPackPhotos(d, wanted(d));
  return n;
}

/**
 * Borra las fotos guardadas de un paquete (llamarla después de borrar sus datos). Quedan las que todavía usan los paquetes de otros
 * países o secciones; si no se puede saber cuáles, no se borra ninguna.
 */
export async function removePhotosOf(files: string[]): Promise<void> {
  const keep = await wantedPackPhotos().catch(() => null);
  if (!keep) return;
  for (const d of photoDirsOf(files)) await removePackPhotos(d, keep[d] ?? new Set());
}

const SIZES = sizes as Record<string, number>;
export const fileBytes = (file: string): number => SIZES[file] ?? 0;

/** Los archivos que todavía no están guardados de varios países, y cuánto pesan (sin repetir los que comparten, como los de Chile). */
export async function missingDownload(countries: Country[]): Promise<{ files: string[]; bytes: number }> {
  const all = [...new Set(countries.flatMap(countryFiles))];
  const stored = await Promise.all(all.map((f) => hasDataFile(f)));
  const files = all.filter((_, i) => !stored[i]);
  return { files, bytes: files.reduce((n, f) => n + fileBytes(f), 0) };
}

export type NetworkKind = 'wifi' | 'cellular' | 'unknown';

interface NetworkInformationLike {
  type?: string;
  saveData?: boolean;
}

/**
 * Qué conexión hay. `navigator.connection.type` solo existe en Chrome de Android (y ChromeOS): en iPhone y en la mayoría de los
 * navegadores no se puede saber si es Wi-Fi, y ahí queda «unknown» (se pregunta antes de bajar). Con el ahorro de datos prendido
 * (`saveData`) también se pregunta.
 */
export function networkInfo(nav: { connection?: NetworkInformationLike } = navigator as unknown as { connection?: NetworkInformationLike }): { kind: NetworkKind; saveData: boolean } {
  const c = nav.connection;
  const type = c?.type;
  const kind: NetworkKind = type === 'wifi' || type === 'ethernet' ? 'wifi' : type === 'cellular' ? 'cellular' : 'unknown';
  return { kind, saveData: !!c?.saveData };
}

/** ¿Se puede bajar sin preguntar? Solo con Wi-Fi (o cable) y sin el ahorro de datos. */
export const downloadsSilently = (n: { kind: NetworkKind; saveData: boolean }): boolean => n.kind === 'wifi' && !n.saveData;

/** «4,2 MB», «380 KB». */
export function formatBytes(bytes: number, lang: string): string {
  const nf = (d: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: d });
  return bytes >= 1024 * 1024 ? `${nf(1).format(bytes / 1024 / 1024)} MB` : `${nf(0).format(Math.max(1, bytes / 1024))} KB`;
}

export type PackState = 'ready' | 'outdated' | 'missing';

/**
 * Cómo está el paquete de un país en este dispositivo: `missing` si falta algún archivo, `outdated` si hay una copia más nueva de alguno
 * (la de la app o la del servidor propio) y `ready` si está todo y al día. Incluye qué archivos hay que bajar y cuánto pesan.
 */
export async function countryPackState(country: Country, force = false): Promise<{ state: PackState; files: string[]; bytes: number; total: number }> {
  const all = countryFiles(country);
  const states = await fileStates(all, force);
  const missing = Object.keys(states).filter((f) => states[f] === 'missing');
  const stale = Object.keys(states).filter((f) => states[f] === 'stale');
  const files = [...missing, ...stale];
  return { state: missing.length ? 'missing' : stale.length ? 'outdated' : 'ready', files, bytes: files.reduce((n, f) => n + fileBytes(f), 0), total: all.reduce((n, f) => n + fileBytes(f), 0) };
}

/** Cómo está un sector de Brasil en este dispositivo (igual que `countryPackState`, pero solo de ese sector). */
export async function sectorPackState(id: BrSector, force = false): Promise<{ state: PackState; files: string[]; bytes: number; total: number }> {
  const all = sectorFiles(id);
  const states = await fileStates(all, force);
  const missing = Object.keys(states).filter((f) => states[f] === 'missing');
  const stale = Object.keys(states).filter((f) => states[f] === 'stale');
  const files = [...missing, ...stale];
  return {
    state: missing.length ? 'missing' : stale.length ? 'outdated' : 'ready',
    files,
    bytes: files.reduce((n, f) => n + fileBytes(f), 0),
    // Lo que pesa el sector entero (para mostrarlo antes de bajarlo, y cuánto se libera al borrarlo).
    total: all.reduce((n, f) => n + fileBytes(f), 0),
  };
}

/**
 * Los archivos propios de un país: los suyos menos los que usa otro país (las ecorregiones, que son de todos, y los parques, repetidoras y
 * senderos que comparten Chile y Argentina; esos se borran solo si el otro no está bajado, ver `orphanSharedFiles`). Brasil se borra por
 * sector (`sectorFiles`).
 */
export function deletableFiles(country: Country): string[] {
  const others = COUNTRIES.filter((c) => c !== country).flatMap(countryFiles);
  return countryFiles(country).filter((f) => !others.includes(f));
}

/**
 * Los archivos que el país comparte con otro (los parques, repetidoras y senderos de Chile y Argentina) y que se pueden borrar con él porque
 * ningún otro país que los usa está bajado. `downloaded` dice si un país está bajado. Las ecorregiones, que son de todos, nunca.
 */
export function orphanSharedFiles(country: Country, downloaded: (c: Country) => boolean): string[] {
  const own = deletableFiles(country);
  const users = COUNTRIES.filter((c) => c !== country && downloaded(c));
  return countryFiles(country).filter((f) => f !== 'ecoregions.json' && !own.includes(f) && !users.some((c) => countryFiles(c).includes(f)));
}

/**
 * Si un país está bajado en el dispositivo: alcanza con que esté alguno de sus archivos propios (los compartidos no cuentan). Los barrios
 * populares tampoco: antes el mapa los guardaba al mirar otro país y la app lo daba por bajado a medias.
 */
export async function isCountryStored(country: Country): Promise<boolean> {
  return (await Promise.all(deletableFiles(country).filter((f) => !f.startsWith('popular-')).map((f) => hasDataFile(f)))).some(Boolean);
}
