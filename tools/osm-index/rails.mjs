#!/usr/bin/env node
/**
 * Vías de tren y subte por país (punto 31, etapa 2b), para que el grupo sepa si alguien va en tren (TripWatch.java: en un vehículo y casi
 * todas las posiciones a menos de ~40 m de una vía). Lee el OPL de las vías de UN país, con coordenadas en los tramos y ya recortadas con
 * su frontera (tools/osm-index/countries.sh y brazil.sh), y escribe el JSON en la salida. A mano, con osmium:
 *
 *   osmium tags-filter X.osm.pbf w/railway=rail,light_rail,subway,narrow_gauge -o r.pbf && osmium extract -p PAIS.geojson r.pbf -o rc.pbf
 *   osmium add-locations-to-ways rc.pbf -o rl.pbf && osmium cat rl.pbf -t way -f opl,locations_on_ways=true | node tools/osm-index/rails.mjs AR 2026-12-05 > rails-AR.json
 *
 * Entran las vías en uso (las abandonadas o en desuso llevan otro valor de railway y no pasan el filtro), también las de carga: por ahí
 * también pasan trenes de pasajeros. No entran los desvíos, playas y ramales internos (service=yard, siding, spur, crossover): son cortos y
 * quedan pegados a la vía principal. Cada tramo se simplifica a ~15 m (sobra para la distancia de 40 m) y sale como una lista plana de
 * enteros [lat × 1e5, lon × 1e5, …]: es lo que pasa la web al servicio nativo, sin conversiones.
 * Licencia ODbL: crédito «© colaboradores de OpenStreetMap».
 */
import { createInterface } from 'node:readline';

const SKIP_SERVICE = new Set(['yard', 'siding', 'spur', 'crossover']);
const TOL_M = 15;
const rad = Math.PI / 180;

/** Un tramo del OPL (`w… T… N…`) a [lat, lon][], o null si no es una vía que sirva. Exportada para la prueba. */
export function railOf(line) {
  if (line[0] !== 'w') return null;
  const field = (c) => line.split(' ').find((p) => p[0] === c)?.slice(1) ?? '';
  const tags = Object.fromEntries(field('T').split(',').map((kv) => kv.split('=')));
  if (!['rail', 'light_rail', 'subway', 'narrow_gauge'].includes(tags.railway) || SKIP_SERVICE.has(tags.service)) return null;
  const pts = [...field('N').matchAll(/x(-?[\d.]+)y(-?[\d.]+)/g)].map((m) => [+m[2], +m[1]]);
  return pts.length >= 2 ? pts : null;
}

/** Douglas-Peucker sobre [x, y, …] en metros. Copia de tools/lib/osm-geo.mjs: en Docker solo se monta esta carpeta (countries.sh). */
function simplify(p, tol) {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const stack = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1];
    const len = Math.hypot(dx, dy) || 1e-12;
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (p[i][0] - p[a][0]) - dx * (p[i][1] - p[a][1])) / len;
      if (d > max) [max, idx] = [d, i];
    }
    if (max > tol) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return p.filter((_, i) => keep[i]);
}

/** Simplifica en metros (proyección local, como trails.mjs) y aplana a enteros. */
export function flatLine(pts) {
  const k = Math.cos(pts[0][0] * rad) * 111_320;
  const kept = simplify(pts.map(([lat, lon]) => [lon * k, lat * 111_320, lat, lon]), TOL_M);
  return kept.flatMap(([, , lat, lon]) => [Math.round(lat * 1e5), Math.round(lon * 1e5)]);
}

// Solo al correrlo (la prueba lo importa).
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const [, , cc, osmDate] = process.argv;
  if (!cc) {
    console.error('Uso: … | node tools/osm-index/rails.mjs <PAÍS> [fecha-del-extracto] > rails-<PAÍS>.json');
    process.exit(1);
  }
  const lines = [];
  for await (const l of createInterface({ input: process.stdin })) {
    const pts = railOf(l);
    if (pts) lines.push(flatLine(pts));
  }
  const out = {
    country: cc,
    generatedAt: new Date().toISOString(),
    osmDate: osmDate || null,
    source: 'OpenStreetMap (railway=rail, light_rail, subway, narrow_gauge)',
    license: 'ODbL',
    lines,
  };
  process.stdout.write(JSON.stringify(out));
  console.error(`${cc}: ${lines.length} tramos, ${lines.reduce((s, l) => s + l.length / 2, 0)} puntos`);
}
