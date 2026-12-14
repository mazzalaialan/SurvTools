// Contorno de una zona de rutas en auto (etapa 1 del punto 24) para `osmium extract -p`. Lee de la entrada el
// `osmium export -f geojsonseq --add-unique-id=type_id` de los límites administrativos (niveles 4 y 5) y escribe en la salida un
// Feature MultiPolygon con las partes de la zona pedida. Las partes vecinas comparten borde: osmium cuenta los cruces de todos los anillos
// juntos, así que un punto adentro de una sola parte queda adentro (no hace falta unirlas).
// Uso: node zone.mjs AMBA < adm.geojsonseq > zona.geojson. © colaboradores de OpenStreetMap, ODbL.
import { createInterface } from 'node:readline';

// AMBA = Ciudad de Buenos Aires y los 24 partidos del conurbano según el INDEC («Partido de X» en OSM, nivel 5).
const ZONES = {
  AMBA: {
    name: 'Ciudad de Buenos Aires y conurbano',
    iso: ['AR-C'],
    partidos: ['Almirante Brown', 'Avellaneda', 'Berazategui', 'Esteban Echeverría', 'Ezeiza', 'Florencio Varela', 'General San Martín',
      'Hurlingham', 'Ituzaingó', 'José C. Paz', 'La Matanza', 'Lanús', 'Lomas de Zamora', 'Malvinas Argentinas', 'Merlo', 'Moreno',
      'Morón', 'Quilmes', 'San Fernando', 'San Isidro', 'San Miguel', 'Tigre', 'Tres de Febrero', 'Vicente López'],
  },
};
// El resto del país, por provincia (código ISO 3166-2 sin «AR-»). Buenos Aires lleva la Ciudad adentro: queda en el medio de la provincia y
// la ruta tiene que poder entrar y salir.
const PROVINCES = {
  B: 'Provincia de Buenos Aires y la Ciudad', K: 'Catamarca', H: 'Chaco', U: 'Chubut', X: 'Córdoba', W: 'Corrientes', E: 'Entre Ríos',
  P: 'Formosa', Y: 'Jujuy', L: 'La Pampa', F: 'La Rioja', M: 'Mendoza', N: 'Misiones', Q: 'Neuquén', R: 'Río Negro', A: 'Salta',
  J: 'San Juan', D: 'San Luis', Z: 'Santa Cruz', S: 'Santa Fe', G: 'Santiago del Estero', V: 'Tierra del Fuego', T: 'Tucumán',
};
// La red vial del país (routes.sh deja solo las calles principales): todas las provincias y la Ciudad.
ZONES.RED = { name: 'Red vial del país (rutas y avenidas principales)', iso: ['AR-C', ...Object.keys(PROVINCES).map((k) => `AR-${k}`)], partidos: [] };
for (const [k, name] of Object.entries(PROVINCES)) ZONES[k] = { name, iso: k === 'B' ? ['AR-B', 'AR-C'] : [`AR-${k}`], partidos: [] };

// `node zone.mjs --name ZONA`: el nombre para la lista de la app (lo usa routes.sh).
if (process.argv[2] === '--name') {
  const z = ZONES[process.argv[3]];
  if (!z) throw new Error(`zona desconocida: ${process.argv[3]}`);
  process.stdout.write(z.name);
  process.exit(0);
}

const zone = ZONES[process.argv[2]];
if (!zone) throw new Error(`zona desconocida: ${process.argv[2]} (hay ${Object.keys(ZONES).join(', ')})`);
const want = new Set([...zone.iso, ...zone.partidos.map((p) => `Partido de ${p}`)]);
const polys = [];
const found = new Set();
for await (const raw of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const line = raw.replace(/^\u001e/, '').trim();
  if (!line) continue;
  const f = JSON.parse(line);
  const p = f.properties ?? {};
  // Solo de relaciones (id impar en type_id) y de la provincia de Buenos Aires: hay departamentos con el mismo nombre en otras provincias.
  if (p.boundary !== 'administrative' || !(Number(String(f.id).slice(1)) % 2)) continue;
  const key = p.admin_level === '4' && zone.iso.includes(p['ISO3166-2']) ? p['ISO3166-2'] : p.admin_level === '5' ? p.name : null;
  if (!key || !want.has(key) || found.has(key)) continue;
  const g = f.geometry;
  const parts = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  if (p.admin_level === '5' && !parts.flat(2).every(([x, y]) => x > -60 && x < -57.5 && y > -35.5 && y < -33.5)) continue;
  found.add(key);
  polys.push(...parts);
}
const missing = [...want].filter((k) => !found.has(k));
if (missing.length) throw new Error(`faltan en el extracto: ${missing.join(', ')}`);
process.stdout.write(JSON.stringify({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: polys } }));
console.error(`${process.argv[2]}: ${found.size} partes, ${polys.length} polígonos`);
