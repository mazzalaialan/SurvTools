/**
 * Arma terrain.pmtiles para el servidor: la altura del SUELO (sin árboles ni techos) en teselas Terrarium, las mismas que la elevación del
 * mapa (`elevation.pmtiles`, de Terrain Tiles de AWS, que mide la superficie con la vegetación y las casas). La app la usa para el desnivel de
 * los recorridos grabados (pendiente 27: el GPS de un teléfono sin barómetro se queda corto en las subidas). Fuente: GEDTM30 v1.2 (ver gedtm.ts).
 *
 *   node src/maps/buildTerrain.ts --out /ruta/maps/terrain.pmtiles
 *   (opcional: --bounds oeste,sur,este,norte  --zoom 12  --cache /ruta/gedtm-ifd.bin)
 *
 * Solo un zoom (12 por defecto: ~31 m por píxel a 35° S, el tamaño del píxel del modelo). Por defecto: la zona de la elevación (Argentina,
 * Chile, Uruguay, Bolivia y Perú) estirada hasta los 40° O para sumar Paraguay y el sur y centro de Brasil. Se puede cortar y volver a correr:
 * lo armado queda en `<out>.parts.sqlite`. Las teselas sin ningún dato (mar abierto) no se guardan.
 */
import { rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { encodePng } from '../rain/map.ts';
import { DEFAULT_BOUNDS, tilesIn } from './buildElevation.ts';
import { GEDTM_ATTRIBUTION, GedtmReader } from './gedtm.ts';
import { PmtilesWriter } from './pmtiles.ts';

export const TERRAIN_ZOOM = 12;
/** La de la elevación estirada al este: suma Paraguay y el sur y centro de Brasil (hasta Río de Janeiro). */
export const TERRAIN_BOUNDS = { west: DEFAULT_BOUNDS.west, south: DEFAULT_BOUNDS.south, east: -40, north: DEFAULT_BOUNDS.north };

const SIZE = 256;

/** Esquinas de una tesela de Mercator: [oeste, sur, este, norte]. */
export function tileBounds(z: number, x: number, y: number): [number, number, number, number] {
  const n = 2 ** z;
  const lat = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) * 180) / Math.PI;
  return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
}

/**
 * Codificación Terrarium (la de Terrain Tiles): altura = R·256 + G + B/256 − 32768. Se redondea a 0,25 m: el modelo trae pasos de 0,1 m pero su
 * error es de metros, y esos decimales son casi todo el peso de la imagen (con el filtro Paeth y deflate 6, ~48 KB por tesela en vez de ~125 KB; el nivel 9 ahorra un 6 % y tarda 10 veces más).
 */
export const TERRAIN_STEP_M = 0.25;
export function terrarium(h: number, out: Uint8Array, i: number) {
  const v = Math.max(0, Math.min(65535.75, Math.round(h / TERRAIN_STEP_M) * TERRAIN_STEP_M + 32768));
  out[i] = Math.floor(v / 256);
  out[i + 1] = Math.floor(v) % 256;
  out[i + 2] = Math.floor((v - Math.floor(v)) * 256);
  out[i + 3] = 255;
}

/** Una tesela: la altura en el centro de cada píxel. null si no tiene ningún dato. Donde falta (mar abierto) va 0 m. */
export async function renderTile(reader: Pick<GedtmReader, 'prefetch' | 'heightGrid'>, z: number, x: number, y: number): Promise<Buffer | null> {
  const [w, s, e, n] = tileBounds(z, x, y);
  await reader.prefetch(w, s, e, n);
  const N = 2 ** z;
  const lats = Float64Array.from({ length: SIZE }, (_, py) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (py + 0.5) / SIZE)) / N))) * 180) / Math.PI);
  const lons = Float64Array.from({ length: SIZE }, (_, px) => ((x + (px + 0.5) / SIZE) / N) * 360 - 180);
  const h = reader.heightGrid(lats, lons);
  const rgba = new Uint8Array(SIZE * SIZE * 4);
  let any = false;
  for (let i = 0; i < h.length; i++) {
    const v = h[i]!;
    if (!Number.isNaN(v)) any = true;
    terrarium(Number.isNaN(v) ? 0 : v, rgba, i * 4);
  }
  return any ? encodePng(SIZE, SIZE, rgba, { paeth: true, level: 6 }) : null;
}

/** Teselas del modelo guardadas descomprimidas (16 MB cada una): alcanza para dos filas de una franja y lo que se baja por adelantado. */
const KEEP = 40;
/** Cuántas teselas de las que siguen se piden por adelantado (unas 3 o 4 teselas del modelo). */
const LOOKAHEAD = 160;
/** Ancho de cada franja, en teselas del modelo (~4,5°). */
const STRIP = 8;

/**
 * Orden para armar: por franjas de `STRIP` teselas del modelo de ancho, de norte a sur dentro de cada franja, por filas del modelo, y en cada fila
 * de oeste a este. Así cada tesela del modelo se baja una sola vez (salvo en el borde de las franjas: ~1/8 de más), con pocas en memoria.
 */
