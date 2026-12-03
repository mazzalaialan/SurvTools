import type { Country } from '@/core/settings/settings';
import { hasDataFile, loadDataFile } from '@/modules/emergency/dataFile';
import { COMMERCIAL_BUILD } from '@/modules/navigation/sources';
import { loadStoredLayers, onLayersChange } from './zoneLayers';
import { GridIndex, type Box } from './grid';
import { periodColor } from './periods';

/**
 * Geología (unidades, edades y litología): la base de cada país (`geology-<CC>.json`) y, en las zonas descargadas con detalle, las teselas
 * del servidor propio (server/src/layers/geology-detail.ts: SEGEMAR 1:250.000, MIEM 1:500.000, SGB 1:1 M a 1:100.000, INGEMMET 1:100.000).
 * Para un punto vale el detalle si lo hay, y dentro del detalle, la escala más fina.
 */
export interface GeologyUnit {
  name: string;
  litho: string;
  from: string;
  to: string;
  /** Escala de la fuente (denominador), en el detalle por zona: donde se pisan dos, vale la más fina. Las teselas viejas no la traen (1:250.000). */
  scale?: number;
}

export interface GeologyPoly {
  u: number;
  /** [borde, ...huecos], cada anillo [lon, lat, lon, lat, …]. */
  p: number[][];
}

export interface GeologyData {
  generatedAt?: string;
  source?: string;
  units: GeologyUnit[];
  polys: GeologyPoly[];
}

/**
 * Un paquete de geología por país (`geology-<CC>.json`, mismo formato): Argentina (SEGEMAR, CC BY 4.0), Chile (SERNAGEOMIN vía CIGIDEN, solo
 * uso no comercial), Perú (INGEMMET, acceso público, se cita), Uruguay (DINAMIGE, Loureiro et al. 2024), Bolivia, Paraguay y Brasil (Macrostrat, CC BY 4.0).
 * Los de uso no comercial se apagan en una copia paga, con publicidad o institucional (`VITE_COMMERCIAL=1`, ver navigation/sources.ts).
 * `box` es [oeste, sur, este, norte] (con margen): fuera de todas las cajas no se carga nada.
 */
export interface GeologyPack {
  country: Country;
  file: string;
  box: [number, number, number, number];
  /** Rectángulos más para un país que una sola caja cubre mal (Brasil: una caja se metería en Chile y Perú). */
  extraBoxes?: [number, number, number, number][];
  nonCommercial: boolean;
}
export const GEOLOGY_PACKS: GeologyPack[] = [
  { country: 'AR', file: 'geology-AR.json', box: [-74, -56, -53, -21], nonCommercial: false },
  { country: 'CL', file: 'geology-CL.json', box: [-76.5, -56.5, -66, -17], nonCommercial: true },
  { country: 'PE', file: 'geology-PE.json', box: [-82, -19, -68, 0.5], nonCommercial: true },
  { country: 'UY', file: 'geology-UY.json', box: [-58.6, -35.1, -53, -30], nonCommercial: false },
  { country: 'BO', file: 'geology-BO.json', box: [-70, -23, -57, -9], nonCommercial: false },
  { country: 'PY', file: 'geology-PY.json', box: [-63, -28, -54, -19], nonCommercial: false },
  // Brasil: la Amazonia (hasta Acre), el centro y el sur (desde Mato Grosso), y el nordeste.
  { country: 'BR', file: 'geology-BR.json', box: [-74.1, -11.2, -44, 5.4], extraBoxes: [[-62, -34, -34.7, -11.2], [-44, -11.2, -34.7, -1]], nonCommercial: false },
];
/** Los paquetes que esta copia puede usar (en una copia comercial no entran los de uso no comercial). */
export const availablePacks = (commercial: boolean = COMMERCIAL_BUILD): GeologyPack[] => GEOLOGY_PACKS.filter((p) => !(commercial && p.nonCommercial));
export const geologyFile = (country: Country): string | null => GEOLOGY_PACKS.find((p) => p.country === country)?.file ?? null;
/** ¿Algún paquete cubre el punto? (por la caja de cada país). */
export const inGeologyCoverage = (lat: number, lon: number, commercial: boolean = COMMERCIAL_BUILD): boolean =>
  availablePacks(commercial).some((p) => [p.box, ...(p.extraBoxes ?? [])].some((b) => lon > b[0] && lon < b[2] && lat > b[1] && lat < b[3]));

