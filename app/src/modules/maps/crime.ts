import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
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

/**
 * Por país: van con los datos del país (countryDownload.ts). Montevideo por barrio y seccional (tools/crime-data/uruguay.mjs). Brasil, por
 * sector (`BR-<sector>`, con los archivos del sector en sectors.ts): el estado de Rio de Janeiro por área de delegacia (tools/crime-data/rio.mjs).
 */
export const CRIME_FILES_BY_COUNTRY: Record<string, string[]> = {
  AR: ['crime-AR-CABA.json', 'crime-AR-HD.json'],
  UY: ['crime-UY-MVD.json', 'crime-UY-HD.json'],
  'BR-sudeste': ['crime-BR-RJ.json'],
};
export const CRIME_FILES = Object.values(CRIME_FILES_BY_COUNTRY).flat();

/**
 * violent y street: solo la Ciudad (BA Data). homicide: todo el país, con la base de homicidios dolosos del SNIC
 * (tools/crime-data/homicides.mjs, decisión del dueño del 2026-12-18): fuera de la Ciudad no hay robos ni hurtos más finos que el
 * departamento, y por departamento no se ve nada útil.
 */
export type CrimeKind = 'violent' | 'street' | 'homicide';
export const CRIME_KINDS: CrimeKind[] = ['violent', 'street', 'homicide'];

export interface CrimePack {
  region: string;
  name: string;
  generatedAt: string;
  years: number[];
  dataUntil: string;
  source: { name: string; url: string; license: string };
  /** Sin el campo en los paquetes por zona. */
  grid?: CrimeGrid;
  minCount: number;
  /** Los grupos que trae, en el orden de las cuentas de `cells` (sin el campo: los de la Ciudad). */
  kinds?: CrimeKind[];
  /**
   * density (la Ciudad): el color compara los hechos por km² con el promedio de `cityAreaKm2`. count (homicidios del país): el color sale
   * de la cuenta, porque no hay un promedio que sirva para todo el país; solo vienen los hexágonos con `minCount` o más.
   */
  mode?: 'density' | 'count';
  cityAreaKm2?: number;
  totals?: Partial<Record<CrimeKind, number>>;
  /** Hechos por km² con los que se compara cada grupo (Montevideo); sin el campo, `totals` / `cityAreaKm2`. */
  refDensity?: Partial<Record<CrimeKind, number>>;
  /**
   * Zonas oficiales en lugar de hexágonos (Montevideo: la fuente no trae coordenadas, solo barrio o seccional). `n`: una cuenta por grupo
   * de `kinds` (0 = menos de `minCount`); `rings`: anillos exteriores planos [lon, lat, …]. Con zonas, `cells` viene vacío.
   */
  zones?: CrimeZone[];
  /** Qué son las zonas, para la leyenda. */
  zoneUnit?: 'barrio' | 'seccional' | 'delegacia';
  /** Barrio de la Ciudad, o departamento y provincia en el paquete del país. */
  barrios: string[];
  /** [q, r, una cuenta por grupo de `kinds`, índice del barrio]; 0 = menos de `minCount`. */
  cells: number[][];
}

export interface CrimeGrid {
  origin: [number, number];
  sizeKm: number;
  kx: number;
  ky: number;
}

export interface CrimeZone {
  name: string;
  km2: number;
  n: number[];
  rings: number[][];
}

export const packKinds = (pack: CrimePack): CrimeKind[] => pack.kinds ?? ['violent', 'street'];

/** Lo que lleva cada hexágono del mapa (y la ficha al tocarlo). */
export interface CrimeCellProps {
  /** «región:q,r» (o «región:nombre» en los paquetes por zona): la misma zona en los dos grupos (la ficha se rehace al cambiar de grupo). */
  id: string;
  /** Hechos del grupo en los años del paquete; 0 = menos de `minCount`. */
  n: number;
  /** El otro grupo, para la ficha (null si el paquete trae uno solo). */
  other: number | null;
  /** Veces el promedio de la Ciudad por km² (0 si hay menos de `minCount`). */
  ratio: number;
  /** Escalón de color: 0 = menos de 5, 1 = menos de la mitad del promedio … 5 = 4 veces o más. */
  level: number;
  barrio: string | null;
  pack: string;
  /** Es una zona oficial entera (barrio o seccional), no un hexágono. */
  zone?: boolean;
}

