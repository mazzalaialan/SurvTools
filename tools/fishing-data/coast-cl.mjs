// Costa de cada región de Chile para los tramos de mar del paquete de pesca (etapa 3 de docs/investigaciones/chile-pesca.md).
// Se toma el contorno de la región (limites-CL.json, BCN) y se deja solo lo que está a menos de ~2 km de la línea de costa de
// OpenStreetMap (natural=coastline); se simplifica y se descartan los pedazos de menos de 3 km (islotes).
//
// Uso: osmium tags-filter chile-latest.osm.pbf w/natural=coastline -o w-coast.osm.pbf
//      osmium export -f geojsonseq w-coast.osm.pbf -o coast.geojsonseq
//      node tools/fishing-data/coast-cl.mjs ~/vikarg-fishing-work/osm-chile/coast.geojsonseq ~/vikarg-fishing-work/chile-pesca/costa-CL.json
// © colaboradores de OpenStreetMap (ODbL); límites: Biblioteca del Congreso Nacional de Chile.
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const [coastFile, outFile] = process.argv.slice(2);
const lim = JSON.parse(readFileSync(fileURLToPath(new URL('../../app/public/data/limites-CL.json', import.meta.url)), 'utf8'));
const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
const dist = (a, b) => rad(Math.hypot((a[0] - b[0]) * Math.cos(rad((a[1] + b[1]) / 2)), a[1] - b[1])) * R;

// Grilla de celdas de 0,02° con algún punto de costa (sin guardar los puntos: el archivo pesa cientos de MB).
const CELL = 0.02;
const cells = new Set();
const key = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
const rl = createInterface({ input: createReadStream(coastFile) });
for await (const line of rl) {
  const l = line.replace(/^\x1e/, '').trim();
  if (!l) continue;
  const g = JSON.parse(l).geometry;
  const cs = g.type === 'LineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates.flat() : [];
  for (const [x, y] of cs) cells.add(key(x, y));
}
const nearCoast = ([x, y]) => {
  const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (cells.has(`${cx + i},${cy + j}`)) return true;
  return false;
};

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const seg = (p, a, b) => {
    const k = Math.cos(rad(p[1]));
    const ax = (a[0] - p[0]) * k, ay = a[1] - p[1], bx = (b[0] - p[0]) * k, by = b[1] - p[1];
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    return rad(Math.hypot(ax + t * dx, ay + t * dy)) * R;
  };
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    let idx = -1, md = 0;
    for (let i = a + 1; i < b; i++) { const d = seg(pts[i], pts[a], pts[b]); if (d > md) (md = d), (idx = i); }
    if (md > tol) (keep[idx] = 1), st.push([a, idx], [idx, b]);
  }
  return pts.filter((_, i) => keep[i]);
}
const len = (l) => l.reduce((n, c, i) => (i ? n + dist(l[i - 1], c) : 0), 0);
const round = (c) => [Number(c[0].toFixed(4)), Number(c[1].toFixed(4))];

const out = {};
for (const reg of lim.regions) {
  const parts = [];
  for (const d of reg.depts)
    for (const flat of d.rings) {
      const ring = [];
      for (let i = 0; i < flat.length; i += 2) ring.push([flat[i], flat[i + 1]]);
      // Solo el continente y las islas cercanas: Rapa Nui, Juan Fernández, las Desventuradas y el Territorio Antártico quedan afuera.
      if (ring.some(([x, y]) => x < -76 || y < -57)) continue;
      let cur = [];
      for (const p of ring) {
        if (nearCoast(p)) cur.push(p);
        else if (cur.length) (parts.push(cur), (cur = []));
      }
      if (cur.length) parts.push(cur);
    }
  const lines = parts.map((l) => simplify(l, 800).map(round)).filter((l) => l.length > 1 && len(l) > 3000);
  if (lines.length) out[reg.name] = { type: 'MultiLineString', coordinates: lines };
  console.log(`${reg.name}: ${lines.length} pedazos, ${(lines.reduce((n, l) => n + len(l), 0) / 1000).toFixed(0)} km`);
}
writeFileSync(outFile, JSON.stringify(out));