/** «Sin fuente»: la cita de cada paquete cargado se saca de su propio campo `source`. */
export const GEOLOGY_CREDIT = 'SEGEMAR (SIGAM), CC BY 4.0';

export const unitColor = (u: GeologyUnit): string => periodColor(u.to || u.from);
/** «Plioceno» o «Devónico – Carbonífero». */
export const unitAge = (u: GeologyUnit): string => (u.from && u.to && u.from !== u.to ? `${u.from} – ${u.to}` : u.to || u.from);

const basePending = new Map<string, Promise<GeologyData | null>>();
/**
 * Un paquete de país (guardado con los datos del país). Con `download` lo baja si falta; sin él, solo si ya está guardado (la capa nunca
 * baja por su cuenta los de otros países).
 */
export function loadGeologyPack(pack: GeologyPack, download = false): Promise<GeologyData | null> {
  const cached = basePending.get(pack.file);
  if (cached) return cached;
  const p = (async () => {
    if (!download && !(await hasDataFile(pack.file))) {
      basePending.delete(pack.file);
      return null;
    }
    return loadDataFile<GeologyData>(pack.file);
  })().catch(() => {
    basePending.delete(pack.file);
    return null;
  });
  basePending.set(pack.file, p);
  return p;
}
/** Baja el paquete de geología de un país (para el paquete del país); no falla si ese país no tiene. */
export async function downloadGeologyPack(country: Country): Promise<void> {
  const pack = GEOLOGY_PACKS.find((p) => p.country === country);
  if (pack && availablePacks().includes(pack)) {
    await loadGeologyPack(pack, true);
    invalidateGeologyIndex();
  }
}

interface Boxed {
  p: number[][];
  u: GeologyUnit;
  b: [number, number, number, number];
}
export interface GeologyIndex {
  detail: Boxed[];
  base: Boxed[];
  /** Citas de las fuentes cargadas (una por paquete de país y el detalle por zona). */
  credits: string[];
}

function box(p: number[][], u: GeologyUnit): Boxed {
  const r = p[0]!;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (let i = 0; i < r.length; i += 2) {
    w = Math.min(w, r[i]!); e = Math.max(e, r[i]!);
    s = Math.min(s, r[i + 1]!); n = Math.max(n, r[i + 1]!);
  }
  return { p, u, b: [w, s, e, n] };
}

export const boxedFrom = (d: GeologyData | null): Boxed[] => (d ? d.polys.map((x) => box(x.p, d.units[x.u]!)) : []);