export function terrainOrder<T extends { z: number; x: number; y: number }>(tiles: T[], layout: Pick<GedtmReader['layout'], 'originLon' | 'originLat' | 'res' | 'tileW' | 'tileH'>): T[] {
  const key = (t: T) => {
    const [w, , , n] = tileBounds(t.z, t.x, t.y);
    const col = Math.floor((w - layout.originLon) / layout.res / layout.tileW);
    const row = Math.floor((layout.originLat - n) / layout.res / layout.tileH);
    return [Math.floor(col / STRIP), row, t.x, t.y];
  };
  const keyed = tiles.map((t) => ({ t, k: key(t) }));
  keyed.sort((a, b) => a.k[0]! - b.k[0]! || a.k[1]! - b.k[1]! || a.k[2]! - b.k[2]! || a.k[3]! - b.k[3]!);
  return keyed.map((e) => e.t);
}

export async function buildTerrain(opts: { out: string; bounds: typeof TERRAIN_BOUNDS; zoom: number; ifdCache?: string; log?: (s: string) => void }) {
  const log = opts.log ?? ((s: string) => console.log(s));
  const reader = await GedtmReader.open({ ifdCache: opts.ifdCache, keep: KEEP });
  const tiles = terrainOrder(tilesIn(opts.bounds, opts.zoom).filter((t) => t.z === opts.zoom), reader.layout);
  const partsPath = `${opts.out}.parts.sqlite`;
  const parts = new DatabaseSync(partsPath);
  // data NULL: tesela revisada y sin datos (mar), para no volver a mirarla al retomar.
  parts.exec('CREATE TABLE IF NOT EXISTS tiles (id INTEGER PRIMARY KEY, data BLOB)');
  const has = parts.prepare('SELECT 1 FROM tiles WHERE id = ?');
  const put = parts.prepare('INSERT OR REPLACE INTO tiles (id, data) VALUES (?, ?)');
  const missing = tiles.filter((t) => !has.get(t.id));
  log(`${tiles.length} teselas en la zona, faltan ${missing.length}.`);
  const started = Date.now();
  let done = 0;
  // Mientras se arma una tesela, se van bajando las partes del modelo de las que siguen (si no, la descarga va de a una y tarda ~15 h).
  const ahead = (i: number) => {
    const t = missing[i];
    if (!t) return;
    const [w, s, e, n] = tileBounds(t.z, t.x, t.y);
    reader.prefetch(w, s, e, n).catch(() => undefined);
  };
  for (let i = 0; i < LOOKAHEAD; i += 8) ahead(i);
  for (let i = 0; i < missing.length; i++) {
    const t = missing[i]!;
    if (i % 8 === 0) ahead(i + LOOKAHEAD);
    put.run(t.id, await renderTile(reader, t.z, t.x, t.y));
    if (++done % 2000 === 0 || done === missing.length) {
      const perSec = done / ((Date.now() - started) / 1000);
      log(`  ${done}/${missing.length} (${perSec.toFixed(1)}/s, ${Math.round(reader.downloadedBytes / 1024 / 1024)} MB bajados, faltan ~${Math.round((missing.length - done) / perSec / 60)} min)`);
    }
  }

  log('Armando el archivo…');
  const writer = await PmtilesWriter.create(opts.out);
  const wanted = new Set(tiles.map((t) => t.id));
  for (const row of parts.prepare('SELECT id, data FROM tiles WHERE data IS NOT NULL ORDER BY id').iterate() as Iterable<{ id: number; data: Uint8Array }>)
    if (wanted.has(row.id)) await writer.add(row.id, row.data);
  const result = await writer.finish(opts.out, {
    tileType: 'png',
    tileCompression: 'none',
    minZoom: opts.zoom,
    maxZoom: opts.zoom,
    bounds: opts.bounds,
    metadata: { name: 'VikArg terrain', encoding: 'terrarium', attribution: GEDTM_ATTRIBUTION },
  });
  parts.close();
  rmSync(partsPath, { force: true });
  log(`Listo: ${opts.out}: ${result.tiles} teselas (${result.contents} distintas), ${Math.round(result.bytes / 1024 / 1024)} MB.`);
  return result;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { out: { type: 'string' }, bounds: { type: 'string' }, zoom: { type: 'string' }, cache: { type: 'string' } } });
  if (!values.out) {
    console.error('Falta --out (ej.: --out ./maps/terrain.pmtiles)');
    process.exit(1);
  }
  const b = values.bounds?.split(',').map(Number);
  const bounds = b && b.length === 4 && b.every(Number.isFinite) ? { west: b[0]!, south: b[1]!, east: b[2]!, north: b[3]! } : TERRAIN_BOUNDS;
  await buildTerrain({ out: values.out, bounds, zoom: Number(values.zoom ?? TERRAIN_ZOOM), ifdCache: values.cache ?? `${values.out}.gedtm-ifd.bin` });
}
