// Paquete de pesca de Chile (`app/public/data/fish-CL.json`), etapa 2 de docs/investigaciones/chile-pesca.md: normas continentales.
//
// La transcripción está en chile/continental.json (aguas por región y zonas especiales, con su norma); las reglas de cada norma, acá
// abajo (RULES), con la fuente de cada una. Qué peces van en cada región: los que tienen registros en GBIF (chile/presencia-gbif.json) o
// los que nombra la norma o la lista de zonas de Sernapesca.
//
// Pasos (carpeta de trabajo ~/vikarg-fishing-work):
//   1. sh tools/fishing-data/prepare.sh chile-latest.osm.pbf ~/vikarg-fishing-work/osm-chile -76.0,-56.2,-66.0,-17.4
//   2. node tools/fishing-data/build-cl.mjs ambientes          → ~/vikarg-fishing-work/chile-pesca/ambientes-CL.json
//   3. node tools/fishing-data/build-cl.mjs locate             → corre locate.mjs por región (geo-CL-<región>.json)
//   4. node tools/fishing-data/build-cl.mjs build              → app/public/data/fish-CL.json; después `npm run data-sizes` en app/
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const WORK = process.env.FISH_WORK ?? `${process.env.HOME}/vikarg-fishing-work`;
const OSM = `${WORK}/osm-chile`;
const AMB = `${WORK}/chile-pesca/ambientes-CL.json`;
const geoFile = (rid) => `${WORK}/chile-pesca/geo-CL-${rid}.json`;
const OUT = here('../../app/public/data/fish-CL.json');

const cont = read(here('./chile/continental.json'));
const presence = read(here('./chile/presencia-gbif.json')).species;
const fichas = read(here('./fichas-cl.json')).species;
const cruce = existsSync(`${WORK}/chile-pesca/especies-cruce.json`) ? read(`${WORK}/chile-pesca/especies-cruce.json`).especies : [];

const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const tipoOf = (water) => {
  const w = water.split(' ')[0];
  if (/^(Lago|Laguna|Embalse|Tranque)$/.test(w)) return w === 'Tranque' ? 'Embalse' : w;
  return /^Estero$/.test(w) ? 'Arroyo' : 'Río';
};
const isLake = (water) => tipoOf(water) !== 'Río' && tipoOf(water) !== 'Arroyo';

/** Todas las entradas a ubicar: las aguas con la regla de la región y las especiales. */
function entries() {
  const out = [];
  const specialWater = new Set(cont.special.filter((s) => !s.cut || s.cut.clip).map((s) => `${s.region}|${s.water}`));
  for (const [rid, r] of Object.entries(cont.regions))
    for (const water of r.waters) {
      // Dentro de una zona especial «con sus afluentes» (Pellaifa y Llancahue en la de Coñaripe): rige esa, no la general.
      if (specialWater.has(`${rid}|${water}`) || r.coveredBy?.[water]) continue;
      out.push({ id: `cl-${rid}-${slug(water)}`, region: rid, water, rule: 'default', source: null, ...(r.cuts?.[water] && { cut: r.cuts[water] }), ...(r.approx?.[water] && { approx: r.approx[water] }) });
    }
  for (const s of cont.special) out.push({ ...s, id: `cl-${s.region}-${s.key}` });
  return out;
}

const cmd = process.argv[2];
if (cmd === 'ambientes') {
  const amb = entries().map((e) => {
    const osmName = cont.regions[e.region].osm?.[e.water];
    const cut = e.cut || osmName ? { ...(osmName && { name: osmName }), ...e.cut } : null;
    return { id: e.id, jurisdiccion: `CL:${cont.regions[e.region].limites}`, agua: e.water, tipo_agua: e.tipo ?? tipoOf(e.water), ...(cut && { cut }) };
  });
  writeFileSync(AMB, JSON.stringify(amb, null, 1));
  console.log(`${AMB}: ${amb.length} ambientes`);
  process.exit(0);
}
if (cmd === 'locate') {
  for (const [rid, r] of Object.entries(cont.regions)) {
    if (!entries().some((e) => e.region === rid)) continue;
    const out = execFileSync('node', [here('./locate.mjs'), OSM, AMB, `CL:${r.limites}`, geoFile(rid)], { encoding: 'utf8', maxBuffer: 1 << 26 });
    process.stdout.write(out);
  }
  process.exit(0);
}
if (cmd !== 'build') {
  console.error('Uso: node build-cl.mjs ambientes | locate | build');
  process.exit(1);
}