const inRing = (ring: number[], lon: number, lat: number): boolean => {
  let inside = false;
  const n = ring.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[2 * i]!, yi = ring[2 * i + 1]!, xj = ring[2 * j]!, yj = ring[2 * j + 1]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

const grids = new WeakMap<Boxed[], GridIndex<Boxed>>();
const scaleOf = (u: GeologyUnit): number => u.scale ?? 250_000;
/** La unidad que contiene el punto; si hay varias (detalle de dos escalas que se pisan), la de escala más fina. */
function find(list: Boxed[], lat: number, lon: number): GeologyUnit | null {
  let grid = grids.get(list);
  if (!grid) grids.set(list, (grid = new GridIndex(list)));
  let best: GeologyUnit | null = null;
  for (const { p, u, b } of grid.near(lon, lat)) {
    if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
    if (best && scaleOf(u) >= scaleOf(best)) continue;
    if (inRing(p[0]!, lon, lat) && !p.slice(1).some((h) => inRing(h, lon, lat))) best = u;
  }
  return best;
}

/** La unidad en el punto: del detalle de las zonas descargadas si lo hay y, si no, de la base nacional. */
export function geologyAt(idx: GeologyIndex, lat: number, lon: number): { unit: GeologyUnit; detail: boolean } | null {
  const d = find(idx.detail, lat, lon);
  if (d) return { unit: d, detail: true };
  const b = find(idx.base, lat, lon) ?? find(idx.base, lat + 0.03, lon) ?? find(idx.base, lat - 0.03, lon) ?? find(idx.base, lat, lon + 0.03) ?? find(idx.base, lat, lon - 0.03);
  return b ? { unit: b, detail: false } : null;
}

let indexPending: Promise<GeologyIndex> | null = null;
/** Se vuelve a armar si cambia lo guardado (se bajó o se borró un paquete o una zona). */
export function invalidateGeologyIndex(): void {
  indexPending = null;
}
onLayersChange(invalidateGeologyIndex);

/** Índice con las bases de los países guardados y todo el detalle de las zonas (se arma una vez y se reutiliza). */
export function loadGeologyIndex(): Promise<GeologyIndex> {
  indexPending ??= buildGeologyIndex().catch((err) => {
    indexPending = null;
    throw err;
  });
  return indexPending;
}

async function buildGeologyIndex(): Promise<GeologyIndex> {
  const packs = availablePacks();
  const [datas, stored] = await Promise.all([Promise.all(packs.map((p) => loadGeologyPack(p))), loadStoredLayers()]);
  const loaded = datas.filter((d): d is GeologyData => !!d);
  return {
    // De la escala más gruesa a la más fina: en el mapa, la fina queda dibujada encima.
    detail: stored.geology.flatMap((t) => boxedFrom(t)).sort((a, b) => scaleOf(b.u) - scaleOf(a.u)),
    base: loaded.flatMap((d) => boxedFrom(d)),
    // Cada tesela trae su cita (una o varias fuentes, separadas por «; »); las teselas viejas de SEGEMAR también la traen.
    credits: [...new Set([...loaded.map((d) => d.source ?? ''), ...stored.geology.flatMap((d) => (d.source ?? 'SEGEMAR, SIGAM, 1:250.000, CC BY 4.0').split('; '))].filter(Boolean))],
  };
}

const R = 6_371_000;
const dist = (a: [number, number], b: [number, number]) => {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export interface GeologyStretch {
  unit: GeologyUnit;
  meters: number;
}
/** Por qué unidades geológicas pasó un recorrido y cuántos metros hizo en cada una (cada tramo, por su punto medio). */
export function geologyAlong(idx: GeologyIndex, line: [number, number][]): GeologyStretch[] {
  const out = new Map<string, GeologyStretch>();
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const hit = geologyAt(idx, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2);
    if (!hit) continue;
    const key = JSON.stringify(hit.unit);
    const cur = out.get(key) ?? { unit: hit.unit, meters: 0 };
    cur.meters += dist(a, b);
    out.set(key, cur);
  }
  return [...out.values()];
}

/** Recorte de lo que se pide al mapa: [oeste, sur, este, norte]. */
export type ViewBox = [number, number, number, number];
const touches = (b: Box, v: ViewBox) => b[2] >= v[0] && b[0] <= v[2] && b[3] >= v[1] && b[1] <= v[3];

const ringText = (r: number[]): string => {
  let s = '[';
  for (let i = 0; i < r.length; i += 2) s += (i ? ',[' : '[') + r[i] + ',' + r[i + 1] + ']';
  return s + ']';
};

/**
 * GeoJSON de la capa como TEXTO, armado directo de los arreglos planos (sin crear decenas de miles de objetos en el hilo principal) y solo
 * con los polígonos que tocan `view` (la base de cada país y el detalle de las zonas); MapLibre lo lee en su propio proceso desde un
 * enlace local (`URL.createObjectURL`). Sin `view`, entra todo.
 */
export function geologyGeoJSONText(idx: GeologyIndex, view?: ViewBox): string {
  const parts: string[] = [];
  for (const list of [idx.base, idx.detail]) {
    for (const { p, u, b } of list) {
      if (view && !touches(b, view)) continue;
      parts.push(`{"type":"Feature","properties":{"name":${JSON.stringify(u.name)},"color":"${unitColor(u)}"},"geometry":{"type":"Polygon","coordinates":[${p.map(ringText).join(',')}]}}`);
    }
  }
  return `{"type":"FeatureCollection","features":[${parts.join(',')}]}`;
}

/** Para dibujar en el mapa: la base y encima el detalle de las zonas. */
export function geologyGeoJSON(idx: GeologyIndex): GeoJSON.FeatureCollection {
  const feature = ({ p, u }: Boxed): GeoJSON.Feature => ({
    type: 'Feature',
    properties: { name: u.name, color: unitColor(u) },
    geometry: { type: 'Polygon', coordinates: p.map((r) => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i]!, r[2 * i + 1]!])) },
  });
  return { type: 'FeatureCollection', features: [...idx.base.map(feature), ...idx.detail.map(feature)] };
}
