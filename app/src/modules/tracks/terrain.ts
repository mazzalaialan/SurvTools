import { elevationAt, type HeightLoader } from '@/modules/maps/measure';
import { decodeTerrarium } from '@/modules/maps/slope';
import { fetchTile, serverTerrain, type ServerArchive } from '@/modules/maps/sources';
import { fill, MAP_CACHE, TERRAIN_TILE, TERRAIN_ZOOM } from '@/modules/maps/tiles';
import type { TrackPoint } from './gpx';

/**
 * La altura del SUELO en cada punto de un recorrido (pendiente 27): del modelo GEDTM30 (OpenGeoHub, CC BY 4.0, sin árboles ni techos), que solo tiene
 * el servidor propio en teselas Terrarium de zoom 12 (`/api/maps/terrain`). Primero se mira lo bajado con las zonas del mapa.
 *
 * - `ok`: todos los puntos tienen altura.
 * - `none`: el servidor tiene el suelo pero no para este recorrido (fuera de la zona o sobre el mar): el desnivel queda con el GPS, para siempre.
 * - `retry`: ahora no se pudo (sin red, sin servidor o un servidor que todavía no lo tiene): queda con el GPS y se vuelve a probar más adelante.
 */
export type TerrainResult = { status: 'ok'; heights: number[][] } | { status: 'none' } | { status: 'retry' };

export interface TerrainDeps {
  archive: () => Promise<ServerArchive | null>;
  load: HeightLoader;
}

/** Tesela del suelo: la de las zonas descargadas o la del servidor. null si ahí no hay datos; tira un error si no se pudo bajar. */
async function terrainTile(x: number, y: number): Promise<Float32Array | null> {
  const hit = typeof caches === 'undefined' ? undefined : await (await caches.open(MAP_CACHE)).match(fill(TERRAIN_TILE, TERRAIN_ZOOM, x, y));
  const png = hit ? await hit.arrayBuffer() : (await fetchTile('terrain', TERRAIN_ZOOM, x, y, { allowPublic: false })).data;
  return png && png.byteLength > 0 ? decodeTerrarium(png) : null;
}

const defaultDeps = (): TerrainDeps => {
  const memo = new Map<string, Promise<Float32Array | null>>();
  return {
    archive: serverTerrain,
    load: (x, y) => {
      const key = `${x}/${y}`;
      if (!memo.has(key)) memo.set(key, terrainTile(x, y));
      return memo.get(key)!;
    },
  };
};

export async function trackTerrain(segments: TrackPoint[][], deps: TerrainDeps = defaultDeps()): Promise<TerrainResult> {
  const pts = segments.flat();
  if (pts.length === 0) return { status: 'none' };
  const archive = await deps.archive().catch(() => null);
  if (!archive) return { status: 'retry' };
  const [w, s, e, n] = archive.bounds;
  if (pts.some(([lat, lon]) => lat < s || lat > n || lon < w || lon > e)) return { status: 'none' };
  try {
    const heights: number[][] = [];
    for (const seg of segments) {
      const h = await Promise.all(seg.map(([lat, lon]) => elevationAt({ lat, lon }, deps.load)));
      if (h.some((v) => v === null)) return { status: 'none' };
      heights.push(h as number[]);
    }
    return { status: 'ok', heights };
  } catch {
    return { status: 'retry' };
  }
}
