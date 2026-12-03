import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { GridIndex } from '@/modules/layers/grid';

/**
 * Ecorregiones (RESOLVE Ecoregions 2017, CC BY 4.0, ver tools/eco-data/build.mjs): en cuál se está y por cuáles pasó un recorrido.
 * Es una búsqueda de punto en polígono sobre un archivo de ~0,8 MB que se baja con los datos del país y sirve sin conexión.
 * Los contornos están simplificados a ~1 km: los límites reales entre ecorregiones son graduales y esto es una referencia.
 */
export interface Ecoregion {
  id: number;
  /** Nombre original (inglés) y en español. */
  name: string;
  nameEs: string;
  biome: number;
  color: string;
  /** Polígonos: cada uno es [borde, ...huecos] y cada anillo, [lon, lat, lon, lat, …]. */
  polys: number[][][];
}

export interface EcoregionData {
  generatedAt: string;
  source: string;
  biomes: Record<string, string>;
  ecoregions: Ecoregion[];
}

export const ECOREGIONS_FILE = 'ecoregions.json';
export const ECOREGIONS_CREDIT = 'RESOLVE Ecoregions 2017 (Dinerstein et al. 2017, CC BY 4.0)';

export const VEGETATION_CL_FILE = 'vegetation-CL.json';
export const VEGETATION_CL_CREDIT = 'Luebert y Pliscoff (2021), pisos de vegetación de Chile, doi:10.5281/zenodo.4711540 (CC BY 4.0)';

/** Copia con los números de bioma corridos en `offset`: así las formaciones de distintos conjuntos no se pisan al juntarlos. */
export function offsetBiomes(d: EcoregionData, offset: number): EcoregionData {
  return {
    ...d,
    biomes: Object.fromEntries(Object.entries(d.biomes).map(([k, v]) => [String(Number(k) + offset), v])),
    ecoregions: d.ecoregions.map((e) => ({ ...e, biome: e.biome + offset })),
  };
}

let clPending: Promise<EcoregionData | null> | null = null;
/** Pisos de vegetación de Chile (ecorregión fina); `null` si no se bajó (se baja con el paquete de Chile, no por sí solo). */
export function loadVegetationCL(): Promise<EcoregionData | null> {
  clPending ??= (async () => {
    if (!(await hasDataFile(VEGETATION_CL_FILE))) {
      clPending = null;
      return null;
    }
    return offsetBiomes(await loadDataFile<EcoregionData>(VEGETATION_CL_FILE), 100);
  })().catch(() => {
    clPending = null;
    return null;
  });
  return clPending;
}
/** Baja los pisos de Chile (para el paquete del país) y los deja listos. */
export async function downloadVegetationCL(): Promise<void> {
  await loadDataFile<EcoregionData>(VEGETATION_CL_FILE);
  clPending = null;
}

let pending: Promise<EcoregionData | null> | null = null;
/** Carga el archivo (guardado en el dispositivo); `null` si no se pudo bajar y no hay copia. */
export function loadEcoregions(): Promise<EcoregionData | null> {
  pending ??= loadDataFile<EcoregionData>(ECOREGIONS_FILE).catch(() => {
    pending = null;
    return null;
  });
  return pending;
}