// --- Fuentes ---------------------------------------------------------------------------------------------------------------------
const LIC = 'Norma oficial sin licencia declarada: se usa con atribución';
const SP = (n) => `https://www.subpesca.cl/portal/615/articles-${n}_documento.pdf`;
const SOURCES = [
  { id: 'ley-20256', name: 'Ley 20.256 de Pesca Recreativa (texto consolidado de la Biblioteca del Congreso Nacional)', url: 'https://www.bcn.cl/leychile/navegar?idNorma=270429', license: LIC, date: '2023-09-06' },
  { id: 'ds-103', name: 'Decreto Supremo 103/2012 (aparejos de uso personal y modalidades de pesca recreativa)', url: 'https://www.sernapesca.cl/app/uploads/2023/11/decreto-103_11-dic-2012.pdf', license: LIC, date: '2012-12-11' },
  { id: 'ds-320', name: 'Decreto Supremo 320/1981 (pesca deportiva de salmonídeos y percatrucha), texto consolidado con el DS 425/1985', url: 'https://www.bcn.cl/leychile/navegar?idNorma=12312', license: LIC, date: '1986-07-17' },
  { id: 'ds-211', name: 'Decreto Supremo 211/1984 (pejerreyes de aguas continentales)', url: 'https://www.bcn.cl/leychile/navegar?idNorma=257570', license: LIC, date: '1984-10-22' },
  { id: 'ds-390', name: 'Decreto 390/1981 (veda de puyes, Galaxias y Brachygalaxias), citado por el informe técnico RPESQ 48/2011 de Subpesca', url: 'https://www.subpesca.cl/transparencia/documentos/RPESQ_048-2011_VedaFaunaNativaAguasContinentales.pdf', license: LIC, date: '2011' },
  { id: 'dexe-2026-181', name: 'Decreto Exento DEXE202600181 (veda extractiva de 30 especies nativas de aguas terrestres, 6-10-2026 al 5-10-2046)', url: SP(131199), license: LIC, date: '2026-10-15' },
  { id: 'ds-421', name: 'Decreto 421/1977 (estero Ojos de Agua), según la planilla «Medidas de administración de pesca recreativa en Chile 2026-2027» de Sernapesca', url: 'https://www.sernapesca.cl/manuales_y_publicaciones/temporadas-de-pesca-recreativa-en-chile/', license: LIC, date: '2026-10-30' },
  { id: 'ds-224', name: 'Decreto 224/1985 (ríos Pescado y Sur), según la planilla de Sernapesca 2026-2027 y la Res. Ex. 2075/2025', url: 'https://www.sernapesca.cl/manuales_y_publicaciones/temporadas-de-pesca-recreativa-en-chile/', license: LIC, date: '2026-10-30' },
  { id: 're-2347-2025', name: 'Res. Ex. 02347/2025, Dirección Zonal de Pesca de Ñuble y Biobío (temporada de Biobío 2025-26 a 2027-28)', url: SP(127252), license: LIC, date: '2025-10-13' },
  { id: 're-2348-2025', name: 'Res. Ex. 02348/2025, Dirección Zonal de Pesca de Ñuble y Biobío (temporada de Ñuble 2025-26 a 2027-28)', url: SP(127253), license: LIC, date: '2025-10-13' },
  { id: 're-2011-2026', name: 'Res. Ex. 02011/2026, Dirección Zonal de Pesca de La Araucanía y Los Ríos (salmón chinook en las cuencas del Toltén y el Imperial; pesca nocturna)', url: SP(131010), license: LIC, date: '2026-08-17' },
  { id: 're-04-2024', name: 'Res. Ex. 04/2024, Dirección Zonal de Pesca de La Araucanía y Los Ríos (temporada de Los Ríos 2024-25 a 2029-30)', url: SP(122844), license: LIC, date: '2024-09-02' },
  { id: 're-02-2020', name: 'Res. Ex. 02/2020, Dirección Zonal de Pesca de La Araucanía y Los Ríos (Coñaripe, Llanquihue, Enco, San Pedro y humedal Huitag)', url: SP(108800), license: LIC, date: '2020-10-01' },
  { id: 're-01-2025', name: 'Res. Ex. 01/2025, Dirección Zonal de Pesca de La Araucanía y Los Ríos (lagos Huishue y Gris, ríos Cholchol y Blanco)', url: SP(124600), license: LIC, date: '2025-01-31' },
  { id: 're-2256-2026', name: 'Res. Ex. 02256/2026, Dirección Zonal de Pesca de La Araucanía y Los Ríos (río Calcurrupe)', url: SP(131189), license: LIC, date: '2026-09-21' },
  { id: 're-2075-2025', name: 'Res. Ex. 02075/2025, Dirección Zonal de Pesca de Los Lagos (Llanquihue, Rupanco, Puyehue, Maullín, Rahue, Pilmaiquén y Puelo)', url: SP(126974), license: LIC, date: '2025-08-28' },
  { id: 're-2428-2025', name: 'Res. Ex. 02428/2025, Dirección Zonal de Pesca de Los Lagos (provincia de Palena, río Petrohué y lago Todos los Santos)', url: SP(127724), license: LIC, date: '2025-10-27' },
  { id: 're-3004-2024', name: 'Res. Ex. 03004/2024, Dirección Zonal de Pesca de Aysén (temporadas 2025 a 2027)', url: SP(124334), license: LIC, date: '2024-12-31' },
  { id: 're-893-2025', name: 'Res. Ex. 00893/2025, Dirección Zonal de Pesca de Aysén (zonas de protección de desove)', url: SP(125317), license: LIC, date: '2025-04-08' },
  { id: 're-1840-2024', name: 'Res. Ex. 01840/2024, Dirección Zonal de Pesca de Magallanes (laguna Parrillar)', url: SP(122708), license: LIC, date: '2024-08-14' },
  { id: 're-1675-2025', name: 'Res. Ex. 01675/2025, Dirección Zonal de Pesca de Magallanes (lagos Deseado y Despreciado; ríos Grande, Blanco y García)', url: SP(126506), license: LIC, date: '2025-07-04' },
  { id: 'sernapesca-zonas', name: 'Sernapesca: «Zonas de pesca recreativa en Chile» (lista de lugares de pesca por región, actualización 2021-09-21)', url: 'https://www.sernapesca.cl/informacion-utilidad/zonas-de-pesca-recreativa/', license: 'Sin licencia declarada: se usa con atribución', date: '2021-09-21' },
  { id: 'gbif', name: 'GBIF: registros de peces de agua dulce en Chile por región (para saber qué peces hay en cada región)', url: 'https://www.gbif.org/occurrence/search?country=CL', license: 'CC BY 4.0 y CC0 (según cada conjunto de datos)', date: '2026-12-05' },
  { id: 'osm', name: 'OpenStreetMap: ríos, lagos y embalses de Chile (extracto de Geofabrik del 2026-12-04)', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', date: '2026-12-04' },
  { id: 're-443-2025', name: 'Res. Ex. 00443/2025 de Subpesca (límites de captura de la pesca recreativa y submarina en el mar; talla del lenguado)', url: SP(124805), license: LIC, date: '2025-02-25' },
  { id: 'sernapesca-2022-23', name: 'Sernapesca: «Medidas de administración de pesca recreativa en Chile 2022-2023» (vedas y tallas de peces de mar que la Res. Ex. 443/2025 no cambia)', url: 'https://www.sernapesca.cl/app/uploads/2023/11/medidas_de_administracion_de_pesca_recreativa_en_chile_2022-2023_v20230410.pdf', license: LIC, date: '2023-04-10' },
  { id: 'directemar-tm002', name: 'DIRECTEMAR: Reglamento General de Deportes Náuticos TM-002 (cotejado al 3-11-2025)', url: 'https://www.directemar.cl/directemar/site/docs/20170616/20170616103959/tm_002_cotejado__03_nov__2025.pdf', license: LIC, date: '2025-11-03' },
  { id: 'subpesca-vedas', name: 'Subpesca: decretos de veda de mariscos y algas (índice de vedas)', url: 'https://www.subpesca.cl/portal/normativa/Medidas-de-administracion-y-regimenes-de-acceso/Vedas/', license: LIC, date: '2026-12-04' },
  { id: 'gbif-mar', name: 'GBIF: registros de peces de mar por franja de costa de cada región (para saber qué peces hay en cada costa)', url: 'https://www.gbif.org/occurrence/search?country=CL', license: 'CC BY 4.0 y CC0 (según cada conjunto de datos)', date: '2026-12-05' },
  { id: 'osm-costa', name: 'OpenStreetMap: línea de costa (natural=coastline) para recortar la costa de cada región', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', date: '2026-12-04' },
  { id: 'bcn-limites', name: 'Biblioteca del Congreso Nacional de Chile, Mapoteca: límites regionales', url: 'https://www.bcn.cl/siit/mapas_vectoriales/index_html', license: 'Uso libre citando a la BCN', date: '2026-12-04' },
];

// --- Especies ----------------------------------------------------------------------------------------------------------------------
const SALMONIDS = ['trucha-arcoiris', 'trucha-marron', 'trucha-arroyo', 'salmon-atlantico', 'salmon-pacifico', 'salmon-coho'];
const SALMONS = ['salmon-atlantico', 'salmon-pacifico', 'salmon-coho'];
const TROUTS = ['trucha-arcoiris', 'trucha-marron', 'trucha-arroyo'];
const PROTECTED = fichas.filter((f) => f.protegida).map((f) => f.id);
const REGIONS = Object.keys(cont.regions);
const NORTH_DS211 = ['arica-y-parinacota', 'tarapaca', 'antofagasta', 'atacama', 'coquimbo', 'valparaiso', 'metropolitana', 'ohiggins', 'maule', 'nuble', 'biobio'];

/**
 * Regiones donde se toma cada pez: las de GBIF (Ñuble con los registros de Biobío de antes de 2018) más las que da una norma o la lista de
 * zonas de Sernapesca (por ejemplo, el pejerrey argentino de los embalses de Coquimbo y del lago Rapel, o el chinook de La Araucanía).
 */
const EXTRA_PRESENCE = {
  'trucha-arcoiris': ['ohiggins', 'maule'], // Sernapesca, zonas: salmonídeos en el Cachapoal, el Claro y el Tinguiririca; el Maule y sus afluentes.
  'trucha-marron': ['maule'],
  'salmon-atlantico': ['los-rios', 'los-lagos'], // Res. Ex. 02/2020 y 2075/2025 lo nombran.
  'salmon-pacifico': ['araucania', 'los-rios', 'los-lagos', 'aysen'], // Res. Ex. 02011/2026, 02/2020, 2075/2025 y 3004/2024.
  'salmon-coho': ['los-rios', 'los-lagos'],
  pejerrey: ['coquimbo', 'metropolitana', 'ohiggins', 'araucania'], // Sernapesca, zonas: embalses de Coquimbo, Región Metropolitana, lago Rapel, costa de Malleco.
  'pejerrey-chileno': ['metropolitana'],
  'trucha-arroyo': ['magallanes'], // Res. Ex. 1840/2024 (Parrillar).
};
function regionsOf(id) {
  const p = presence[id];
  const set = new Set([...(p ? Object.keys(p.regions).filter((k) => !k.startsWith('nuble_')) : []), ...(EXTRA_PRESENCE[id] ?? [])]);
  if (p?.regions.nuble_desde_biobio) set.add('nuble');
  return set;
}
const PESCABLES = [...SALMONIDS, 'perca', 'pejerrey', 'pejerrey-chileno', 'puye', 'carpa'];
const inRegion = (rid) => [...PESCABLES, ...PROTECTED].filter((id) => regionsOf(id).has(rid));

const NOTE_SALM = '3 ejemplares o hasta 15 kg por pescador y día, lo que se alcance primero (salmónidos y percatrucha juntos). Solo señuelo artificial con un anzuelo simple o un triple («araña»), plomada de hasta 100 g, una caña (DS 320/1981, arts. 6 a 9).';
const PROT_NOTE = 'Nativa protegida: veda total hasta el 5-10-2046 (DEXE202600181).';

/** Temporada de salmónidos de cada región (la regla de la norma, que la app calcula cada año) y su fuente. */
const SALMON_SEASON = {
  nacional: { season: { from: '11-fri2', to: '05-sun1' }, source: 'ds-320' },
  nuble: { season: { from: '10-fri3', to: '05-sun1' }, source: 're-2348-2025', validUntil: '2028-05-07' },
  biobio: { season: { from: '10-fri3', to: '05-sun1' }, source: 're-2347-2025', validUntil: '2028-05-07' },
  'los-rios': { season: { from: '10-fri2', to: '05-sunL' }, source: 're-04-2024', validUntil: '2030-05-26' },
  magallanes: { season: { from: '10-16', to: '04-14' }, source: 'ds-320' },
};
const salmonOf = (rid) => SALMON_SEASON[rid] ?? SALMON_SEASON.nacional;

/** Las especies de un agua con la regla general de su región. */
function defaultSpecies(rid, water, opts = {}) {
  const lake = isLake(water);
  const out = [];
  const salm = salmonOf(rid);
  for (const id of inRegion(rid)) {
    if (PROTECTED.includes(id)) {
      out.push({ id, forbidden: true, note: PROT_NOTE });
      continue;
    }
    if (SALMONIDS.includes(id)) {
      if (rid === 'aysen') {
        if (id === 'salmon-pacifico') out.push({ id, limit: 2, season: { from: '10-12', to: '01-15' }, note: 'Chinook: 2 ejemplares por día sin límite de peso, del 12 de octubre al 15 de enero (Res. Ex. 893/2025).' });
        else
          out.push({ id, limit: 3, groupLimit: true, season: { from: '10-12', to: '05-06' }, releaseWindows: lake ? [{ from: '10-12', to: '11-09' }, { from: '04-02', to: '05-06' }] : [{ from: '10-12', to: '11-30' }, { from: '03-01', to: '05-06' }], note: lake ? 'Se retiene del 10/11 al 1/4; el resto de la temporada, devolución.' : 'Se retiene del 1/12 al 28/2; el resto de la temporada, devolución.' });
        continue;
      }
      if (opts.chinookAraucania && id === 'salmon-pacifico') {
        out.push({ id, limit: 1, season: { from: '09-15', to: '03-31' }, note: 'Chinook en la cuenca del ' + opts.chinookAraucania + ': 1 ejemplar por día sin límite de peso, del 15 de septiembre al 31 de marzo (temporadas 2026-27 a 2030-31, Res. Ex. 02011/2026).' });
        continue;
      }
      out.push({ id, limit: 3, groupLimit: true, season: opts.allYear ? { allYear: true } : salm.season });
      continue;
    }
    if (id === 'perca') out.push({ id, limit: 3, groupLimit: true, season: { from: '01-01', to: '04-15' }, note: 'Percatrucha: del 1 de enero al 15 de abril, solo señuelo (DS 320/1981, art. 5).' });
    else if (id === 'pejerrey-chileno') out.push({ id, limit: 15, season: { from: '12-16', to: '08-15' }, note: 'Pejerrey chileno: 15 por día, veda del 16 de agosto al 15 de diciembre (DS 211/1984). La planilla de Sernapesca permite la carnada viva para los pejerreyes (el DS 211 no lo dice).' });
    else if (id === 'pejerrey') {
      const north = NORTH_DS211.includes(rid);
      out.push(north && lake ? { id, limit: 73, note: 'Pejerrey argentino: 73 por día; en lagos, lagunas y embalses de la I a la VIII Región se pesca todo el año (DS 211/1984, art. 4).' } : { id, limit: 73, season: { from: '12-16', to: '08-15' }, note: 'Pejerrey argentino: 73 por día, veda del 16 de agosto al 15 de diciembre (DS 211/1984, art. 4).' });
    } else if (id === 'puye') out.push({ id, season: { from: '03-01', to: '12-31' }, note: 'Puye: prohibido sacarlo, tenerlo o transportarlo en enero y febrero (Decreto 390/1981).' });
    else if (id === 'carpa') out.push({ id });
  }
  return out;
}

/** Reglas de las aguas con norma propia. */
const keepIds = (rid, water, opts) => defaultSpecies(rid, water, opts);
/** La especie solo con devolución (sin la nota del cupo general, que ya no vale). */
const release = (s) => (s.forbidden ? s : { ...s, limit: 0, groupLimit: undefined, note: undefined });
const RULES = {
  default: (e) => ({ species: defaultSpecies(e.region, e.water) }),
  allYear: (e) => ({ species: defaultSpecies(e.region, e.water, { allYear: true }) }),
  flyReleaseAll: (e) => ({ modality: ['fly'], catchAndRelease: true, species: keepIds(e.region, e.water).map(release) }),
  flyRelease1Salmon: (e) => ({
    modality: ['fly'],
    species: keepIds(e.region, e.water)
      .filter((s) => s.forbidden || [...SALMONIDS, 'perca'].includes(s.id) || ['pejerrey-chileno', 'pejerrey', 'puye'].includes(s.id))
      .map((s) => (s.forbidden ? s : SALMONS.includes(s.id) ? { ...s, limit: 1, groupLimit: true, note: '1 salmón (coho, del Atlántico o chinook) por día; el resto se devuelve.' } : release(s))),
  }),
  calcurrupe: (e) => ({
    species: keepIds(e.region, e.water).map((s) => {
      if (s.forbidden) return s;
      if (['trucha-arcoiris', 'trucha-marron', 'perca', 'pejerrey-chileno', 'puye'].includes(s.id)) return release(s);
      if (s.id === 'salmon-pacifico') return { ...s, limit: 3, groupLimit: undefined, note: 'Chinook: hasta 3 por día sin límite de peso (Res. Ex. 02256/2026).' };
      return s;
    }),
  }),
  losLagos: (e, to = '05-sun1') => ({
    species: keepIds(e.region, e.water).map((s) => {
      if (s.forbidden) return s;
      const season = { from: '09-fri1', to };
      if (SALMONS.includes(s.id)) return { id: s.id, limit: 1, groupLimit: true, season, releaseWindows: [{ from: '09-fri1', to: '11-thu2' }], note: 'Hasta el 2.º jueves de noviembre, devolución; después, 1 salmón por día (Res. Ex. 2075/2025).' };
      if (TROUTS.includes(s.id) || s.id === 'perca') return { id: s.id, limit: 0, season, };
      return s;
    }),
    notes: 'Solo señuelo artificial con un anzuelo simple sin rebarba; chinguillo de 100 × 70 cm. Prohibido: pescar desde puentes, carreteras o caminos que crucen los ríos Maullín, Pilmaiquén, Puelo y Rahue; tenazas, ganchos, bicheros y pozones en la ribera; pescar de 22:00 a 06:00; eviscerar durante la pesca y el transporte. Desde la orilla y embarcado, a 1.000 m o más de las desembocaduras y nacimientos de afluentes y efluentes en el período de devolución.',
  }),
  losLagosMay31: (e) => RULES.losLagos(e, '05-31'),
  candelaria: (e) => ({ modality: ['fly'], catchAndRelease: true, species: keepIds(e.region, e.water).map((s) => (s.forbidden ? s : { id: s.id, limit: 0, season: { from: '09-fri1', to: '05-31' } })) }),
  palena: (e) => ({
    species: keepIds(e.region, e.water).map((s) => {
      if (s.forbidden) return s;
      const season = { from: '11-01', to: '05-sun1' };
      if (SALMONS.includes(s.id)) return { id: s.id, limit: 1, groupLimit: true, season, note: '1 salmón (del Atlántico, coho o chinook) por día; lo demás se devuelve.' };
      return { id: s.id, limit: 0, season };
    }),
    notes: 'Solo señuelo artificial con un anzuelo simple sin rebarba; chinguillo de 100 × 70 cm. Prohibido: pescar desde puentes o caminos; tenazas, ganchos, arpones, lanzas y bicheros; pescar de 22:00 a 06:00; eviscerar durante la pesca y el transporte (Res. Ex. 2428/2025).',
  }),
  palenaRelease: (e) => ({ catchAndRelease: true, species: RULES.palena(e).species.map(release), notes: RULES.palena(e).notes }),
  pescadoSur: (e) => ({ modality: ['fly'], species: keepIds(e.region, e.water).map((s) => (s.forbidden ? s : ['trucha-arcoiris', 'trucha-marron', 'salmon-coho'].includes(s.id) ? { ...s, limit: 1, groupLimit: true, note: undefined } : release(s))) }),
  aysenRelease: (e) => ({ catchAndRelease: true, species: keepIds(e.region, e.water).map((s) => (s.forbidden ? s : { id: s.id, limit: 0, season: { from: '10-12', to: '05-06' } })) }),
  parrillar: (e) => ({ modality: ['spinning', 'fly'], species: [{ id: 'trucha-arroyo', limit: 0, season: { from: '10-16', to: '02-28' } }, ...keepIds(e.region, e.water).filter((s) => s.forbidden)] }),
  tdfRelease: (e) => ({ catchAndRelease: true, species: keepIds(e.region, e.water).map(release), notes: 'Devolución obligatoria de todos los ejemplares: señuelo simple y anzuelo sin rebarba; los nativos y asilvestrados se devuelven vivos al mismo lugar; un pez con heridas de arte no autorizado es infracción (Res. Ex. 1675/2025, temporadas 2025-26 y 2026-27).' }),
};

// Cuencas del Toltén y del Imperial: chinook con la Res. Ex. 02011/2026 (en el Imperial, solo los cauces principales).
const CHINOOK_ARAUCANIA = { 'Río Toltén': 'Toltén', 'Río Trancura': 'Toltén', 'Río Liucura': 'Toltén', 'Lago Villarrica': 'Toltén', 'Lago Caburgua': 'Toltén', 'Lago Colico': 'Toltén', 'Río Allipén': 'Toltén', 'Río Imperial': 'Imperial', 'Río Cholchol': 'Imperial', 'Río Cautín': 'Imperial', 'Río Quepe': 'Imperial' };
const WATER_NOTES = {
  'Río Allipén': 'Pesca de chinook prohibida todo el año desde el puente Medina (38°52\'4,77" S, 71°50\'12,64" O) hacia el este (Res. Ex. 02011/2026).',
  'Río Cautín': 'Chinook: solo en el cauce principal, hasta Cajón (Res. Ex. 02011/2026).',
  'Río Quepe': 'Chinook: solo en el cauce principal (Vilcún o Quepe), hasta el puente del camino a Cunco (Res. Ex. 02011/2026).',
  'Lago Calafquén': 'Dentro del lago, en el humedal Huitag (390 ha), la pesca está prohibida hasta la temporada 2029-30 (Res. Ex. 02/2020; el polígono no está en el mapa).',
  'Río Molina': 'La Res. Ex. 2353/2021 lo habilitó con devolución obligatoria por 4 años (hasta agosto de 2025): no se encontró renovación ni figura en la planilla 2026-27, así que se carga la regla general. Consultá la Dirección Zonal.',
  'Lago Chungará': 'Dentro del Parque Nacional Lauca: la pesca depende del plan de manejo del parque (CONAF). Las truchas las extraen sobre todo comunidades aymara (Sernapesca, zonas de pesca).',
};

// --- Reglas generales de cada región (texto de la norma, resumido) ------------------------------------------------------------------
const GENERAL = [
  'Licencia de pesca recreativa obligatoria para chilenos y extranjeros, personal e intransferible; hay que portarla (vale en el celular) y mostrarla con la cédula o el pasaporte. Exentos: menores de 12, mayores de 65 y personas con discapacidad inscritas (Ley 20.256, art. 6).',
  'Solo aparejos de uso personal (una línea con anzuelo manipulada a mano) y un aparejo por pescador; prohibidas las redes, los espineles, las trampas y el «garabateo». Instalar o usar redes en aguas continentales es delito (Ley 20.256, art. 4; DS 103/2012).',
  'Salmónidos y percatrucha: solo señuelo artificial, nunca carnada (DS 103/2012, art. 8). Anzuelo sin rebarba donde hay devolución obligatoria (art. 7).',
  'Prohibido vender lo pescado (Ley 20.256, art. 5). Multas de 1 a 110 UTM según la infracción (arts. 48 a 51).',
  'Prohibida la pesca nocturna desde embarcación (21:00 a 06:00) a menos de 500 m de desembocaduras y desagües (DS 320/1981, art. 10).',
  'No hay tallas mínimas en aguas continentales: las regiones usan la devolución obligatoria.',
  'Treinta especies nativas tienen veda extractiva total del 6-10-2026 al 5-10-2046 (DEXE202600181): no se pescan, ni con devolución.',
  'Especies de cada río o lago: las que tienen registros en la región (GBIF) o nombra la norma; no todas viven en cada agua.',
];
const REGION_RULES = {
  nuble: ['Salmónidos: del 3.er viernes de octubre al 1.er domingo de mayo, temporadas 2025-26 a 2027-28 (Res. Ex. 02348/2025). Cupo del DS 320.'],
  biobio: ['Salmónidos: del 3.er viernes de octubre al 1.er domingo de mayo, temporadas 2025-26 a 2027-28 (Res. Ex. 02347/2025). Cupo del DS 320.'],
  araucania: ['Prohibida toda pesca desde 1 hora después de la puesta del sol hasta 1 hora antes de la salida, en todas las aguas de La Araucanía, hasta que el Director Zonal indique otra cosa (Res. Ex. 02011/2026).', 'Salmón chinook en las cuencas del Toltén y el Imperial: del 15 de septiembre al 31 de marzo, 1 por día (temporadas 2026-27 a 2030-31).'],
  'los-rios': ['Salmónidos: del 2.º viernes de octubre al último domingo de mayo, temporadas 2024-25 a 2029-30 (Res. Ex. 04/2024). Cupo del DS 320.', 'Prohibida toda pesca de 22:00 a 06:00 en todas las aguas de Los Ríos (Res. Ex. 04/2024).'],
  'los-lagos': ['Fuera de las aguas con resolución propia (Llanquihue, Rupanco, Puyehue, Maullín, Rahue, Pilmaiquén, Puelo, Palena, Petrohué, Todos los Santos, Pescado y Sur), rige la temporada nacional del DS 320.'],
  aysen: ['Veda total del 7 de mayo al 11 de octubre (temporadas 2025 a 2027, Res. Ex. 3004/2024 y 893/2025). Lagos: devolución del 12 de octubre al 9 de noviembre y del 2 de abril al 6 de mayo. Ríos: devolución del 12 de octubre al 30 de noviembre y del 1 de marzo al 6 de mayo. Chinook: del 12 de octubre al 15 de enero, 2 por día.', 'Cinco zonas de protección de desove con extracción prohibida todo el año (ríos Ñirehuao y Mañihuales, desagües de los lagos Pollux y Frío, Pozón Ibáñez del río Claro).', 'El DS 320 dejaba abiertos todo el año el lago General Carrera, el Cochrane y el O\'Higgins: la resolución de Aysén, posterior, los incluye en la veda.'],
  magallanes: ['Salmónidos: del 16 de octubre al 14 de abril; en las desembocaduras de los ríos, hasta 5 km hacia adentro, hasta el 28 de febrero; lago Fagnano, todo el año (DS 320/1981, art. 4).'],
  valparaiso: ['Estero Ojos de Agua (hasta el río Juncal): pesca prohibida de forma indefinida (Decreto 421/1977).'],
};
const NAT = ['Salmónidos: del 2.º viernes de noviembre al 1.er domingo de mayo; 3 ejemplares o 15 kg por día (DS 320/1981). Percatrucha: del 1 de enero al 15 de abril.', 'Pejerreyes: veda del 16 de agosto al 15 de diciembre; 15 por día los nativos y 73 el pejerrey argentino, que en lagos, lagunas y embalses de la I a la VIII Región se pesca todo el año (DS 211/1984). Puye: veda en enero y febrero (Decreto 390/1981).'];

/** Douglas-Peucker en metros (los lagos grandes, como el O'Higgins o el General Carrera, pesaban decenas de KB). */
function simplifyLine(pts, tol) {
  if (pts.length < 3) return pts;
  const R = 6371000, rad = (d) => (d * Math.PI) / 180;
  const segDist = (p, a, b) => {
    const k = Math.cos(rad(p[1]));
    const ax = (a[0] - p[0]) * k, ay = a[1] - p[1], bx = (b[0] - p[0]) * k, by = b[1] - p[1];
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    return rad(Math.hypot(ax + t * dx, ay + t * dy)) * R;
  };
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let idx = -1, md = 0;
    for (let i = a + 1; i < b; i++) { const d = segDist(pts[i], pts[a], pts[b]); if (d > md) (md = d), (idx = i); }
    if (md > tol) (keep[idx] = 1), stack.push([a, idx], [idx, b]);
  }
  return pts.filter((_, i) => keep[i]);
}
function lighter(g) {
  const tol = (n) => (n > 2000 ? 150 : n > 500 ? 90 : 0);
  const line = (l) => (tol(l.length) ? simplifyLine(l, tol(l.length)) : l);
  if (g.type === 'LineString') return { ...g, coordinates: line(g.coordinates) };
  if (g.type === 'MultiLineString') return { ...g, coordinates: g.coordinates.map(line) };
  if (g.type === 'Polygon') return { ...g, coordinates: g.coordinates.map(line) };
  if (g.type === 'MultiPolygon') return { ...g, coordinates: g.coordinates.map((p) => p.map(line)) };
  return g;
}

// --- Armado -----------------------------------------------------------------------------------------------------------------------
const geo = {};
for (const rid of REGIONS) if (existsSync(geoFile(rid))) Object.assign(geo, read(geoFile(rid)));
const sectors = [];
const missing = [];
for (const e of entries()) {
  const g = geo[e.id];
  if (!g) {
    missing.push(`${e.id} (${e.water})`);
    continue;
  }
  const opts = e.region === 'araucania' && CHINOOK_ARAUCANIA[e.water] ? { chinookAraucania: CHINOOK_ARAUCANIA[e.water] } : {};
  const rule = e.closed ? { species: [] } : e.rule === 'default' ? { species: defaultSpecies(e.region, e.water, opts) } : RULES[e.rule](e);
  const salm = salmonOf(e.region);
  const source = e.source ?? (e.region === 'aysen' ? 're-3004-2024' : salm.source);
  const validUntil = e.validUntil ?? (e.region === 'aysen' ? '2027-10-11' : salm.validUntil);
  const notes = [rule.notes, e.notes, WATER_NOTES[e.water], e.rule === 'default' && e.region === 'aysen' ? null : null].filter(Boolean).join(' ');
  const species = rule.species.map((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)));
  sectors.push({
    id: e.id,
    region: e.region,
    water: e.water,
    name: e.name ?? (isLake(e.water) ? `Todo el ${tipoOf(e.water) === 'Laguna' ? 'cuerpo de agua' : tipoOf(e.water).toLowerCase()}` : 'Todo el río'),
    geometry: lighter(g.geometry),
    ...(rule.modality && { modality: rule.modality }),
    ...(rule.catchAndRelease && { catchAndRelease: true }),
    ...(e.closed && { closed: true }),
    species,
    ...(notes && { notes }),
    ...((e.approx || g.approxPoint) && { approx: e.approx ?? g.how }),
    source,
    ...(validUntil && { validUntil }),
  });
}

