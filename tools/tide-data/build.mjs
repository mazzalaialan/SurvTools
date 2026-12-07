// Constantes armónicas de mareas para las estaciones de Argentina, Brasil, Chile, Uruguay, Bolivia y Perú → app/public/data/tides.json.
// Fuente: @neaps/tide-database (MIT), que para estas estaciones trae las constantes TICON-4 (CC BY 4.0; uso comercial permitido).
// Uso: cd tools/tide-data && npm install --ignore-scripts && node build.mjs
// La app calcula las mareas sin conexión con @neaps/tide-predictor (MIT). Uruguay y Bolivia no tienen estaciones.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stations } from '@neaps/tide-database';

const COUNTRIES = new Set(['AR', 'BR', 'CL', 'UY', 'BO', 'PE']);
const round = (n, d) => Number(n.toFixed(d));

// Nombres: la base los trae en inglés, sin tildes o con el sufijo de la serie (USCGS, SSN, CG). `name` es el del idioma del lugar (el que
// se muestra si falta el del idioma de la app); `es`, `en` y `pt`, solo donde cambian (van a `names` en el archivo).
const NAMES = {
  // Argentina
  Dallmann: { name: 'Base Carlini (Laboratorio Dallmann)', en: 'Carlini Base (Dallmann Laboratory)' },
  Esperanza: { name: 'Base Esperanza', en: 'Esperanza Base' },
  'Mar Del Plata': { name: 'Mar del Plata' },
  'San Martin': { name: 'Base San Martín', en: 'San Martín Base' },
  // Chile
  'Base Prat': { name: 'Base Prat', en: 'Prat Base' },
  'Diego Ramirez': { name: 'Islas Diego Ramírez', en: 'Diego Ramírez Islands', pt: 'Ilhas Diego Ramírez' },
  Easter: { name: 'Isla de Pascua', en: 'Easter Island', pt: 'Ilha de Páscoa' },
  'Juan Fernandez': { name: 'Juan Fernández' },
  'San Felix': { name: 'Isla San Félix', en: 'San Félix Island', pt: 'Ilha San Félix' },
  Valparaiso: { name: 'Valparaíso' },
  // Perú
  'Lobos-de-Afuera': { name: 'Islas Lobos de Afuera', en: 'Lobos de Afuera Islands', pt: 'Ilhas Lobos de Afuera' },
  'San Juan': { name: 'San Juan de Marcona' },
  // Brasil
  'Belem USCGS': { name: 'Belém' },
  Cananeia: { name: 'Cananéia' },
  'Canavieiras USCGS': { name: 'Canavieiras' },
  'Fer-de-Noronha': { name: 'Fernando de Noronha' },
  'Ilha Fiscal RJ': { name: 'Rio de Janeiro (Ilha Fiscal)', es: 'Río de Janeiro (Isla Fiscal)' },
  'Luis Correia': { name: 'Luís Correia' },
  Macae: { name: 'Macaé' },
  Madeira: { name: 'São Luís (Porto da Madeira)' },
  'Peter and Paul Rocks': { name: 'Arquipélago de São Pedro e São Paulo', es: 'Archipiélago de San Pedro y San Pablo', en: 'Saint Peter and Saint Paul Archipelago' },
  'Recife USCGS': { name: 'Recife' },
  Termisa: { name: 'Areia Branca (Termisa)' },
};
// Series repetidas del mismo puerto (a menos de 6 km): queda la de nombre sin sufijo de serie (la vigente de la UHSLC).
const SUFFIX = / (USCGS|SSN|CG)$/;
const km = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

const out = [];
for (const s of stations) {
  if (!COUNTRIES.has(s.country_code) || s.kind !== 'tide') continue;
  const constituents = s.harmonic_constituents ?? [];
  // Las «subordinadas» no traen constantes propias (solo diferencias con otra estación): no se usan.
  if (s.type !== 'reference' || constituents.length < 8) continue;
  const datums = s.datums ?? {};
  out.push({
    id: s.id,
    name: s.name,
    country: s.country_code,
    lat: round(s.latitude, 4),
    lon: round(s.longitude, 4),
    timezone: s.timezone,
    source: s.source?.name ?? '',
    license: s.license?.type ?? '',
    // Avisos de calidad de la base (por ejemplo, datos viejos o pocos años de medición).
    issues: s.quality?.issues ?? [],
    // Niveles de referencia (m, sobre el cero del mareógrafo): nivel medio y los extremos astronómicos.
    datums: Object.fromEntries(['MSL', 'LAT', 'HAT'].filter((k) => typeof datums[k] === 'number').map((k) => [k, round(datums[k], 3)])),
    // [nombre, amplitud (m), fase (° UTC)]
    constituents: constituents.map((c) => [c.name, round(c.amplitude, 4), round(c.phase, 2)]),
  });
}
for (let i = out.length - 1; i >= 0; i--) {
  const twin = out.find((o, j) => j !== i && o.country === out[i].country && km(o, out[i]) < 6);
  if (twin && (SUFFIX.test(out[i].name) || (!SUFFIX.test(twin.name) && out.indexOf(twin) < i))) out.splice(i, 1);
}
for (const s of out) {
  const n = NAMES[s.name];
  if (!n) continue;
  s.name = n.name;
  const names = Object.fromEntries(['es', 'en', 'pt'].filter((l) => n[l]).map((l) => [l, n[l]]));
  if (Object.keys(names).length) s.names = names;
}
out.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
if (out.length < 15) throw new Error(`muy pocas estaciones (${out.length}): ¿cambió el formato de la base?`);

const file = fileURLToPath(new URL('../../app/public/data/tides.json', import.meta.url));
writeFileSync(
  file,
  JSON.stringify({
    // Fecha y hora: con solo el día, dos versiones del mismo día no se distinguen y la app no baja la segunda.
    generatedAt: new Date().toISOString().slice(0, 19) + 'Z',
    source: 'Constantes armónicas TICON-4 (Hart-Davis, Dettmering y Seitz, 2025; SEANOE, doi 10.17882/109129; CC BY 4.0) a través de la base abierta Neaps (MIT). Se modificó el formato.',
    stations: out,
  }) + '\n',
);
console.log(`${out.length} estaciones → ${file}`);
