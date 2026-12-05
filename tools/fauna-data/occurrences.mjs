/**
 * Dónde se encuentra cada especie de Fauna: registros de GBIF (gbif.org) por departamento de Argentina.
 *
 * Uso: `node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/fauna`
 * Plantas (mismo cálculo, otro reino y otros archivos): `node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/plantas Plantae`
 * Otro país: `COUNTRY=CL node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/fauna/chile`. Las especies salen de
 * `especies.json` (compartidas y nuevas) y las zonas, de `app/public/data/limites-<país>.json`; ver `COUNTRIES` más abajo.
 *
 * Para cada ficha (por su nombre científico) busca la especie en GBIF y cuenta los registros con coordenadas válidas en Argentina
 * desde 1990, agrupados por departamento (GADM nivel 2, que GBIF asigna a cada registro). Los nombres GADM se traducen a los del
 * IGN (los del mapa de la app) por provincia y nombre normalizado. Escribe `gbif/presencia.json` en la carpeta de trabajo; los
 * nombres de GADM quedan en caché en `gbif/gadm.json` para no volver a pedirlos.
 *
 * Licencia: cada registro de GBIF trae la licencia de su conjunto (CC0, CC BY o CC BY-NC); acá solo se usan cantidades por zona,
 * con crédito a GBIF.org y la fecha de la consulta. Es un mapa de registros (dónde alguien lo vio y lo cargó), no de distribución
 * exacta: donde no hay registros puede igual haber.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const work = process.argv[2];
if (!work) {
  console.error('Uso: node tools/fauna-data/occurrences.mjs <carpeta de trabajo de fauna>');
  process.exit(1);
}
const UA = { 'User-Agent': 'VikArgDataTool/1.0' };
const API = 'https://api.gbif.org/v1';
const SINCE = 1990;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));

async function get(url) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: UA });
    if (r.status === 429) {
      // Límite de uso de GBIF: se espera, no se insiste.
      await sleep(5000 * (i + 1));
      continue;
    }
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.json();
  }
  throw new Error(`demasiados reintentos: ${url}`);
}

/**
 * Países fuera de Argentina: código GADM, nombres de zonas tomados de los límites de la app y zonas de GADM que la fuente oficial
 * divide (los registros se cuentan en cada una). Argentina sigue con sus tablas propias (más abajo).
 */
const COUNTRIES = {
  CL: {
    gadm: 'CHL',
    // GADM 4.1 tiene a Tarapacá como una sola provincia; la BCN la divide en Iquique y Tamarugal (2007).
    splits: { 'Tarapacá|Tarapacá': ['Iquique', 'Tamarugal'] },
    // Nombres de GADM truncados o escritos distinto de la BCN.
    names: { 'Antártica': 'Antártica Chilena', 'Bíobío': 'Bío-Bío', 'Biobío': 'Bío-Bío', 'Diguillin': 'Diguillín' },
  },
};
const CODE = process.env.COUNTRY ?? 'AR';
const CFG = CODE === 'AR' ? { gadm: 'ARG' } : COUNTRIES[CODE];
if (!CFG) throw new Error(`País sin configurar: ${CODE}`);
const dir = join(work, 'gbif');
mkdirSync(dir, { recursive: true });
const gadmFile = join(dir, 'gadm.json');
const gadm = existsSync(gadmFile) ? read(gadmFile) : {};
async function gadmName(gid) {
  if (!gadm[gid]) {
    const g = await get(`${API}/geocode/gadm/${gid}`);
    gadm[gid] = { name: g.name, parent: g.higherRegions?.find((h) => new RegExp(`^${CFG.gadm}\\.\\d+_1$`).test(h.id))?.name };
    await sleep(150);
  }
  return gadm[gid];
}

// Nombres del IGN por provincia, para traducir los de GADM.
// Nombres de departamentos del IGN: los de la carpeta de fauna (las plantas usan los mismos).
const ign =
  CODE === 'AR'
    ? read(existsSync(join(work, 'ign', 'nombres.json')) ? join(work, 'ign', 'nombres.json') : join(work, '..', 'fauna', 'ign', 'nombres.json'))
    : Object.fromEntries(read(new URL(`../../app/public/data/limites-${CODE}.json`, import.meta.url)).regions.map((r) => [r.name, r.depts.map((d) => d.name)]));
const norm = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(departamento|partido|de|del|la|las|los|el)\b/g, ' ')
    .replace(/\bgral\b\.?/g, 'general')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** GADM y el IGN escriben algunas provincias distinto. */
const PROV = { 'Ciudad de Buenos Aires': 'Ciudad de Buenos Aires', 'Distrito Federal': 'Ciudad de Buenos Aires', 'Tierra del Fuego': 'Tierra del Fuego' };
/** Nombres que GADM escribe distinto del IGN (con letras en vez de números, abreviados o viejos). Sin equivalente: Distrito Federal
 * (CABA entera) y General Sarmiento (partido disuelto en 1994). */
