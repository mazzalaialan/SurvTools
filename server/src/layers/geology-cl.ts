import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { tileBounds, type TileId } from './tiles.ts';
import { GEOLOGY_TILE_DEG, type GeologyTile, type GeologyUnit } from './segemar.ts';

/**
 * Geología fina de Chile: las cartas 1:100.000 y 1:250.000 de SERNAGEOMIN (102 cartas, casi todas del norte), que no tienen un servicio
 * en línea que se pueda consultar por zona como los otros países. Se arman una vez con tools/geology-data/build-cl-sheets.mjs en un
 * archivo (`<DATA_DIR>/geology/cl-detail.json.gz`, unos 8 MB) que el servidor lee la primera vez que se lo piden y deja en memoria.
 * Sin el archivo, Chile no tiene detalle (la app sigue con su base 1:1.000.000). Uso no comercial, como la base.
 */
interface ClPoly {
  u: number;
  /** Caja del borde exterior: [oeste, sur, este, norte]. */
  b: [number, number, number, number];
  p: number[][];
}
interface ClData {
  units: GeologyUnit[];
  polys: ClPoly[];
}

let file = join(process.env.DATA_DIR ?? './data', 'geology', 'cl-detail.json.gz');
let data: ClData | null | undefined;
/** Índice por tesela de 0,4°: qué polígonos la tocan. */
let byTile: Map<string, number[]> | undefined;

/** Cambia el archivo (lo usan el arranque, con la carpeta de datos de la configuración, y las pruebas). */
export function setClDetailFile(path: string): void {
  file = path;
  data = undefined;
  byTile = undefined;
}

function load(): ClData | null {
  if (data !== undefined) return data;
  data = existsSync(file) ? (JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as ClData) : null;
  byTile = new Map();
  data?.polys.forEach((p, i) => {
    const d = GEOLOGY_TILE_DEG;
    for (let x = Math.floor((p.b[0] + 180) / d); x <= Math.floor((p.b[2] + 180) / d); x++)
      for (let y = Math.floor((p.b[1] + 90) / d); y <= Math.floor((p.b[3] + 90) / d); y++) {
        const k = `${x},${y}`;
        const list = byTile!.get(k);
        if (list) list.push(i);
        else byTile!.set(k, [i]);
      }
  });
  return data;
}

/** La tesela con los polígonos que la tocan (enteros, como los devuelven los servicios de los otros países). */
export async function clTile(t: TileId): Promise<GeologyTile> {
  const d = load();
  const units: GeologyUnit[] = [];
  const polys: GeologyTile['polys'] = [];
  if (!d) return { x: t.x, y: t.y, units, polys };
  const map = new Map<number, number>();
  const b = tileBounds(t, GEOLOGY_TILE_DEG);
  for (const i of byTile!.get(`${t.x},${t.y}`) ?? []) {
    const p = d.polys[i]!;
    if (p.b[2] <= b.west || p.b[0] >= b.east || p.b[3] <= b.south || p.b[1] >= b.north) continue;
    let u = map.get(p.u);
    if (u === undefined) map.set(p.u, (u = units.push(d.units[p.u]!) - 1));
    polys.push({ u, p: p.p });
  }
  return { x: t.x, y: t.y, units, polys };
}

/** Punto dentro de un anillo plano [lon, lat, …] (regla par-impar). */
function inRing(r: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [r[i]!, r[i + 1]!, r[j]!, r[j + 1]!];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** La unidad en un punto; si se pisan dos cartas, la de escala más fina. */
export async function clPoint(lat: number, lon: number): Promise<GeologyUnit | null> {
  const d = load();
  if (!d) return null;
  const k = `${Math.floor((lon + 180) / GEOLOGY_TILE_DEG)},${Math.floor((lat + 90) / GEOLOGY_TILE_DEG)}`;
  let best: { u: GeologyUnit; area: number } | null = null;
  for (const i of byTile!.get(k) ?? []) {
    const p = d.polys[i]!;
    if (lon < p.b[0] || lon > p.b[2] || lat < p.b[1] || lat > p.b[3]) continue;
    const [outer, ...holes] = p.p;
    if (!outer || !inRing(outer, lon, lat) || holes.some((h) => inRing(h, lon, lat))) continue;
    const u = d.units[p.u]!;
    // A igual escala gana el polígono más chico: una isla dentro de otro cuyo hueco se perdió al simplificar.
    const area = (p.b[2] - p.b[0]) * (p.b[3] - p.b[1]);
    const [s, bs] = [u.scale ?? Infinity, best?.u.scale ?? Infinity];
    if (!best || s < bs || (s === bs && area < best.area)) best = { u, area };
  }
  return best?.u ?? null;
}
