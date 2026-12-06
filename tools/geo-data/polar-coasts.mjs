#!/usr/bin/env node
/**
 * Costas del hemisferio sur, al sur de 25° S, para dibujar encima del gráfico del agujero de ozono (vista desde el polo; ver
 * app/src/modules/weathermap/OzoneHoleChart.tsx): app/src/modules/weathermap/polarCoasts.json
 *
 * Fuente: Natural Earth 1:110 m, costas (dominio público), v5.1.2. Se cortan las líneas donde salen del recorte y se redondea a 0,1°
 * (el gráfico mide unos 480 px: alcanza de sobra).
 *
 * Uso: node tools/geo-data/polar-coasts.mjs   (necesita conexión; el resultado se versiona)
 */

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../app/src/modules/weathermap/polarCoasts.json', import.meta.url));
const URL_NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_coastline.geojson';
const LIMIT = -25;
const r1 = (n) => Math.round(n * 10) / 10;

const res = await fetch(URL_NE);
if (!res.ok) throw new Error(`Natural Earth: ${res.status}`);
const lines = [];
for (const f of (await res.json()).features) {
  const parts = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const part of parts) {
    let cur = [];
    for (const [x, y] of part) {
      if (y <= LIMIT) {
        const p = [r1(x), r1(y)];
        const last = cur[cur.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) cur.push(p);
      } else if (cur.length) {
        if (cur.length > 1) lines.push(cur);
        cur = [];
      }
    }
    if (cur.length > 1) lines.push(cur);
  }
}
const out = { source: 'Natural Earth 1:110 m, costas (dominio público), v5.1.2', limitLat: LIMIT, lines };
await writeFile(OUT, JSON.stringify(out));
console.log(`${lines.length} líneas, ${lines.reduce((n, l) => n + l.length, 0)} puntos → ${OUT}`);