const inRing = (ring: number[], lon: number, lat: number): boolean => {
  let inside = false;
  const n = ring.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[2 * i]!;
    const yi = ring[2 * i + 1]!;
    const xj = ring[2 * j]!;
    const yj = ring[2 * j + 1]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

interface EcoPoly {
  e: Ecoregion;
  p: number[][];
  b: [number, number, number, number];
}
const grids = new WeakMap<EcoregionData, GridIndex<EcoPoly>>();
function index(data: EcoregionData): GridIndex<EcoPoly> {
  let idx = grids.get(data);
  if (!idx) {
    const items: EcoPoly[] = [];
    for (const e of data.ecoregions) {
      for (const p of e.polys) {
        const r = p[0]!;
        let w = Infinity, s = Infinity, ea = -Infinity, nn = -Infinity;
        for (let i = 0; i < r.length; i += 2) {
          w = Math.min(w, r[i]!); ea = Math.max(ea, r[i]!);
          s = Math.min(s, r[i + 1]!); nn = Math.max(nn, r[i + 1]!);
        }
        items.push({ e, p, b: [w, s, ea, nn] });
      }
    }
    // La cuadrícula guarda a cada polígono en las celdas que toca: una búsqueda mira solo los de su celda.
    grids.set(data, (idx = new GridIndex(items)));
  }
  return idx;
}

/** Ecorregión del punto, o `null` si no cae en ninguna (mar, otro país, fuera de la región). */
export function ecoregionAt(data: EcoregionData, lat: number, lon: number): Ecoregion | null {
  const hit = exactAt(data, lat, lon);
  if (hit) return hit;
  // En la costa el contorno simplificado (~1 km) puede dejar el punto apenas afuera: se prueba a ~3 km a la redonda.
  const d = 0.03;
  return exactAt(data, lat + d, lon) ?? exactAt(data, lat - d, lon) ?? exactAt(data, lat, lon + d) ?? exactAt(data, lat, lon - d);
}

function exactAt(data: EcoregionData, lat: number, lon: number): Ecoregion | null {
  for (const { e, p, b } of index(data).near(lon, lat)) {
    if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
    if (inRing(p[0]!, lon, lat) && !p.slice(1).some((h) => inRing(h, lon, lat))) return e;
  }
  return null;
}

/** Nombre según el idioma de la app. */
export const ecoregionName = (e: Pick<Ecoregion, 'name' | 'nameEs'>, lang: string): string => (lang.startsWith('es') ? e.nameEs : e.name);
export const biomeName = (data: EcoregionData, e: Pick<Ecoregion, 'biome'>): string => data.biomes[String(e.biome)] ?? '';

const R = 6_371_000;
/** Distancia en metros entre dos puntos [lon, lat]. */
export function distanceM(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Búsqueda de una ecorregión por punto (la gruesa sola o la fina con la gruesa de respaldo). */
export type EcoLookup = (lat: number, lon: number) => Ecoregion | null;

/** Dónde hay datos finos (Bosque Andino Patagónico, pisos de Chile) vale la ecorregión fina; en el resto, la gruesa de RESOLVE. */
export function finerLookup(coarse: EcoregionData | null, fine: EcoregionData | null): { lookup: EcoLookup; fineAt: EcoLookup } {
  const fineAt: EcoLookup = (lat, lon) => (fine ? exactAt(fine, lat, lon) : null);
  return { fineAt, lookup: (lat, lon) => fineAt(lat, lon) ?? (coarse ? ecoregionAt(coarse, lat, lon) : null) };
}

export interface EcoregionStretch {
  ecoregion: Ecoregion;
  meters: number;
}

/**
 * Por qué ecorregiones pasó un recorrido y cuántos metros hizo en cada una (en orden de aparición). Cada tramo se asigna a la ecorregión
 * de su punto medio; los tramos fuera de toda ecorregión no se cuentan.
 */
export function ecoregionsAlong(data: EcoregionData, line: [number, number][]): EcoregionStretch[] {
  return ecoregionsAlongWith((lat, lon) => ecoregionAt(data, lat, lon), line);
}

export function ecoregionsAlongWith(lookup: EcoLookup, line: [number, number][]): EcoregionStretch[] {
  const out = new Map<number, EcoregionStretch>();
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const e = lookup((a[1] + b[1]) / 2, (a[0] + b[0]) / 2);
    if (!e) continue;
    const cur = out.get(e.id) ?? { ecoregion: e, meters: 0 };
    cur.meters += distanceM(a, b);
    out.set(e.id, cur);
  }
  return [...out.values()];
}

/**
 * Las ecorregiones (y, si se pasa, los pisos o la cobertura fina) que tocan `view`, con su color, para la leyenda de la capa: cada una
 * tiene su color propio, así que la lista fija serían más de 100; se muestran solo las de la zona del mapa (pedido del dueño, 2026-12-03).
 * Sin repetir nombres, ordenadas alfabéticamente.
 */
export function ecoregionsInView(datas: EcoregionData[], lang: string, view: [number, number, number, number]): { name: string; color: string }[] {
  const out = new Map<string, string>();
  for (const data of datas) {
    for (const e of data.ecoregions) {
      const hit = e.polys.some((p) => {
        // El mismo cruce de recuadros que el recorte de la capa: también cuenta una ecorregión que rodea la vista entera.
        const r = p[0]!;
        let w = Infinity, so = Infinity, ea = -Infinity, no = -Infinity;
        for (let i = 0; i < r.length; i += 2) {
          if (r[i]! < w) w = r[i]!;
          if (r[i]! > ea) ea = r[i]!;
          if (r[i + 1]! < so) so = r[i + 1]!;
          if (r[i + 1]! > no) no = r[i + 1]!;
        }
        return !(ea < view[0] || w > view[2] || no < view[1] || so > view[3]);
      });
      const name = ecoregionName(e, lang);
      if (hit && !out.has(name)) out.set(name, e.color);
    }
  }
  return [...out].map(([name, color]) => ({ name, color })).sort((a, b) => a.name.localeCompare(b.name, lang));
}

/**
 * La misma capa como TEXTO GeoJSON (ver `geologyGeoJSONText`): un conjunto o más (la gruesa y la fina), solo las partes que tocan `view`.
 */
export function ecoregionsGeoJSONText(datas: EcoregionData[], lang: string, view?: [number, number, number, number]): string {
  const ring = (r: number[]): string => {
    let s = '[';
    for (let i = 0; i < r.length; i += 2) s += (i ? ',[' : '[') + r[i] + ',' + r[i + 1] + ']';
    return s + ']';
  };
  const features: string[] = [];
  for (const data of datas) {
    for (const e of data.ecoregions) {
      const polys: string[] = [];
      for (const p of e.polys) {
        if (view) {
          const r = p[0]!;
          let w = Infinity, s = Infinity, ea = -Infinity, nn = -Infinity;
          for (let i = 0; i < r.length; i += 2) {
            if (r[i]! < w) w = r[i]!;
            if (r[i]! > ea) ea = r[i]!;
            if (r[i + 1]! < s) s = r[i + 1]!;
            if (r[i + 1]! > nn) nn = r[i + 1]!;
          }
          if (ea < view[0] || w > view[2] || nn < view[1] || s > view[3]) continue;
        }
        polys.push(`[${p.map(ring).join(',')}]`);
      }
      if (polys.length) features.push(`{"type":"Feature","properties":{"id":${e.id},"name":${JSON.stringify(ecoregionName(e, lang))},"color":"${e.color}"},"geometry":{"type":"MultiPolygon","coordinates":[${polys.join(',')}]}}`);
    }
  }
  return `{"type":"FeatureCollection","features":[${features.join(',')}]}`;
}

/** Para dibujar la capa en el mapa (MapLibre): un polígono por ecorregión, con su color y nombre. */
export function ecoregionsGeoJSON(data: EcoregionData, lang: string): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: data.ecoregions.map((e) => ({
      type: 'Feature',
      properties: { id: e.id, name: ecoregionName(e, lang), color: e.color },
      geometry: {
        type: 'MultiPolygon',
        coordinates: e.polys.map((p) => p.map((r) => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i]!, r[2 * i + 1]!]))),
      },
    })),
  };
}