const usedRegions = REGIONS.filter((rid) => sectors.some((s) => s.region === rid));
const regions = usedRegions.map((rid) => {
  const salm = salmonOf(rid);
  return { id: rid, name: cont.regions[rid].name, zone: rid, rules: [...(REGION_RULES[rid] ?? []), ...NAT, ...GENERAL], source: rid === 'aysen' ? 're-3004-2024' : salm.source, ...(salm.validUntil && { validUntil: salm.validUntil }) };
});

// --- Mar (etapa 3) -------------------------------------------------------------------------------------------------------------------
// Un tramo por región: toda su costa (contorno de la región junto a la costa de OSM, coast-cl.mjs). Los lugares de pesca (playas,
// muelles, caletas) y las AMERB van en otra pasada (decisión 4 del dueño). Peces de cada costa: GBIF por franja de latitud.
const mar = read(here('./chile/mar.json'));
const marPresence = read(here('./chile/presencia-gbif-mar.json')).species;
const costa = existsSync(`${WORK}/chile-pesca/costa-CL.json`) ? read(`${WORK}/chile-pesca/costa-CL.json`) : {};
const MAR_RULES = [
  'Licencia de pesca recreativa obligatoria también en el mar (Ley 20.256, art. 6): aguas marinas, anual $8.000; marinas y continentales, anual $15.900 (precios 2026). Exentos: menores de 12, mayores de 65 y personas con discapacidad inscritas.',
  'Tope de 10 ejemplares por jornada de 24 horas sumando todas las especies, con cupos por especie (bonito y sierra 6; baunco, bilagay, rollizo, roncacho y sargo 5; vidriola 4; corvina y lenguado 3; acha, pejeperro, chinook y vieja negra 1; tollo y peje gallo, liberación obligatoria). Lenguado: talla mínima de 40 cm. Vale desde la orilla, muelle, roca, bote o kayak y en la pesca submarina; pasado el cupo se sigue pescando, pero devolviendo (Res. Ex. 443/2025).',
  'Un aparejo por pescador (en curricán se pueden remolcar más líneas que pescadores); señuelo de hasta 2 anzuelos; chinguillo y bichero solo para sacar el pez ya enganchado; en la pesca submarina, arpón y apnea. Prohibidos las redes, los espineles, las trampas y el «arañado» (DS 103/2012).',
  'Prohibido vender lo pescado (Ley 20.256, art. 5). Las vedas de la Ley General de Pesca valen también para los recreativos (art. 8): la de la corvina se fiscaliza.',
  'Mariscos y algas: la licencia cubre línea y arpón; juntar a mano no está habilitado para recreativos. Consultá a Sernapesca (800 320 032). Las vedas de cada marisco están en su ficha.',
  'Embarcado: las embarcaciones deportivas nacionales no necesitan zarpe; el patrón avisa al club de yates o, si no hay, a la Capitanía de Puerto (TM-002, art. 34). Se inscriben en la Capitanía desde 10 HP de motor, o sin motor desde 5 m de eslora.',
  'AMERB (áreas de manejo de pescadores artesanales) y reservas o parques marinos: la pesca recreativa depende del reglamento o del plan de manejo de cada una; no se encontró el reglamento de las AMERB. Consultá antes de pescar.',
];
// La costa de una región entera no necesita detalle: 2 km de tolerancia, 3 decimales y fuera los pedazos que quedan en 2 puntos (islotes).
const coastLine = (g) => ({ type: 'MultiLineString', coordinates: g.coordinates.map((l) => simplifyLine(l, 2000).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000])).filter((l) => l.length > 2) });
const marSectors = [];
const marRegions = [];
const marIds = new Set();
for (const [rid, r] of Object.entries(cont.regions)) {
  const g = costa[r.limites];
  if (!g) continue;
  const here2 = Object.entries(marPresence).filter(([, v]) => v.regions.includes(rid)).map(([id]) => id);
  const species = here2.flatMap((id) => {
    const rule = mar.fish[id] ?? {};
    if (rule.regions && !rule.regions.includes(rid)) return [{ id }];
    const out = { id };
    if (rule.limit !== undefined) out.limit = rule.limit;
    if (rule.minSizeCm) out.minSizeCm = rule.minSizeCm;
    if (rule.minSizeRegions?.regions.includes(rid)) out.minSizeCm = rule.minSizeRegions.cm;
    if (rule.closures) out.closures = rule.closures;
    if (rule.note) out.note = rule.note;
    return [out];
  });
  for (const s of species) marIds.add(s.id);
  const mid = `mar-${rid}`;
  marRegions.push({ id: mid, name: `Costa de ${r.name}`, zone: rid, rules: [...MAR_RULES, ...(mar.algae[rid] ? [mar.algae[rid]] : [])], season: { allYear: true }, source: 're-443-2025' });
  marSectors.push({ id: `cl-mar-${rid}`, region: mid, water: `Costa de ${r.name}`, name: 'Toda la costa de la región: playas, roca, muelles y embarcado (sin Rapa Nui ni Juan Fernández)', geometry: coastLine(g), marine: true, species, notes: 'Peces de esta costa: los que tienen registros de GBIF en la región; no todos se encuentran en cada lugar. Tope de 10 ejemplares por jornada sumando especies (Res. Ex. 443/2025).', source: 're-443-2025' });
}
// --- Caletas y áreas (pasada aparte de la decisión 4 del dueño) -----------------------------------------------------------------------
// Bajadas del geoportal de Subpesca (ArcGIS REST público, «citar fuente de información») a ~/vikarg-fishing-work/chile-pesca/mar/raw/:
// caletas.geojson (SRMPUB_CALETAS_PESQUERAS, capa 0), amerb_decretadas.geojson (SRMPUB_AMERB, capa 0) y amp.geojson (SRMPUB_AMARINAS_PROT).
const RAW = `${WORK}/chile-pesca/mar/raw`;
const REGION_CODE = { 15: 'arica-y-parinacota', 1: 'tarapaca', 2: 'antofagasta', 3: 'atacama', 4: 'coquimbo', 5: 'valparaiso', 6: 'ohiggins', 7: 'maule', 16: 'nuble', 8: 'biobio', 9: 'araucania', 14: 'los-rios', 10: 'los-lagos', 11: 'aysen', 12: 'magallanes' };
/** Los campos de ArcGIS vienen con el nombre de la tabla adelante («REP_SUBPESCA2.ADM_DDP.PART_SSP_T_CALETAS.NOMBRE»). */
const prop = (f, k) => Object.entries(f.properties).find(([kk]) => kk === k || kk.endsWith(`.${k}`))?.[1];
/** «SAN MARCOS SECTOR A» → «San Marcos Sector A» (artículos y preposiciones en minúscula salvo al principio). */
const titleCase = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ').split(' ').map((w, i) => (i && /^(de|del|la|las|los|el|y|e|en)$/.test(w) ? w : w.replace(/(^|-)(\p{L})/gu, (_, h, c) => h + c.toUpperCase()))).join(' ');
const r5 = (c) => [Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5];
const r4 = (c) => [Math.round(c[0] * 1e4) / 1e4, Math.round(c[1] * 1e4) / 1e4];
const insideRing = (p, ring) => { let ins = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) ins = !ins; } return ins; };
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const insideGeom = (p, g) => polysOf(g).some((poly) => insideRing(p, poly[0]) && !poly.slice(1).some((h) => insideRing(p, h)));
/** Lejos del continente (Rapa Nui, Juan Fernández, Desventuradas): sin tramos de mar ni caletas cargados ahí. */
const offshore = ([x]) => x < -76;

