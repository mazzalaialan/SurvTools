import type { Feature, FeatureCollection, MultiLineString } from 'geojson';
import { COUNTRIES, useSettings, type Country } from '@/core/settings/settings';
import { distanceMeters } from '@/core/geo/geo';
import { loadEmergencyData, loadParksAR, type EmergencyData, type ParksData, type Place } from '@/modules/emergency/data';
import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { normPlace, type PlacesData } from '@/modules/emergency/places';
import type { ServiceData } from '@/modules/emergency/services';
import { loadTrails, type TrailProps } from './trails';
import { loadGeoItems, type GeoItem } from './geoFeatures';

/**
 * Buscador del mapa sin conexión (pendiente 20, etapa a): busca por nombre en lo que ya está guardado en el dispositivo, sin pedir nada a
 * la red. Localidades (Georef en Argentina, incluido en la app; GeoNames en el paquete de cada país), parques (APN, CONAF y equivalentes),
 * refugios de montaña (OSM, archivo `shelter-XX` de Buscar cercanos), senderos con nombre (OSM, pendiente 19), cerros, volcanes, pasos,
 * glaciares y lagos (OSM, etapa b: geoFeatures.ts), bomberos, policía y salud
 * del paquete del país, y los waypoints y tracks propios. Un archivo que no está bajado no se baja acá: simplemente no aparece.
 *
 * El índice vive en memoria (unos 20.000 a 25.000 nombres con Argentina y Chile): se arma al abrir el buscador y se recorre entero en cada
 * búsqueda, que tarda pocos milisegundos.
 */

export type SearchKind =
  | 'waypoint' | 'track' | 'place' | 'street' | 'crossing' | 'peak' | 'volcano' | 'pass' | 'lake' | 'glacier' | 'park' | 'trail' | 'shelter' | 'fire' | 'police' | 'health';

/**
 * Orden de los grupos cuando empatan en calidad de coincidencia: lo propio primero, después lo que más se busca para ubicarse. Las calles y
 * los cruces (etapa a2) salen de las provincias bajadas aparte (streetSearch.ts).
 */
export const SEARCH_KINDS: SearchKind[] = ['waypoint', 'track', 'place', 'street', 'crossing', 'peak', 'volcano', 'pass', 'lake', 'glacier', 'park', 'trail', 'shelter', 'fire', 'police', 'health'];

/** Caja [sur, oeste, norte, este] de lo que ocupa (senderos, tracks y parques), para encuadrarlo entero. */
export type Box = [number, number, number, number];

export interface SearchItem {
  kind: SearchKind;
  name: string;
  lat: number;
  lon: number;
  /** Aclaración que se muestra al lado: provincia, tipo de refugio, km del sendero. */
  detail?: string;
  box?: Box;
  /** Id del waypoint, del track o del sendero (OSM). */
  ref?: string;
  /** Largo de un sendero, en km. */
  km?: number;
  /** Altura de un cerro, volcán o paso, en metros (OSM `ele`). */
  ele?: number;
}

interface Indexed extends SearchItem {
  norm: string;
  words: string[];
}

export interface SearchResult extends SearchItem {
  /** 0 nombre exacto (sin artículos: «chalten» = «El Chaltén»), 1 empieza igual, 2 contiene la frase, 3 todas las palabras en cualquier orden. */
  score: number;
  distance: number;
  /** Para ordenar: la distancia, estirada según lo floja que es la coincidencia (un nombre exacto va siempre primero). */
  rank: number;
}

const STOP = /^(de|del|la|las|los|el|y|e)$/;
export const wordsOf = (norm: string) => norm.split(' ').filter((w) => w && !STOP.test(w));

const GEO_KINDS = new Set<SearchKind>(['peak', 'volcano', 'pass', 'lake', 'glacier']);
const GENERIC = /^(cerro|cerros|co|monte|nevado|pico|volcan|paso|portezuelo|abra|boquete|lago|laguna|lagunas|lagoa|acude|embalse|represa|dique|glaciar|ventisquero|morro)$/;