const DEPT = {
  'Nueve de Julio': '9 de Julio', 'Veinticinco de Mayo': '25 de Mayo', 'Primero de Mayo': '1° de Mayo', 'Doce de Octubre': '12 de Octubre',
  'Coronel de Marina Leonardo Rosal': 'Coronel de Marina Leonardo Rosales', 'San Fernando (1)': 'San Fernando', 'San Fernando (2)': 'San Fernando',
  Ameghino: 'Florentino Ameghino', 'Juan B. Alberdi': 'Juan Bautista Alberdi', 'General Angel Vicente Peñaloza': 'Ángel Vicente Peñaloza',
  'General Ocampo': 'General Ortiz de Ocampo', 'Coronel Felipe Varela': 'General Felipe Varela',
};
/**
 * Partidos y departamentos que se dividieron después del mapa que usa GBIF (GADM): los registros del viejo se cuentan también en cada
 * uno de los que salieron de él (es aproximado: el registro estaba en alguna parte del territorio viejo).
 */
const SPLITS = {
  'Buenos Aires|Morón': ['Morón', 'Hurlingham', 'Ituzaingó'],
  'Buenos Aires|General Sarmiento': ['San Miguel', 'José C. Paz', 'Malvinas Argentinas'],
  'Buenos Aires|Esteban Echeverría': ['Esteban Echeverría', 'Ezeiza', 'Presidente Perón'],
  'Buenos Aires|San Vicente': ['San Vicente', 'Presidente Perón'],
  'Buenos Aires|Florencio Varela': ['Florencio Varela', 'Presidente Perón'],
  'Buenos Aires|Magdalena': ['Magdalena', 'Punta Indio'],
  'Buenos Aires|Chascomús': ['Chascomús', 'Lezama'],
  'Tierra del Fuego|Río Grande': ['Río Grande', 'Tolhuin'],
  'Entre Ríos|Villaguay': ['Villaguay', 'San Salvador'],
  'Entre Ríos|Colón': ['Colón', 'San Salvador'],
};
const DEPT_BY_PROV = { 'Jujuy|Capital': 'Dr. Manuel Belgrano', 'San Luis|La Capital': 'Juan Martín de Pueyrredón' };
function toIgn(prov, dept) {
  if (CODE !== 'AR') {
    const n = norm(CFG.names[dept] ?? dept).replace(/ /g, '');
    for (const [region, list] of Object.entries(ign)) {
      const hit = list.find((d) => norm(d).replace(/ /g, '') === n);
      if (hit) return [region, hit];
    }
    return null;
  }
  dept = DEPT_BY_PROV[`${prov}|${dept}`] ?? DEPT[dept] ?? dept;
  const p = PROV[prov] ?? prov;
  const list = ign[p] ?? ign[Object.keys(ign).find((k) => norm(k) === norm(p)) ?? ''];
  if (!list) return null;
  const n = norm(dept);
  const hit = list.find((d) => norm(d) === n) ?? list.find((d) => norm(d).replace(/ /g, '') === n.replace(/ /g, ''));
  return hit ? [Object.keys(ign).find((k) => ign[k] === list), hit] : null;
}