// Áreas: una capa aparte del paquete (`areas`), no son tramos: no entran en las listas de aguas ni en la búsqueda por pez. El texto de
// cada tipo va una sola vez (`kinds`); cada área lleva solo lo propio.
const LGPA = { id: 'lgpa', name: 'Ley General de Pesca y Acuicultura (DS 430/1991, texto consolidado de la Biblioteca del Congreso Nacional), arts. 55 A y 55 B', url: 'https://www.bcn.cl/leychile/navegar?idNorma=13315', license: LIC, date: '2026-12-05' };
const L21600 = { id: 'ley-21600', name: 'Ley 21.600 (Servicio de Biodiversidad y Áreas Protegidas), arts. 58, 60, 61 y 4.º transitorio', url: 'https://www.bcn.cl/leychile/navegar?idNorma=1195666', license: LIC, date: '2026-12-05' };
const SUBPESCA_GEO = 'Geoportal de Subpesca (IDE_PUBLICO): «citar fuente de información»';
const AREA_KINDS = {
  amerb: {
    closed: false,
    text: 'Área de manejo y explotación de recursos bentónicos (AMERB): se entrega a una organización de pescadores artesanales, con un plan de manejo de sus mariscos y algas (Ley General de Pesca, arts. 55 A y 55 B). No juntes mariscos ni algas. La pesca recreativa con línea o submarina se puede hacer «en la forma que determine el reglamento» (Ley 20.256, art. 36), que no se encontró publicado: antes de pescar, consultá a Sernapesca (800 320 032) o a la organización.',
    source: 'subpesca-amerb',
  },
  park: {
    closed: true,
    text: 'Parque marino: hoy tiene la categoría de Parque Nacional (Ley 21.600, art. 4.º transitorio). En los parques formados solo por mar «no podrá efectuarse ningún tipo de actividad», salvo las autorizadas de investigación, educación o turismo de baja escala (art. 58): no se pesca.',
    source: 'subpesca-amp',
  },
  reserve: {
    closed: false,
    text: 'Reserva marina: hoy tiene la categoría de Reserva Nacional (Ley 21.600, art. 4.º transitorio), con uso sustentable según su plan de manejo (art. 60). La pesca recreativa tiene que ser compatible con la categoría del área y ajustarse a su plan de manejo (Ley 20.256, art. 38): consultá a Sernapesca (800 320 032) antes de pescar.',
    source: 'subpesca-amp',
  },
  multiuse: {
    closed: false,
    text: 'Área marina costera protegida de múltiples usos (AMCP-MU): hoy es un Área de Conservación de Múltiples Usos (Ley 21.600, arts. 61 y 4.º transitorio). La pesca recreativa tiene que ser compatible con la categoría del área y ajustarse a su plan de manejo (Ley 20.256, art. 38): consultá el plan del área o a Sernapesca (800 320 032).',
    source: 'subpesca-amp',
  },
};
const areaItems = [];
// Sin las AMERB disponibles (sin organización), en desafectación o rechazadas: ahí no hay plan de manejo de nadie.
const AMERB_ACTIVE = /ASIGNADO|OTORGAMIENTO|RENOVACI|SUSPENDIDA/;
// Solo el contorno exterior de cada parte: los huecos (roqueríos e islotes de 4 puntos, cientos en algunas AMERB) no cambian el dibujo y
// pesaban más de 1 MB.
const lighterArea = (g) => polysOf(g).map((poly) => { const s = simplifyLine(poly[0], 25).map(r4); return [s.length >= 4 ? s : poly[0].map(r4)]; });
if (existsSync(`${RAW}/amerb_decretadas.geojson`)) {
  for (const f of read(`${RAW}/amerb_decretadas.geojson`).features) {
    const state = prop(f, 'DETALLEESTADO') ?? '';
    if (!AMERB_ACTIVE.test(state)) continue;
    const name = titleCase(prop(f, 'NOMBRE'));
    const org = prop(f, 'ORGANIZACION');
    const sp = prop(f, 'ESPECIES');
    const details = [
      org && !/^NO ESPECIFICAD/i.test(org) && `Organización: ${titleCase(org).replace(/\b(Stia|Sti|Ag|Rpa|Tst)\b/gi, (m) => m.toUpperCase())}.`,
      sp && !/^NO ESPECIFICAD/i.test(sp) && `Recursos del plan de manejo: ${String(sp).toLowerCase().replace(/;\s*/g, ', ').replace(/,\s*/g, ', ')}.`,
      `Estado: ${state.toLowerCase().replace(/\s*\(\)\s*$/, '')}.`,
    ].filter(Boolean).join(' ');
    // Un polígono por parte (el mapa rellena «Polygon»; el `id` repetido hace que al tocar cualquier parte salga la misma área).
    for (const coords of lighterArea(f.geometry)) areaItems.push({ id: `amerb-${prop(f, 'OBJECTID')}`, kind: 'amerb', name: `AMERB ${name}`, ...(REGION_CODE[prop(f, 'C_REGION')] && { region: REGION_CODE[prop(f, 'C_REGION')] }), details, geometry: { type: 'Polygon', coordinates: coords } });
  }
}
if (existsSync(`${RAW}/amp.geojson`)) {
  const KIND = { 1: 'multiuse', 2: 'park', 3: 'reserve' };
  const LABEL = { multiuse: 'Área marina costera protegida', park: 'Parque marino', reserve: 'Reserva marina' };
  for (const f of read(`${RAW}/amp.geojson`).features) {
    const kind = KIND[prop(f, 'C_TIPOAMP')];
    if (!kind) continue;
    const n = prop(f, 'N_DCTOAPRUEBA'), d = prop(f, 'F_DCTOAPRUEBA');
    const details = n ? `Decreto ${n}${d ? ` de ${new Date(d).getUTCFullYear()}` : ''} (${titleCase(prop(f, 'INSTITUCION') ?? '')}).` : '';
    for (const coords of lighterArea(f.geometry).filter((c) => !offshore(c[0][0]))) areaItems.push({ id: `amp-${kind}-${prop(f, 'OBJECTID')}`, kind, name: `${LABEL[kind]} ${titleCase(prop(f, 'NOMBRE')).replace(/\s*\(([^)]*)\)/, ' ($1)')}`, ...(details && { details }), geometry: { type: 'Polygon', coordinates: coords } });
  }
}
if (areaItems.length) SOURCES.push(
  { id: 'subpesca-amerb', name: 'Subpesca, geoportal: AMERB decretadas (polígonos, organización, recursos y estado)', url: 'https://geoportal.subpesca.cl/server/rest/services/IDE_PUBLICO/SRMPUB_AMERB/MapServer', license: SUBPESCA_GEO, date: '2026-12-04' },
  { id: 'subpesca-amp', name: 'Subpesca, geoportal: áreas marinas protegidas (parques marinos, reservas marinas y AMCP-MU)', url: 'https://geoportal.subpesca.cl/server/rest/services/IDE_PUBLICO/SRMPUB_AMARINAS_PROT/MapServer', license: SUBPESCA_GEO, date: '2026-12-04' },
  LGPA,
  L21600,
);

