// Provincias o regiones de un país para tools/osm-index/streets.sh. De `osmium export -f geojsonseq --add-unique-id=type_id` de las
// relaciones admin_level=4 deja, en la carpeta indicada, un `region-<ISO3166-2>.geojson` con la frontera de cada una y `regions.json` ([{iso, name, rel}]).
// Hace falta osmium 1.18 o más nuevo (el 1.15 se caía con la frontera del Biobío, ver el Dockerfile). La relación de OSM pasada
// directo a `osmium extract -p` no sirve: en Chubut, Santa Cruz y la Ciudad de Buenos Aires la armaba mal y recortaba casi nada.
// Uso: node regions.mjs <carpeta> <prefijo ISO, p. ej. AR> < export.geojsonseq. © colaboradores de OpenStreetMap, ODbL.
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';

const [, , dir, cc] = process.argv;
const regions = [];
for await (const raw of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const line = raw.replace(/^\u001e/, '').trim();
  if (!line) continue;
  let f;
  try {
    f = JSON.parse(line);
  } catch {
    continue; // línea cortada
  }
  const p = f.properties ?? {};
  const iso = p['ISO3166-2'];
  // Solo las áreas que vienen de una relación (id impar = 2 × id + 1) y del país pedido.
  const id = Number(String(f.id).slice(1));
  if (!iso?.startsWith(`${cc}-`) || p.admin_level !== '4' || p.boundary !== 'administrative' || !(id % 2)) continue;
  if (regions.some((r) => r.iso === iso)) continue;
  writeFileSync(`${dir}/region-${iso}.geojson`, JSON.stringify({ type: 'Feature', properties: {}, geometry: f.geometry }));
  // Brasil con su nombre oficial en portugués («São Paulo», no «San Pablo»); los demás, en castellano. Sin «Departamento de» ni «Estado de»
  // (Paraguay y Paraná venían así) y Asunción con su nombre (en OSM es «Distrito Capital»).
  const raw = (cc === 'BR' ? p['name:pt'] || p.name : p['name:es'] || p.name) || iso;
  const name = iso === 'PY-ASU' ? 'Asunción' : raw.replace(/^(Departamento|Estado) d[eo] /, '');
  regions.push({ iso, name, rel: (id - 1) / 2 });
}
regions.sort((a, b) => a.iso.localeCompare(b.iso));
writeFileSync(`${dir}/regions.json`, JSON.stringify(regions));
console.error(`${cc}: ${regions.length} regiones (${regions.map((r) => r.iso).join(' ')})`);