// Plantas: `Plantae` como segundo argumento; se leen todos los especies-*.json de la carpeta.
const KINGDOM = process.argv[3] ?? 'Animalia';
// Otro país: las fichas argentinas (de donde salen los `nombre_gbif`) están en la carpeta de arriba.
const files = KINGDOM !== 'Animalia' ? readdirSync(CODE === 'AR' ? work : join(work, '..')).filter((f) => /^especies-.*\.json$/.test(f)) : ['especies-mamiferos.json', 'especies-aves.json', 'especies-protegidas.json', 'especies-reptiles.json', 'especies-artropodos.json', 'especies-artropodos-nuevos.json', 'especies-comunes.json', 'especies-marinas.json'];
const alias = existsSync(join(work, 'alias.json')) ? read(join(work, 'alias.json')) : {};
// Las fichas vienen como lista (`especies`) o como objeto por id (las aves).
const listOf = (d) => (Array.isArray(d.especies) ? d.especies : Object.values(d).filter((x) => x && typeof x === 'object' && x.id));
// Otro país: las compartidas se buscan como en Argentina (con `nombre_gbif` de la ficha argentina, si lo tiene, salvo que la lista del
// país traiga el suyo: el escorpión de Chile se busca por la familia, Bothriuridae) y las nuevas por su
// nombre, o por su `nombre_gbif` cuando el de la norma es viejo (GBIF cuenta aparte los registros cargados con un sinónimo).
const arFichas = () => {
  const ar = join(work, '..');
  const list = files.flatMap((f) => (existsSync(join(ar, f)) ? listOf(read(join(ar, f))) : []));
  if (existsSync(join(ar, '..', 'invertebrados', 'especies.json'))) list.push(...read(join(ar, '..', 'invertebrados', 'especies.json')).especies);
  return new Map(list.map((s) => [s.id, s]));
};
const species = CODE !== 'AR' ? (() => { const d = read(join(work, 'especies.json')); const ar = arFichas(); return [...d.compartidas.map((x) => ({ id: x.id, cientifico: x.cientifico_catalogo, nombre_gbif: x.nombre_gbif ?? ar.get(x.id)?.nombre_gbif })), ...d.nuevas.map((x) => ({ id: x.id_propuesto, cientifico: x.cientifico, nombre_gbif: x.nombre_gbif }))]; })() : files.flatMap((f) => (existsSync(join(work, f)) ? listOf(read(join(work, f))) : [])).filter((s) => !alias[s.id]);
// Crustáceos y moluscos (carpeta hermana de la de fauna).
if (CODE === 'AR' && KINGDOM === 'Animalia' && existsSync(join(work, '..', 'invertebrados', 'especies.json'))) species.push(...read(join(work, '..', 'invertebrados', 'especies.json')).especies);
// «ONLY=id1,id2»: recalcula solo esas fichas y las suma a la presencia.json que ya hay (las demás quedan como estaban; cada una
// recalculada lleva su propia fecha de consulta).
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',').map((x) => x.trim()).filter(Boolean)) : null;
if (only) species.splice(0, species.length, ...species.filter((s) => only.has(s.id)));
const prev = only && existsSync(join(dir, 'presencia.json')) ? read(join(dir, 'presencia.json')) : null;
const out = prev ?? { source: `GBIF.org, registros con coordenadas en ${CODE === 'AR' ? 'Argentina' : CODE} desde 1990, por ${CODE === 'AR' ? 'departamento' : 'provincia'} (GADM nivel 2)`, date: new Date().toISOString().slice(0, 10), species: {} };
const unmatched = new Set();
for (const sp of species) {
  // El nombre científico puede traer aclaraciones («Pecari tajacu (sinónimos: …)»): se usan las dos primeras palabras.
  // Una ficha de género («Morchella spp.», las morillas) se busca por el género y acepta esa coincidencia; en las demás, una
  // coincidencia de rango superior se descarta (sumaría los registros de todo el género).
  const raw = String(sp.nombre_gbif ?? sp.cientifico ?? '').replace(/[()]/g, ' ').trim();
  const genusOnly = /^\S+\s+spp?\.?(\s|$)/i.test(raw);
  const name = genusOnly ? raw.split(/\s+/)[0] : raw.split(/\s+/).slice(0, 2).join(' ');
  if (!name) continue;
  const m = await get(`${API}/species/match?${new URLSearchParams({ name, kingdom: KINGDOM, ...(genusOnly ? { rank: 'GENUS' } : {}) })}`);
  await sleep(150);
  if (!m.usageKey || m.matchType === 'NONE' || (m.matchType === 'HIGHERRANK' && !(genusOnly && m.rank === 'GENUS'))) {
    console.warn(`${sp.id}: sin coincidencia en GBIF para «${name}»`);
    continue;
  }
  const q = new URLSearchParams({ taxonKey: m.usageKey, country: CODE, limit: '0', facet: 'gadmLevel2Gid', facetLimit: '700', hasGeospatialIssue: 'false', occurrenceStatus: 'PRESENT', year: `${SINCE},${new Date().getFullYear()}` });
  const d = await get(`${API}/occurrence/search?${q}`);
  await sleep(250);
  const depts = {};
  for (const c of d.facets?.[0]?.counts ?? []) {
    if (!c.name.startsWith(`${CFG.gadm}.`)) continue;
    const g = await gadmName(c.name);
    const hit = g.parent ? toIgn(g.parent, g.name) : null;
    const split = g.parent ? (CODE === 'AR' ? SPLITS[`${PROV[g.parent] ?? g.parent}|${g.name}`] : CFG.splits[`${g.parent}|${g.name}`]) : undefined;
    if (split) {
      const prov = CODE === 'AR' ? PROV[g.parent] ?? g.parent : toIgn(g.parent, split[0])?.[0];
      for (const dn of split) (depts[prov] ??= {})[dn] = (depts[prov][dn] ?? 0) + c.count;
      continue;
    }
    if (!hit && /buenos aires/i.test(g.parent ?? '') && g.name === 'Distrito Federal') {
      // GADM tiene a la Ciudad de Buenos Aires como un solo bloque: se pinta en todas sus comunas.
      for (const com of ign['Ciudad de Buenos Aires'] ?? []) (depts['Ciudad de Buenos Aires'] ??= {})[com] = (depts['Ciudad de Buenos Aires'][com] ?? 0) + c.count;
      continue;
    }
    if (!hit) {
      unmatched.add(`${g.parent} / ${g.name}`);
      continue;
    }
    const [p, dn] = hit;
    (depts[p] ??= {})[dn] = (depts[p][dn] ?? 0) + c.count;
  }
  out.species[sp.id] = { taxonKey: m.usageKey, name: m.scientificName, total: d.count, depts, ...(only && { date: new Date().toISOString().slice(0, 10) }) };
  console.log(`${sp.id}: ${d.count} registros, ${Object.values(depts).reduce((n, x) => n + Object.keys(x).length, 0)} departamentos`);
  writeFileSync(gadmFile, JSON.stringify(gadm));
}
writeFileSync(join(dir, 'presencia.json'), JSON.stringify(out));
if (unmatched.size) console.warn(`Departamentos GADM sin equivalente en el IGN (${unmatched.size}): ${[...unmatched].slice(0, 40).join('; ')}`);