export interface SearchIndex {
  items: Indexed[];
}

export function buildIndex(items: SearchItem[]): SearchIndex {
  const out: Indexed[] = [];
  for (const it of items) {
    if (!it.name?.trim() || !Number.isFinite(it.lat) || !Number.isFinite(it.lon)) continue;
    const norm = normPlace(it.name);
    if (!norm) continue;
    const words = wordsOf(norm);
    // «aconcagua» es el nombre exacto de «Cerro Aconcagua» (y no el «Cerro Aconcagua Sur», más cerca): en los accidentes geográficos la
    // palabra de la clase del principio no cuenta. Solo ahí: «Lago Puelo» también es una localidad.
    if (GEO_KINDS.has(it.kind) && words.length > 1 && GENERIC.test(words[0]!)) words.shift();
    out.push({ ...it, norm, words });
  }
  return { items: out };
}

/** Qué tan bien coincide un nombre ya normalizado (ver SearchResult.score); -1 si no coincide. */
export function matchScore(norm: string, words: string[], q: string, qWords: string[]): number {
  if (norm === q || (qWords.length > 0 && words.join(' ') === qWords.join(' '))) return 0;
  if (norm.startsWith(q)) return 1;
  if (` ${norm} `.includes(` ${q}`)) return 2;
  if (qWords.length && qWords.every((qw) => words.some((w) => w.startsWith(qw)))) return 3;
  return -1;
}

/** Orden por distancia, estirada según lo floja que es la coincidencia (un nombre exacto va siempre primero). */
export const rankOf = (score: number, distance: number) => (score === 0 ? -1 : distance * (1 + 0.5 * (score - 1)));

/** Mismo nombre y mismo tipo a menos de esta distancia: es el mismo lugar repetido (Georef trae «Córdoba» dos veces, a 300 m). */
const SAME_PLACE_M = 3000;

/**
 * Busca en el índice. Devuelve hasta `perKind` resultados de cada tipo. Primero los nombres exactos; el resto, por distancia a `center` (el
 * centro del mapa), estirada según lo floja que es la coincidencia. Los grupos van en el orden de su mejor resultado y, si empatan, el de
 * SEARCH_KINDS.
 */
export function searchIndex(index: SearchIndex, query: string, center: { lat: number; lon: number }, perKind = 5): SearchResult[] {
  return groupResults(scoreIndex(index, query, center), perKind);
}

/** Todo lo del índice que coincide con lo buscado, sin agrupar ni recortar (para sumarle las calles antes de agrupar). */
export function scoreIndex(index: SearchIndex, query: string, center: { lat: number; lon: number }): SearchResult[] {
  const q = normPlace(query);
  if (q.length < 2) return [];
  const qWords = wordsOf(q);
  const out: SearchResult[] = [];
  for (const it of index.items) {
    const score = matchScore(it.norm, it.words, q, qWords);
    if (score < 0) continue;
    const { norm: _n, words: _w, ...item } = it;
    const distance = distanceMeters(center, it);
    // Un refugio a 20 km que «contiene» lo buscado va antes que un pueblo a 1.400 km que «empieza» igual (buscando «frey» desde Bariloche).
    out.push({ ...item, score, distance, rank: rankOf(score, distance) });
  }
  return out;
}

