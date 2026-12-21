#!/usr/bin/env node
/**
 * Zonas para drones de países que no son la Argentina (pendiente 32, otros países): cada paquete `airspace-<PAÍS>.json` trae los
 * círculos ya calculados con la regla de su norma (`circles`), y la app solo los dibuja con el texto de ese país
 * (`restricted.foreign.<PAÍS>.<k>`). Investigación de las normas: ~/vikarg-airspace-work/drones-paises.md (2026-12-21).
 *
 * - BO: DGAC Bolivia, Boletín Reglamentario DGAC-0108/2026 (BR-0004/26), 100.040 a.11: prohibido a menos de 9 km del punto de
 *   referencia (ARP) de un aeródromo; entre 6 y 9 km, con autorización previa de la DGAC y hasta 61 m. Aeródromos de OSM (ODbL): el
 *   centro del predio hace de ARP. Las instalaciones (2 km) van en military-BO.json (military.mjs).
 * - CL: DGAC, DAN 151 Ed. 3 (DO 11-03-2025), limitaciones del piloto (g) 5: a menos de 2 km de la prolongación del eje de la pista,
 *   medidos desde el umbral, y a menos de 1 km paralelo al eje: un rectángulo por pista de OSM (`ring`), en rojo. Es la norma de las
 *   áreas pobladas (fuera de ellas rige la DAN 91, no leída). 151.105 a: sobrevuelo prohibido de instalaciones militares, cárceles e
 *   instalaciones estratégicas, sin distancia: military-CL.json (`military.mjs chile-latest.osm.pbf CL 0`).
 * - PE: MTC-DGAC, NTC 001-2015 (RD 501-2015-MTC/12), 8 e.19: a menos de 4 km de un aeródromo no se opera (no distingue controlados);
 *   el DS 012-2026-MTC todavía no rige para la categoría abierta (hasta que salga la NTC nueva). Aeródromos de OSM, como BO.
 * - PY: DINAC, Res. 1049/2026, SUP AIP A03/C03 2026: zonas prohibidas (rojo) y restringidas (amarillo, hasta 150 m) del suplemento
 *   (pySup.mjs), con su institución.
 *
 * - UY: DINACIA, Res. 291/2014: sin autorización, nada en las zonas prohibidas o restringidas ni en la «zona de tráfico» de los
 *   aeródromos (sin distancia). Zonas P de la AIP ENR 5.1 (uyEnr51.mjs), en rojo; en amarillo, como referencia, las 5 NM (9 km) que la
 *   ENR 5.5 (nota 4) fija para las actividades aerodeportivas alrededor de 11 aeropuertos (centro: el predio de OSM). Las unidades
 *   militares («SU P General», sobrevuelo prohibido, sin distancia) van en military-UY.json (`military.mjs uruguay-latest.osm.pbf UY 0`).
 * Después: `npm run data-sizes` en app/.
 * Uso: node tools/airspace-data/foreign.mjs BO bolivia-latest.osm.pbf | CL chile-latest.osm.pbf | PE peru-latest.osm.pbf | PY pysup.txt | UY enr5.txt uruguay-latest.osm.pbf
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parsePySup } from './pySup.mjs';
import { parseUyEnr51 } from './uyEnr51.mjs';
import { runwayBox } from './runway.mjs';

const [CC, input] = process.argv.slice(2);
const OUT = fileURLToPath(new URL(`../../app/public/data/airspace-${CC}.json`, import.meta.url));
const today = new Date().toISOString().slice(0, 10);
const r5 = (n) => Math.round(n * 1e5) / 1e5;
const osmSource = (pbf) => ({ name: '© colaboradores de OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', date: statSync(pbf).mtime.toISOString().slice(0, 10) });

/** Lo de OSM con `aeroway=<value>` (sin lo cerrado), como { g: geometría, t: etiquetas }. */
function osmAeroway(pbf, value) {
  const f = join(tmpdir(), `${value}-${CC}.osm.pbf`);
  const seq = join(tmpdir(), `${value}-${CC}.geojsonseq`);
  execFileSync('osmium', ['tags-filter', '-O', '-o', f, pbf, `nwr/aeroway=${value}`], { stdio: 'inherit' });
  execFileSync('osmium', ['export', '-O', '-f', 'geojsonseq', '-o', seq, f], { stdio: 'inherit' });
  const out = [];
  for (const line of readFileSync(seq, 'utf8').split('\n')) {
    const text = line.replace(/^\x1e/, '').trim();
    if (!text) continue;
    const { geometry: g, properties: t } = JSON.parse(text);
    // tags-filter también trae los nodos de los contornos (con etiquetas sueltas, como ref): solo los que son lo pedido.
    if (t.aeroway !== value || t.disused || t.abandoned || t['disused:aeroway']) continue;
    out.push({ g, t });
  }
  return out;
}
const points = (g) => (g.type === 'Point' ? [g.coordinates] : g.type === 'LineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates.flatMap((p) => p[0]) : []);

/** Aeródromos de OSM, con el centro del predio. */
function osmAerodromes(pbf) {
  return osmAeroway(pbf, 'aerodrome').flatMap(({ g, t }) => {
    if (!['Point', 'Polygon', 'MultiPolygon'].includes(g.type)) return [];
    const pts = points(g);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return [{ n: t.name ?? '', c: t.icao ?? t.iata ?? t['ref'] ?? undefined, lat: r5((Math.min(...ys) + Math.max(...ys)) / 2), lon: r5((Math.min(...xs) + Math.max(...xs)) / 2) }];
  });
}

let pack;
if (CC === 'BO') {
  const ads = osmAerodromes(input);
  if (ads.length < 30) throw new Error(`BO: muy pocos aeródromos (${ads.length})`);
  pack = {
    source: { name: 'DGAC Bolivia, Boletín Reglamentario DGAC-0108/2026 (BR-0004/26), 100.040', url: 'https://www.dgac.gob.bo/wp-content/uploads/2026/08/BR-108-2026_Uso-y-Operacion-de-Sistemas-de-Aeronaves-no-Tripuladas-UAS..._compressed.pdf', license: 'sin licencia declarada, con crédito', date: '2026-08-13' },
    osmSource: osmSource(input),
    circles: ads.flatMap((a) => [
      { k: 'adAuth', l: 'y', n: a.n, ...(a.c && { c: a.c }), lat: a.lat, lon: a.lon, r: 9000, r0: 6000 },
      { k: 'ad', l: 'r', n: a.n, ...(a.c && { c: a.c }), lat: a.lat, lon: a.lon, r: 6000 },
    ]),
  };
} else if (CC === 'CL') {
  const ads = osmAerodromes(input);
  const near = (p) => ads.reduce((best, a) => {
    const d = Math.hypot((a.lon - p[0]) * Math.cos((p[1] * Math.PI) / 180), a.lat - p[1]);
    return d < best.d ? { a, d } : best;
  }, { a: null, d: 0.05 }).a; // ~5 km: más lejos, la pista queda sin nombre
  const runways = osmAeroway(input, 'runway').filter(({ g }) => points(g).length >= 2);
  if (runways.length < 200) throw new Error(`CL: muy pocas pistas (${runways.length})`);
  pack = {
    source: { name: 'DGAC Chile, DAN 151 Ed. 3 (Res. 04/3/0089/1033, Diario Oficial del 11-03-2025)', url: 'https://www.diariooficial.interior.gob.cl/publicaciones/2025/03/11/44096/01/2618295.pdf', license: 'sin licencia declarada, con crédito', date: '2025-03-11' },
    osmSource: osmSource(input),
    circles: runways.map(({ g, t }) => {
      const ring = runwayBox(points(g), 2000, 1000);
      const a = near(ring[0]);
      return { k: 'rwy', l: 'r', n: a?.n ?? '', ...(a?.c && { c: a.c }), ...(t.ref && { i: `pista ${t.ref}` }), ring };
    }),
  };
} else if (CC === 'PE') {
  const ads = osmAerodromes(input);
  if (ads.length < 50) throw new Error(`PE: muy pocos aeródromos (${ads.length})`);
  pack = {
    source: { name: 'MTC Perú, DGAC, NTC 001-2015 (RD 501-2015-MTC/12), 8 e.19', url: 'https://cdn.www.gob.pe/uploads/document/file/390602/NTC__RPAS__texto_.pdf', license: 'sin licencia declarada, con crédito', date: '2015-12-28' },
    osmSource: osmSource(input),
    circles: ads.map((a) => ({ k: 'ad', l: 'r', n: a.n, ...(a.c && { c: a.c }), lat: a.lat, lon: a.lon, r: 4000 })),
  };
} else if (CC === 'UY') {
  // Nota 4 de la ENR 5.5 (actividades aerodeportivas, AIRAC AMDT 03): no es la norma de drones, se muestra como referencia.
  const AD55 = ['SUMU', 'SUAA', 'SULS', 'SUCA', 'SUPU', 'SUSO', 'SUAG', 'SUTB', 'SUMO', 'SUDU', 'SURV'];
  const pbf = process.argv[4];
  const ads = osmAerodromes(pbf).filter((a) => AD55.includes(a.c));
  const missing = AD55.filter((c) => !ads.some((a) => a.c === c));
  if (missing.length) throw new Error(`UY: faltan en OSM ${missing}`);
  const zones = parseUyEnr51(readFileSync(input, 'utf8'));
  if (zones.length < 30) throw new Error(`UY: muy pocas zonas P (${zones.length})`);
  // Dos nombres vienen en inglés en la AIP.
  const es = { 'Coronilla Island': 'Isla de la Coronilla', 'Refinery and Alcohol': 'Refinería y alcoholes (ANCAP)' };
  pack = {
    source: { name: 'DINACIA Uruguay, Res. 291/2014 y AIP Uruguay, ENR 5.1 y 5.5 (AIRAC AIP AMDT 03)', url: 'https://dinacia.gub.uy/sites/default/files/aip/2026-08/Enr5%20eng.pdf', license: 'sin licencia declarada, con crédito', date: '2026-08-06' },
    osmSource: osmSource(pbf),
    circles: [
      ...ads.map((a) => ({ k: 'ad', l: 'y', n: a.n, c: a.c, lat: a.lat, lon: a.lon, r: 9000 })),
      ...zones.map((z) => ({ k: 'P', l: 'r', n: es[z.n] ?? z.n, c: z.id, i: z.res, h: z.h, lat: z.lat, lon: z.lon, r: z.r })),
    ],
  };
} else if (CC === 'PY') {
  const zones = parsePySup(readFileSync(input, 'utf8'));
  if (zones.length < 250) throw new Error(`PY: muy pocas zonas (${zones.length})`);
  pack = {
    source: { name: 'DINAC Paraguay, Res. 1049/2026, Suplemento AIP A03/C03 2026', url: 'https://www.dinac.gov.py/v3/index.php/dinac/direcciones/direccion-de-aeronautica/item/download/3688_1b1e6743374cb4d24dcb972843484237', license: 'sin licencia declarada, con crédito', date: '2026-07-22' },
    circles: zones.map((z) => ({ k: z.t, l: z.t === 'P' ? 'r' : 'y', n: z.n, c: `SG${z.t}-RPA/S ${z.id}`, i: z.inst, h: z.h, lat: z.lat, lon: z.lon, r: z.r })),
  };
} else throw new Error(`país sin regla: ${CC}`);

writeFileSync(OUT, JSON.stringify({ country: CC, generatedAt: today, ...pack, aerodromes: [] }) + '\n');
console.log(`airspace-${CC}.json: ${pack.circles.length} círculos`);
