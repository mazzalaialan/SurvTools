// Constantes armónicas de mareas para las estaciones de Argentina, Brasil, Chile, Uruguay, Bolivia y Perú → app/public/data/tides.json.
// Fuente: @neaps/tide-database (MIT), que para estas estaciones trae las constantes TICON-4 (CC BY 4.0; uso comercial permitido).
// Uso: cd tools/tide-data && npm install --ignore-scripts && node build.mjs
// La app calcula las mareas sin conexión con @neaps/tide-predictor (MIT). Uruguay y Bolivia no tienen estaciones.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stations } from '@neaps/tide-database';

const COUNTRIES = new Set(['AR', 'BR', 'CL', 'UY', 'BO', 'PE']);
const round = (n, d) => Number(n.toFixed(d));

// Brasil: la base trae nombres en inglés, sin tildes o con el sufijo de la serie (USCGS, SSN, CG); se muestran como se los conoce.
const NAMES = {
  'Belem USCGS': 'Belém', Cananeia: 'Cananéia', 'Canavieiras USCGS': 'Canavieiras', 'Fer-de-Noronha': 'Fernando de Noronha',
  'Ilha Fiscal RJ': 'Rio de Janeiro (Ilha Fiscal)', Imbituba: 'Imbituba', 'Luis Correia': 'Luís Correia', Macae: 'Macaé',
  Madeira: 'São Luís (Porto da Madeira)', 'Peter and Paul Rocks': 'Arquipélago de São Pedro e São Paulo', 'Recife USCGS': 'Recife',
  Termisa: 'Areia Branca (Termisa)',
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
for (const s of out) if (s.country === 'BR') s.name = NAMES[s.name] ?? s.name;
out.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
if (out.length < 15) throw new Error(`muy pocas estaciones (${out.length}): ¿cambió el formato de la base?`);

const file = fileURLToPath(new URL('../../app/public/data/tides.json', import.meta.url));
writeFileSync(
  file,
  JSON.stringify({
    generatedAt: new Date().toISOString().slice(0, 10),
    source: 'Constantes armónicas TICON-4 (Hart-Davis, Dettmering y Seitz, 2025; SEANOE, doi 10.17882/109129; CC BY 4.0) a través de la base abierta Neaps (MIT). Se modificó el formato.',
    stations: out,
  }) + '\n',
);
console.log(`${out.length} estaciones → ${file}`);