/** Agrupa por tipo, hasta `perKind` de cada uno, sin repetir el mismo nombre a menos de 3 km; primero lo propio y después los grupos, por su mejor resultado. */
export function groupResults(results: SearchResult[], perKind = 5): SearchResult[] {
  const byKind = new Map<SearchKind, SearchResult[]>();
  for (const r of results) {
    const list = byKind.get(r.kind) ?? [];
    list.push(r);
    byKind.set(r.kind, list);
  }
  const groups: SearchResult[][] = [];
  for (const [, list] of byKind) {
    list.sort((a, b) => a.rank - b.rank || a.distance - b.distance);
    const kept: SearchResult[] = [];
    for (const r of list) {
      if (kept.some((k) => normPlace(k.name) === normPlace(r.name) && distanceMeters(k, r) < SAME_PLACE_M)) continue;
      kept.push(r);
      if (kept.length >= perKind) break;
    }
    groups.push(kept);
  }
  // Los grupos, por su mejor resultado; a menos de 1 km de diferencia (una localidad y su comisaría), por tipo.
  // Lo propio (waypoints y tracks) va siempre primero: es lo que más se busca y si no, queda tapado por refugios y localidades del mismo nombre.
  const lead = (g: SearchResult[]) => (g[0]!.kind === 'waypoint' || g[0]!.kind === 'track' ? -2 : g[0]!.score === 0 ? -1 : Math.round(g[0]!.rank / 1000));
  groups.sort((a, b) => lead(a) - lead(b) || SEARCH_KINDS.indexOf(a[0]!.kind) - SEARCH_KINDS.indexOf(b[0]!.kind));
  return groups.flat();
}

/** Caja de una lista de [lon, lat]. */
export function boxOf(points: Iterable<[number, number] | number[]>): Box | undefined {
  let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity;
  for (const p of points) {
    const lon = p[0]!, lat = p[1]!;
    if (lat < s) s = lat;
    if (lat > n) n = lat;
    if (lon < w) w = lon;
    if (lon > e) e = lon;
  }
  return Number.isFinite(s) ? [s, w, n, e] : undefined;
}

/** Vista (centro y zoom) que muestra la caja entera. */
export function boxView(box: Box): { lat: number; lon: number; zoom: number } {
  const [s, w, n, e] = box;
  const lat = (s + n) / 2;
  const span = Math.max(n - s, (e - w) * Math.cos((lat * Math.PI) / 180), 0.002);
  return { lat, lon: (w + e) / 2, zoom: Math.min(16, Math.max(5, Math.log2(360 / span) - 1.2)) };
}

/** Zoom al ir a un punto según qué es: una localidad se ve entera, un refugio de cerca. */
export const POINT_ZOOM: Record<SearchKind, number> = { place: 13, street: 16, crossing: 17, peak: 13, volcano: 12, pass: 13, lake: 12, glacier: 12, park: 10, shelter: 15, waypoint: 15, track: 13, trail: 13, fire: 16, police: 16, health: 16 };

// ---- Fuentes guardadas en el dispositivo ----

const storedJson = async <T>(file: string): Promise<T | null> => ((await hasDataFile(file).catch(() => false)) ? loadDataFile<T>(file).catch(() => null) : null);

/** Paquete del país con el resto de las localidades de GeoNames (`towns`, desde el 2026-12-06; los paquetes viejos no lo traen). */
type PlacesWithTowns = PlacesData & { towns?: [string, number, number, number][] };

export function fromPlaces(data: PlacesWithTowns, country: Country): SearchItem[] {
  return [...data.places, ...(data.towns ?? [])].map(([name, prov, lat, lon]) => ({
    kind: 'place' as const,
    name,
    lat,
    lon,
    detail: [data.provinces[prov], country].filter(Boolean).join(', '),
  }));
}

function fromEmergency(data: Pick<EmergencyData, 'fire' | 'police' | 'health'>): SearchItem[] {
  const map = (kind: 'fire' | 'police' | 'health', list: Place[] | undefined) => (list ?? []).map((p) => ({ kind, name: p.name, lat: p.lat, lon: p.lon, detail: p.address }));
  return [...map('fire', data.fire), ...map('police', data.police), ...map('health', data.health)];
}

