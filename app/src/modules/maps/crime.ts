import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { loadDataFile } from '@/modules/emergency/dataFile';

/**
 * Capa «Delitos» del mapa (pendiente 18, etapa 0; docs/investigaciones/zonas-peligrosas.md). Hechos registrados de la Ciudad de Buenos
 * Aires (BA Data, CC BY) contados por tools/crime-data/caba.mjs en hexágonos de ~500 m y tres años, en dos grupos: violentos
 * (homicidios, lesiones y robos con arma) y en la calle (robos sin arma y hurtos). El archivo no trae puntos, fechas ni horas: solo la
 * cuenta por hexágono, con 0 cuando hubo menos de 5 (para no señalar un hecho suelto).
 *
 * El color compara la densidad del hexágono (hechos por km²) con el promedio de la Ciudad: no se usa la población, porque en el centro
 * vive poca gente y pasa muchísima, y la tasa por residente lo exagera.
 */

export const CRIME_FILES = ['crime-AR-CABA.json'];

export type CrimeKind = 'violent' | 'street';

export interface CrimePack {
  region: string;
  name: string;
  generatedAt: string;
  years: number[];
  dataUntil: string;
  source: { name: string; url: string; license: string };
  grid: { origin: [number, number]; sizeKm: number; kx: number; ky: number };
  minCount: number;
  cityAreaKm2: number;
  totals: Record<CrimeKind, number>;
  barrios: string[];
  /** [q, r, violentos, en la calle, índice del barrio]; 0 = menos de `minCount`. */
  cells: [number, number, number, number, number][];
}

/** Lo que lleva cada hexágono del mapa (y la ficha al tocarlo). */
export interface CrimeCellProps {
  /** «región:q,r»: la misma zona en los dos grupos (la ficha se rehace al cambiar de grupo). */
  id: string;
  /** Hechos del grupo en los años del paquete; 0 = menos de `minCount`. */
  n: number;
  /** El otro grupo, para la ficha. */
  other: number;
  /** Veces el promedio de la Ciudad por km² (0 si hay menos de `minCount`). */
  ratio: number;
  /** Escalón de color: 0 = menos de 5, 1 = menos de la mitad del promedio … 5 = 4 veces o más. */
  level: number;
  barrio: string | null;
  pack: string;
}

/**
 * Desde qué escalón se pinta (pedido del dueño, 2026-12-07): solo los lugares a evitar, 2 veces el promedio o más. El resto de la
 * Ciudad queda sin pintar para que el mapa se lea y resalten los puntos calientes.
 */
export const CRIME_MIN_LEVEL = 4;

/** Opacidad de cada escalón en el mapa y en la leyenda (un solo tono); los de abajo de `CRIME_MIN_LEVEL` no se dibujan. */
export const CRIME_OPACITY = [0, 0, 0, 0, 0.38, 0.62];

/** Cortes de `ratio` entre escalones (1 a 5). */
export const CRIME_BREAKS = [0.5, 1, 2, 4];

export function crimeLevel(count: number, ratio: number): number {
  if (!count) return 0;
  let level = 1;
  for (const b of CRIME_BREAKS) if (ratio >= b) level++;
  return level;
}

/** Superficie de un hexágono de radio `s` km (vértice arriba). */
export function hexAreaKm2(s: number): number {
  return ((3 * Math.sqrt(3)) / 2) * s * s;
}

/** Hexágono (q, r) que contiene un punto: la misma cuenta que `hexAt` de tools/crime-data/caba.mjs. */
export function hexAt(grid: CrimePack['grid'], lat: number, lon: number): [number, number] {
  const x = (lon - grid.origin[1]) * grid.kx;
  const y = (lat - grid.origin[0]) * grid.ky;
  const qf = ((Math.sqrt(3) / 3) * x - y / 3) / grid.sizeKm;
  const rf = ((2 / 3) * y) / grid.sizeKm;
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return [q + 0, r + 0];
}

/** Polígono del hexágono (q, r) en lon/lat, cerrado. */
export function hexPolygon(grid: CrimePack['grid'], q: number, r: number): [number, number][] {
  const s = grid.sizeKm;
  const cx = s * Math.sqrt(3) * (q + r / 2);
  const cy = s * 1.5 * r;
  const ring: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = ((60 * i + 30) * Math.PI) / 180;
    const x = cx + s * Math.cos(a);
    const y = cy + s * Math.sin(a);
    ring.push([round6(grid.origin[1] + x / grid.kx), round6(grid.origin[0] + y / grid.ky)]);
  }
  ring.push(ring[0]!);
  return ring;
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Los hexágonos de un paquete para un grupo, con su escalón de color. */
export function crimeCells(pack: CrimePack, kind: CrimeKind): FeatureCollection<Polygon, CrimeCellProps> {
  const area = hexAreaKm2(pack.grid.sizeKm);
  const cityDensity = pack.totals[kind] / pack.cityAreaKm2;
  const features: Feature<Polygon, CrimeCellProps>[] = [];
  for (const [q, r, violent, street, bi] of pack.cells) {
    const n = kind === 'violent' ? violent : street;
    const other = kind === 'violent' ? street : violent;
    const ratio = n && cityDensity ? Math.round((n / area / cityDensity) * 10) / 10 : 0;
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [hexPolygon(pack.grid, q, r)] },
      properties: { id: `${pack.region}:${q},${r}`, n, other, ratio, level: crimeLevel(n, ratio), barrio: pack.barrios[bi] ?? null, pack: pack.region },
    });
  }
  return { type: 'FeatureCollection', features };
}

let pending: Promise<CrimePack[]> | null = null;

/**
 * Los paquetes de delitos (hoy solo CABA, 16 KB): guardados si ya se bajaron con los datos de Argentina; si no, se leen de la app y
 * quedan guardados. Vacío si no se pudo (sin conexión y sin bajar).
 */
export function loadCrime(): Promise<CrimePack[]> {
  pending ??= Promise.all(CRIME_FILES.map((f) => loadDataFile<CrimePack>(f).catch(() => null))).then((packs) => {
    const ok = packs.filter((p): p is CrimePack => !!p);
    if (!ok.length) pending = null;
    return ok;
  });
  return pending;
}

/** Une los hexágonos de todos los paquetes para un grupo. */
export function crimeLayer(packs: CrimePack[], kind: CrimeKind): FeatureCollection<Polygon, CrimeCellProps> | null {
  if (!packs.length) return null;
  return { type: 'FeatureCollection', features: packs.flatMap((p) => crimeCells(p, kind).features.filter((f) => f.properties.level >= CRIME_MIN_LEVEL)) };
}

/** La misma zona en otro grupo (para la ficha abierta cuando se cambia de grupo). */
export function crimeCellById(packs: CrimePack[], kind: CrimeKind, id: string): CrimeCellProps | null {
  const pack = packs.find((p) => id.startsWith(`${p.region}:`));
  return pack ? (crimeCells(pack, kind).features.find((f) => f.properties.id === id)?.properties ?? null) : null;
}