type CrimeGeometry = Polygon | MultiPolygon;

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
export function hexAt(grid: CrimeGrid, lat: number, lon: number): [number, number] {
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
export function hexPolygon(grid: CrimeGrid, q: number, r: number): [number, number][] {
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

/** Escalón por cuenta (modo count): de `min` a 2 × `min` − 1, el 4; 2 × `min` o más, el 5. */
export function countLevel(n: number, min: number): number {
  return n >= 2 * min ? 5 : n >= min ? 4 : 0;
}

/** Los hexágonos (o zonas) de un paquete para un grupo, con su escalón de color (vacío si el paquete no trae ese grupo). */
export function crimeCells(pack: CrimePack, kind: CrimeKind): FeatureCollection<CrimeGeometry, CrimeCellProps> {
  const kinds = packKinds(pack);
  const i = kinds.indexOf(kind);
  const features: Feature<CrimeGeometry, CrimeCellProps>[] = [];
  if (i < 0) return { type: 'FeatureCollection', features };
  const ref = pack.mode === 'count' ? 0 : (pack.refDensity?.[kind] ?? (pack.totals?.[kind] ?? 0) / (pack.cityAreaKm2 ?? 1));
  const props = (id: string, n: number, other: number | null, area: number, barrio: string | null): CrimeCellProps => {
    const ratio = n && ref ? Math.round((n / area / ref) * 10) / 10 : 0;
    return { id, n, other, ratio, level: pack.mode === 'count' ? countLevel(n, pack.minCount) : crimeLevel(n, ratio), barrio, pack: pack.region };
  };
  const other = (counts: number[]) => (kinds.length === 2 ? (counts[1 - i] ?? 0) : null);
  for (const z of pack.zones ?? []) {
    const coordinates = z.rings.map((r) => {
      const ring: [number, number][] = [];
      for (let k = 0; k < r.length; k += 2) ring.push([r[k]!, r[k + 1]!]);
      return [ring];
    });
    features.push({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates }, properties: { ...props(`${pack.region}:${z.name}`, z.n[i] ?? 0, other(z.n), z.km2, z.name), zone: true } });
  }
  const area = hexAreaKm2(pack.grid?.sizeKm ?? 1);
  for (const cell of pack.cells) {
    const [q, r] = cell as [number, number];
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [hexPolygon(pack.grid!, q, r)] },
      properties: props(`${pack.region}:${q},${r}`, cell[2 + i] ?? 0, other(cell.slice(2)), area, pack.barrios[cell[2 + kinds.length]!] ?? null),
    });
  }
  return { type: 'FeatureCollection', features };
}

let pending: Promise<CrimePack[]> | null = null;

/**
 * Los paquetes de delitos (la Ciudad, 16 KB, los homicidios del país, 8 KB, y Montevideo, 98 KB): guardados si ya se bajaron con los datos de Argentina; si no, se leen de la app y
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
export function crimeLayer(packs: CrimePack[], kind: CrimeKind): FeatureCollection<CrimeGeometry, CrimeCellProps> | null {
  if (!packs.length) return null;
  return { type: 'FeatureCollection', features: packs.flatMap((p) => crimeCells(p, kind).features.filter((f) => f.properties.level >= CRIME_MIN_LEVEL)) };
}

/** La misma zona en otro grupo (para la ficha abierta cuando se cambia de grupo). */
export function crimeCellById(packs: CrimePack[], kind: CrimeKind, id: string): CrimeCellProps | null {
  const pack = packs.find((p) => id.startsWith(`${p.region}:`));
  return pack ? (crimeCells(pack, kind).features.find((f) => f.properties.id === id)?.properties ?? null) : null;
}