function fromParks(data: ParksData | null): SearchItem[] {
  return (data?.parks ?? []).map((p) => ({
    kind: 'park' as const,
    name: p.name,
    // El punto del parque es la intendencia (a veces en una ciudad lejos del área): si hay polígono, se va al centro del área.
    ...(() => {
      const box = boxOf(p.area.flatMap((poly) => poly[0] ?? []));
      return box ? { box, lat: (box[0] + box[2]) / 2, lon: (box[1] + box[3]) / 2 } : { lat: p.lat, lon: p.lon };
    })(),
    detail: p.country,
  }));
}

function fromShelters(data: ServiceData | null): SearchItem[] {
  return (data?.places ?? []).map((p) => ({ kind: 'shelter' as const, name: p.name, lat: p.lat, lon: p.lon, detail: p.type }));
}

export function fromTrails(fc: FeatureCollection<MultiLineString, TrailProps> | null): SearchItem[] {
  const out: SearchItem[] = [];
  for (const f of (fc?.features ?? []) as Feature<MultiLineString, TrailProps>[]) {
    if (!f.properties.n) continue;
    const box = boxOf(f.geometry.coordinates.flat());
    if (!box) continue;
    out.push({ kind: 'trail', name: f.properties.n, lat: (box[0] + box[2]) / 2, lon: (box[1] + box[3]) / 2, box, ref: f.properties.id, km: f.properties.km });
  }
  return out;
}

/** Cerros, volcanes, pasos, glaciares y lagos (geoFeatures.ts): los lagos y glaciares traen su caja para encuadrarlos. */
export function fromGeo(items: GeoItem[]): SearchItem[] {
  return items.map(([name, kind, lat, lon, ele, box]) => ({ kind, name, lat, lon, ...(ele != null ? { ele } : {}), ...(box ? { box } : {}) }));
}

/** Archivos por país (Brasil: por sector elegido) con su prefijo: `CL.json`, `parks-CL.json`, `shelter-BR-sul.json`… */
function countryFiles(prefix: string): { file: string; country: Country }[] {
  const sectors = useSettings.getState().settings.brSectors;
  return COUNTRIES.filter((c) => c !== 'AR').flatMap((c): { file: string; country: Country }[] =>
    c === 'BR' ? sectors.map((id) => ({ file: `${prefix}BR-${id}.json`, country: c })) : [{ file: `${prefix}${c}.json`, country: c }],
  );
}

let pending: Promise<SearchItem[]> | null = null;

/** Todo lo guardado que se puede buscar (sin los waypoints y tracks, que se suman aparte porque cambian). Cada fuente que falla se saltea. */
export function loadSearchItems(): Promise<SearchItem[]> {
  pending ??= (async () => {
    const safe = <T>(p: Promise<T>, fallback: T) => p.catch(() => fallback);
    const parts = await Promise.all([
      // Argentina viene con la app: localidades, emergencias y parques.
      safe(import('@/modules/emergency/places-ar.json').then((m) => fromPlaces(m.default as unknown as PlacesData, 'AR')), []),
      safe(loadEmergencyData().then(fromEmergency), []),
      safe(loadParksAR().then(fromParks), []),
      ...countryFiles('').map(({ file, country }) =>
        safe(storedJson<PlacesWithTowns & EmergencyData>(file).then((d) => (d ? [...fromPlaces(d, country), ...fromEmergency(d)] : [])), []),
      ),
      ...countryFiles('parks-').map(({ file }) => safe(storedJson<ParksData>(file).then(fromParks), [])),
      ...[{ file: 'shelter-AR.json' }, ...countryFiles('shelter-')].map(({ file }) => safe(storedJson<ServiceData>(file).then(fromShelters), [])),
      safe(loadTrails().then(fromTrails), []),
      safe(loadGeoItems().then(fromGeo), []),
    ]);
    return parts.flat();
  })();
  return pending;
}

/** Para volver a leer después de bajar o borrar datos. */
export function resetSearchItems(): void {
  pending = null;
}
