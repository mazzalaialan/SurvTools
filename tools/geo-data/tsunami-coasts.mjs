#!/usr/bin/env node
/**
 * Costa del Pacífico de los países de la región que nombran los boletines de tsunami del PTWC
 * (Chile, Perú, Ecuador y Colombia) para saber, sin pedir nada afuera, si un lugar guardado está
 * «cerca de la costa» de un país amenazado: server/src/tsunami/coasts.json
 *
 * Cómo: de cada país se toman los vértices de su contorno que no comparten borde con otro país
 * (la frontera terrestre no es costa) y se rellenan los tramos para que no haya más de ~5 km
 * entre puntos. De Colombia solo va el Pacífico (el Caribe no lo cubre este boletín).
 *
 * Fuente: Natural Earth 1:50 m, admin 0 (dominio público), v5.1.2. Precisión de unos pocos km:
 * alcanza para el umbral de 20 km del aviso.
 *
 * Uso: node tools/geo-data/tsunami-coasts.mjs   (necesita conexión; el resultado se versiona)
 */

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../server/src/tsunami/coasts.json', import.meta.url));
const URL_NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson';
/** Nombre como lo escribe el boletín → código de Natural Earth, y qué parte de la costa va. */
const COUNTRIES = [
  ['CHILE', 'CHL', () => true],
  ['PERU', 'PER', () => true],
  ['ECUADOR', 'ECU', () => true],
  ['COLOMBIA', 'COL', ([x, y]) => y < 7.6 && x < -76.9],
];
const r3 = (n) => Math.round(n * 1e3) / 1e3;
const rad = (d) => (d * Math.PI) / 180;
function km([x1, y1], [x2, y2]) {
  const a = Math.sin(rad(y2 - y1) / 2) ** 2 + Math.cos(rad(y1)) * Math.cos(rad(y2)) * Math.sin(rad(x2 - x1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
const rings = (g) => (g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map((p) => p[0]));

const res = await fetch(URL_NE);
if (!res.ok) throw new Error(`Natural Earth: ${res.status}`);
const features = (await res.json()).features;

const data = { source: 'Natural Earth 1:50 m, admin 0 (dominio público), v5.1.2', countries: {} };
for (const [name, a3, keep] of COUNTRIES) {
  const own = rings(features.find((f) => f.properties.ADM0_A3 === a3).geometry);
  // Vértices de los vecinos cercanos (los que tocan la caja del país, con margen).
  const xs = own.flat().map(([x]) => x);
  const ys = own.flat().map(([, y]) => y);
  const box = [Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1];
  const others = features
    .filter((f) => f.properties.ADM0_A3 !== a3)
    .flatMap((f) => rings(f.geometry).flat())
    .filter(([x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]);
  const coastal = (p) => keep(p) && !others.some((o) => Math.abs(o[0] - p[0]) < 0.05 && Math.abs(o[1] - p[1]) < 0.05 && km(o, p) < 2);
  const out = [];
  for (const ring of own) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      if (!coastal(p)) continue;
      out.push([r3(p[0]), r3(p[1])]);
      const q = ring[i + 1];
      if (!q || !coastal(q)) continue;
      const d = km(p, q);
      // Se rellena entre dos vértices de costa seguidos (un tramo largo cruzaría tierra o un estrecho: no se rellena).
      if (d > 5 && d < 60) {
        const n = Math.ceil(d / 5);
        for (let k = 1; k < n; k++) out.push([r3(p[0] + ((q[0] - p[0]) * k) / n), r3(p[1] + ((q[1] - p[1]) * k) / n)]);
      }
    }
  }
  data.countries[name] = out;
}
await writeFile(OUT, JSON.stringify(data));
console.log(Object.entries(data.countries).map(([n, pts]) => `${n} ${pts.length}`).join(', ') + ` → ${OUT} (${JSON.stringify(data).length} bytes)`);