// Caletas pesqueras artesanales (censo de Subpesca, 2019): un punto (la app dibuja el círculo) por caleta, en la capa de áreas (no son
// tramos: los peces y las reglas son los del tramo de costa de su región, `sector`, y así no se repiten 474 veces).
AREA_KINDS.caleta = {
  closed: false,
  text: 'Caleta de pesca artesanal (registro de Subpesca, 2019): punto de referencia para pescar en la costa cercana o salir embarcado. El muelle, la rampa y los botes son de los pescadores artesanales: preguntá antes de usarlos.',
  source: 'subpesca-caletas',
};
if (existsSync(`${RAW}/caletas.geojson`)) {
  const seen = new Set();
  for (const f of read(`${RAW}/caletas.geojson`).features) {
    const rid = REGION_CODE[prop(f, 'C_REGION')];
    const p = f.geometry?.coordinates;
    if (!rid || !p || offshore(p) || !marSectors.some((s) => s.id === `cl-mar-${rid}`)) continue;
    const raw = titleCase(prop(f, 'NOMBRE'));
    const id = `caleta-${prop(f, 'CALETAID') ?? slug(raw)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const landed = prop(f, 'ESPECIES');
    const inArea = areaItems.find((a) => a.kind !== 'amerb' && insideGeom(p, a.geometry));
    const details = [
      landed && !/^NO ESPECIFICAD/i.test(landed) && `Lo que desembarca la pesca artesanal de la caleta: ${String(landed).toLowerCase().replace(/;\s*/g, ', ')}.`,
      inArea && `Está dentro de: ${inArea.name}.`,
    ].filter(Boolean).join(' ');
    areaItems.push({ id, kind: 'caleta', name: /^caleta\b/i.test(raw) ? raw : `Caleta ${raw}`, region: rid, sector: `cl-mar-${rid}`, ...(details && { details }), geometry: { type: 'Point', coordinates: r5(p) } });
  }
  SOURCES.push({ id: 'subpesca-caletas', name: 'Subpesca, geoportal: caletas pesqueras artesanales (puntos, censo 2019)', url: 'https://geoportal.subpesca.cl/server/rest/services/IDE_PUBLICO/SRMPUB_CALETAS_PESQUERAS/MapServer', license: SUBPESCA_GEO, date: '2026-12-05' });
}

regions.push(...marRegions);
// Una sola licencia nacional (Sernapesca), en cada región para que la tarjeta salga en todos los tramos.
const { _: _lic, ...permit } = read(here('./chile/licencia.json'));
for (const r of regions) r.permit = permit;
sectors.push(...marSectors);
const zoneIds = REGIONS.filter((rid) => regions.some((r) => r.zone === rid));
const zones = zoneIds.map((rid) => ({ id: rid, name: { es: cont.regions[rid].name, en: cont.regions[rid].name, pt: cont.regions[rid].name } }));

// Mariscos: lo propio de Chile de cada uno (la ficha y la foto están en el catálogo de Fauna) y sus vedas como dato.
const fauna = read(here('../../app/public/data/fauna-especies.json')).species;
const faunaIds = new Set(fauna.map((f) => f.id));
const mariscosCl = existsSync(`${WORK}/fauna/chile/fichas-mariscos.json`) ? read(`${WORK}/fauna/chile/fichas-mariscos.json`).especies : [];
const arPack = read(here('../../app/public/data/fish-AR.json'));
const GRUPO = { jaiba: 'crustacean', centollon: 'crustacean', centolla: 'crustacean', erizo: 'echinoderm', piure: 'tunicate' };
const shellIds = [...new Set(mar.shellfish.flatMap((r) => r.species))];
const missingShell = shellIds.filter((id) => !faunaIds.has(id));
if (missingShell.length) throw new Error(`Mariscos sin ficha en fauna-especies.json: ${missingShell.join(', ')}`);
const shellSpecies = shellIds.map((id) => {
  const cl = mariscosCl.find((m) => m.id === id);
  const ar = arPack.shellfish?.species.find((m) => m.id === id);
  const rules = mar.shellfish.filter((r) => r.species.includes(id) && r.species.length < 10).map((r) => r.summary);
  return {
    id,
    grupo: GRUPO[id] ?? 'mollusc',
    agua: 'mar',
    marea_roja: cl?.marea_roja ?? ar?.marea_roja ?? false,
    ...((cl?.otros_nombres ?? ar?.otros_nombres) && { otros_nombres: cl?.otros_nombres ?? ar?.otros_nombres }),
    ...(cl?.origen && { origen: cl.origen }),
    ...(cl?.habitat_distribucion && { habitat_distribucion: cl.habitat_distribucion }),
    reglas_resumen: rules.join(' ') || 'Sin veda nacional encontrada.',
  };
});
const shellfish = {
  catalog: 'fauna-especies.json',
  species: shellSpecies,
  rules: [{ jurisdiction: 'Chile', rules: mar.shellfish.map(({ species, topic, summary, norm, date, url }) => ({ species, topic, summary, norm, date, url })) }],
  redTide: (({ _, ...rt }) => rt)(mar.redTide),
};

// Nombres locales y si es nativo en Chile (lo propio del país; la ficha está en el catálogo común fish-especies.json).
const catalogById = new Map(read(here('../../app/public/data/fish-especies.json')).species.map((s) => [s.id, s]));
const catalog = new Set(catalogById.keys());
const usedIds = [...new Set(sectors.flatMap((s) => s.species.map((x) => x.id)))];
const absent = usedIds.filter((id) => !catalog.has(id));
if (absent.length) throw new Error(`Peces sin ficha en fish-especies.json: ${absent.join(', ')}`);
const byCruce = new Map(cruce.map((c) => [c.id_app ?? c.id_chile, c]));
const fichaById = new Map(fichas.map((f) => [f.id, f]));
const species = usedIds.map((id) => {
  const c = byCruce.get(id);
  const common = catalogById.get(id)?.name?.es?.toLowerCase();
  const names = (fichaById.get(id)?.nombres_chile ?? (c?.nombre_chile ? c.nombre_chile.split(/\s+o\s+|,|\(|\)|\//).map((x) => x.trim().replace(/^o\s+/, '')).filter(Boolean) : [])).filter((n) => n.toLowerCase() !== common);
  const native = c ? !/ex[oó]tica|introducida/i.test(c.origen ?? '') : PROTECTED.includes(id);
  return { id, native, ...(names.length && { aka: [...new Set(names)] }) };
});

const pack = {
  version: 2,
  country: 'CL',
  catalog: 'fish-especies.json',
  generatedAt: new Date().toISOString().slice(0, 19) + 'Z',
  seasonLabel: '2026/2027',
  zones,
  sources: SOURCES,
  species,
  regions,
  sectors,
  shellfish,
  ...(areaItems.length && { areas: { kinds: AREA_KINDS, items: areaItems } }),
};
writeFileSync(OUT, JSON.stringify(pack));
console.log(`${OUT}: ${sectors.length} tramos, ${regions.length} regiones, ${species.length} peces, ${(JSON.stringify(pack).length / 1024).toFixed(0)} KB`);
if (missing.length) console.log(`Sin ubicar (${missing.length}):\n  ${missing.join('\n  ')}`);
