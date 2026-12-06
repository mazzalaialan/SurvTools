/**
 * Paquete de Fauna de Chile (`app/public/data/fauna-CL.json`): lo propio del país, con la misma forma que `fauna-AR.json` (versión 2).
 * La ficha común (texto, foto, traducciones, UICN) está en `fauna-especies.json`, que arma build.mjs; los límites, en
 * `limites-CL.json` (limits-cl.mjs). Plan y decisiones: docs/investigaciones/chile-fauna.md.
 *
 * Uso: `node tools/fauna-data/build-cl.mjs ~/vikarg-fishing-work/fauna/chile`
 *
 * Lee de la carpeta de trabajo (relevamiento del 2026-12-04, fuentes y licencias en docs/FUENTES-DE-DATOS.md, «Fauna de Chile»):
 * - `especies.json`: qué especies están en Chile (las compartidas con el catálogo y las nuevas), nombres en Chile y origen;
 * - `caza.json`: Ley 19.473 y su reglamento (DS 5/1998 MINAGRI, con los DS 65/2015 y 6/2015): zonas, cupos y temporadas (art. 5),
 *   dañinas (art. 6), prohibidas (art. 4), permiso y prohibiciones generales;
 * - `amenaza.json`: categoría nacional del RCE (Ministerio del Medio Ambiente);
 * - `gbif/presencia.json`: registros de GBIF por provincia (occurrences.mjs con COUNTRY=CL).
 *
 * Lo que la norma dice en Chile y aquí se decide (anotado en cada caso, para que se vea en la app):
 * - Ñuble (región creada en 2018) no figura en el reglamento: va en la Zona Sur, porque la Ley 21.033 (art. 14) manda leer lo que
 *   nombra al Biobío o a la VIII Región como referido a las dos regiones;
 * - caiquén y canquén figuran con cupo en el art. 5, pero la Ley 19.473 (art. 3, según el art. 149 de la Ley 21.600) prohíbe cazar
 *   especies vulnerables o casi amenazadas, y el DS 2/2024 del MMA las clasifica así: prohibidas por ley (el reglamento no se actualizó);
 * - vedas locales vigentes (LOCAL_BANS), leídas en el Diario Oficial (investigación del 2026-12-05, faltantes-2026-12-05.json);
 * - el «pato criollo» (Cairina moschata) de la tabla del art. 5 no se carga: la lectura de la imagen no es segura y no es nativo de Chile.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const work = process.argv[2];
if (!work) {
  console.error('Uso: node tools/fauna-data/build-cl.mjs <carpeta de trabajo de fauna de Chile>');
  process.exit(1);
}
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const app = (f) => fileURLToPath(new URL(`../../app/public/data/${f}`, import.meta.url));
const especies = read(join(work, 'especies.json'));
const caza = read(join(work, 'caza.json'));
const amenaza = new Map(read(join(work, 'amenaza.json')).especies.map((e) => [e.id, e]));
const presencia = read(join(work, 'gbif', 'presencia.json'));
const limits = read(app('limites-CL.json'));
const catalog = new Set(read(app('fauna-especies.json')).species.map((s) => s.id));
// Fichas de las especies que no están en Argentina (etapa 3b): su origen, su hábitat en Chile y sus otros nombres son de Chile y van a
// este paquete (la ficha común la arma build.mjs).
const fichasNuevas = new Map((existsSync(join(work, 'fichas-nuevas.json')) ? read(join(work, 'fichas-nuevas.json')).especies : []).map((f) => [f.id, f]));
// Hábitat en Chile de las especies compartidas con Argentina (etapa 3c-2), con sus fuentes: van al paquete y la app las suma a las comunes.
const habitatCompartidas = new Map(
  ['habitat-compartidas-aves.json', 'habitat-compartidas-otras.json']
    .filter((f) => existsSync(join(work, f)))
    .flatMap((f) => Object.entries(read(join(work, f))).filter(([k]) => k !== '_meta')),
);

// Las zonas del reglamento (art. 3) y a cuál pertenece cada región (nombres como en limites-CL.json).
const ZONE = {
  'Arica y Parinacota': 'norte', Tarapacá: 'norte', Antofagasta: 'norte', Atacama: 'norte',
  Coquimbo: 'centro', Valparaíso: 'centro', 'Región Metropolitana de Santiago': 'centro', "Libertador General Bernardo O'Higgins": 'centro', Maule: 'centro',
  Ñuble: 'sur', 'Bío-Bío': 'sur', 'La Araucanía': 'sur', 'Los Ríos': 'sur', 'Los Lagos': 'sur',
  'Aisén del General Carlos Ibáñez del Campo': 'austral', 'Magallanes y Antártica Chilena': 'austral',
};
// Vedas locales de caza leídas en el Diario Oficial (2026-12-05). Las nacionales de 2023 (aves, gripe aviar) y 2024 (tórtola) vencieron.
const LOCAL_BANS = {
  'Región Metropolitana de Santiago': 'cuenca de la laguna Batuco (Chacabuco, 18.023 ha), caza y captura prohibidas por 30 años, salvo las especies dañinas (Decreto exento 75/2026 de Agricultura, Diario Oficial del 22-7-2026).',
  Atacama: 'desembocadura del río Huasco, prohibición temporal de caza (Decreto exento 163/2025 de Agricultura, Diario Oficial del 25-9-2025; plazo sin leer: consultá al SAG).',
  'La Araucanía': 'lago Budi, prohibición temporal de caza (Decreto exento 46/2023 de Agricultura, Diario Oficial del 5-4-2023; plazo sin leer: consultá al SAG).',
};
const DO = (title, url, date) => ({ title, org: 'Diario Oficial de la República de Chile', url, date, confidence: 'oficial' });
const LOCAL_BAN_SOURCES = {
  'Región Metropolitana de Santiago': [DO('Decreto exento 75/2026 de Agricultura (laguna Batuco)', 'https://www.diariooficial.interior.gob.cl/publicaciones/2026/07/22/44505/01/2838205.pdf', '2026-07-22')],
  Atacama: [DO('Decreto exento 163/2025 de Agricultura (desembocadura del río Huasco)', 'https://www.diariooficial.interior.gob.cl/publicaciones/2025/09/25/44258/01/2699337.pdf', '2025-09-25')],
  'La Araucanía': [DO('Decreto exento 46/2023 de Agricultura (lago Budi)', 'https://www.diariooficial.interior.gob.cl/publicaciones/2023/04/05/43520/01/2295560.pdf', '2023-04-05')],
};
const ZONE_NAME = { norte: 'Zona Norte', centro: 'Zona Centro', sur: 'Zona Sur', austral: 'Zona Austral' };
const AYSEN = 'Aisén del General Carlos Ibáñez del Campo';
const MAGALLANES = 'Magallanes y Antártica Chilena';

// Especies del art. 5 (nombre científico de la tabla → id). El traro es el carancho (Polyborus = Caracara).
const nuevas = new Map(especies.nuevas.map((x) => [x.cientifico.split(' (')[0], x.id_propuesto]));
const compartidas = new Map(especies.compartidas.map((x) => [x.cientifico_catalogo?.split(' (')[0], x.id]));
const idOf = (s) => s.id_catalogo_si_esta ?? nuevas.get(s.cientifico) ?? compartidas.get(s.cientifico);
const SKIP = new Set(['Cairina moschata']);
const PROTECTED_21600 = {
  caiquen: 'Prohibida por ley: la Ley 19.473 (art. 3, reformado por la Ley 21.600 en 2023) no permite cazar especies vulnerables, y el DS 2/2024 del Ministerio del Medio Ambiente la clasifica como Vulnerable. El art. 5 del reglamento todavía le da cupo en la Zona Austral: no se actualizó (lectura propia de las normas, sin un pronunciamiento del SAG).',
  canquen: 'Prohibida por ley: la Ley 19.473 (art. 3, reformado por la Ley 21.600 en 2023) no permite cazar especies casi amenazadas, y el DS 2/2024 del Ministerio del Medio Ambiente la clasifica como Casi amenazada. El art. 5 del reglamento todavía le da cupo en Magallanes: no se actualizó (lectura propia de las normas, sin un pronunciamiento del SAG).',
};

/** «1 junio al 31 julio» → «06-01» y «07-31» (temporada de todos los años). */
const MES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
function season(text) {
  const m = text.match(/(\d+)\s+(\w+)\s+al\s+(\d+)\s+(\w+)/i);
  if (!m) throw new Error(`Temporada que no se entiende: ${text}`);
  const md = (d, mes) => `${String(MES[mes.toLowerCase()]).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { from: md(m[1], m[2]), to: md(m[3], m[4]) };
}

/** Cupo de una especie del art. 5 en una región: número, `Infinity` (sin límite) o 0 (no se caza). */
function bagIn(s, region) {
  const z = ZONE[region];
  let v = s.cuota_por_jornada_y_cazador[z];
  if (v === '0/5') v = region === MAGALLANES ? 5 : 0; // nota 3: 0 en Aysén, 5 en Magallanes
  if (v === 'ilimitado') return Infinity;
  if (typeof v !== 'number') return 0;
  if (s.cientifico === 'Zenaida auriculata') {
    if (z === 'norte' && region !== 'Atacama') return 0; // nota 1: en la Zona Norte, solo en la III Región
    if (region === 'Coquimbo') return 30; // nota 2
  }
  return v;
}

/** Dañinas del art. 6 (todo el año y sin límite) en una región, con su restricción. */
function harmfulIn(region) {
  const out = [];
  for (const s of caza.especies_daninas.especies) {
    const r = s.restriccion_o_region ?? '';
    const ids = s.cientifico.startsWith('Cervidae') ? ['ciervo-colorado', 'ciervo-dama'] : [idOf(s)];
    let note = 'Especie dañina (art. 6): todo el año, en todo el país y sin límite de piezas; siguen valiendo las prohibiciones generales.';
    if (/Juan Fern[aá]ndez/.test(r)) {
      if (region !== 'Valparaíso') continue;
      note = 'Solo en el Archipiélago Juan Fernández (art. 6): todo el año y sin límite de piezas.';
    } else if (/Tierra del Fuego/.test(r)) {
      if (region !== MAGALLANES) continue;
      note = 'Solo en la Isla de Tierra del Fuego (art. 6): todo el año y sin límite de piezas. Para sacar pieles de la isla hace falta guía de tránsito del SAG en Porvenir.';
    } else if (/urbanos/.test(r)) {
      const regions = /IV Coquimbo/.test(r) ? ['Arica y Parinacota', 'Tarapacá', 'Antofagasta', 'Atacama', 'Coquimbo'] : ['Arica y Parinacota', 'Tarapacá', 'Antofagasta'];
      if (!regions.includes(region)) continue;
      note = 'Solo dentro de los límites urbanos de los centros poblados y con autorización previa del SAG (art. 6): todo el año y sin límite de piezas.';
    }
    for (const id of ids) if (id) out.push({ id, note });
  }
  return out;
}

const provinces = limits.regions.map((r) => {
  const zone = ZONE[r.name];
  if (!zone) throw new Error(`Región sin zona del reglamento: ${r.name}`);
  const species = [];
  const protectedSpecies = [];
  for (const s of caza.temporadas_y_cuotas.especies) {
    if (SKIP.has(s.cientifico)) continue;
    const id = idOf(s);
    if (!id) throw new Error(`Sin id: ${s.nombre_comun} (${s.cientifico})`);
    const bag = bagIn(s, r.name);
    if (!bag) continue;
    if (PROTECTED_21600[id]) {
      protectedSpecies.push({ id, note: PROTECTED_21600[id] });
      continue;
    }
    const { from, to } = season(s.temporada);
    species.push({ id, ...(Number.isFinite(bag) ? { bag, note: 'Por jornada y por cazador (art. 5)' } : { note: 'Sin límite de piezas (art. 5)' }), from, to });
  }
  const seen = new Set(species.map((x) => x.id));
  for (const h of harmfulIn(r.name)) {
    const prev = species.find((x) => x.id === h.id);
    // Con cupo en el art. 5 y además dañina en una parte de la región (biguá en zonas urbanas del norte, zorzal en Juan Fernández).
    if (prev) prev.note = `${prev.note}. Además, como especie dañina: ${h.note.charAt(0).toLowerCase()}${h.note.slice(1)}`;
    else if (!seen.has(h.id)) species.push({ id: h.id, note: h.note }), seen.add(h.id);
  }
  const nuble = r.name === 'Ñuble' ? ' El reglamento no nombra la Región de Ñuble (creada en 2018, antes parte del Biobío): va en la Zona Sur, porque la Ley 21.033 (art. 14) manda entender lo que se refiere al Biobío como referido a las dos regiones.' : '';
  const bans = LOCAL_BANS[r.name] ? ` Veda local: ${LOCAL_BANS[r.name]}` : '';
  return {
    name: r.name,
    region: zone,
    status: 'vigente',
    warning: `Norma nacional (Ley 19.473 y su reglamento, DS 5/1998), por zonas: esta región está en la ${ZONE_NAME[zone]}.${nuble} Las tablas de cupos se transcribieron de imágenes del texto oficial y la temporada de cada año puede cambiar por decreto (en 2023 hubo veda de aves por gripe aviar): confirmá con el SAG antes de salir.${bans}`,
    zones: [
      {
        id: `cl-${zone}-${r.name.toLowerCase().normalize('NFD').replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '')}`,
        name: `${r.name}: caza menor y especies dañinas (${ZONE_NAME[zone]})`,
        limits: 'Toda la región, salvo las áreas protegidas y los lugares donde la ley prohíbe cazar (ver «Áreas protegidas»).',
        text: caza.regimen_general.regla_de_las_tres_listas,
        closed: false,
        departments: { total: r.depts.map((d) => d.name), partial: {}, closed: [], rest: null },
        season: { from: '03-01', to: '08-31', note: 'Cada especie tiene su propio período (art. 5); las dañinas, todo el año (art. 6).' },
        species,
      },
    ],
    permit: {
      infoUrl: caza.permiso_de_caza.url,
      where: caza.permiso_de_caza['dónde'],
      prices: caza.permiso_de_caza.tipos.map((t) => ({ type: t.nombre, price: t.costo })),
      priceDate: '2026-12-04',
      requirements: [...caza.permiso_de_caza.tipos.map((t) => `${t.nombre}: ${t.requisitos}`), caza.permiso_de_caza.reglas_del_permiso].filter(Boolean),
    },
    protected: caza.prohibiciones_generales.map((p) => ({ name: p.regla, source: p.articulo })),
    ...(protectedSpecies.length && { protectedSpecies }),
    sources: [
      { title: 'Ley 19.473 de Caza', org: 'Biblioteca del Congreso Nacional de Chile', url: caza._meta.norma_base.url, date: '2026-12-04', confidence: 'oficial' },
      { title: 'Reglamento de la Ley de Caza (DS 5/1998 MINAGRI, con los DS 65/2015 y 6/2015)', org: 'Biblioteca del Congreso Nacional de Chile', url: caza._meta.reglamento.url, date: '2026-12-04', confidence: 'oficial; tablas de los arts. 4 y 5 leídas de imágenes' },
      { title: 'Permiso de caza menor y mayor', org: 'Servicio Agrícola y Ganadero (SAG)', url: caza.permiso_de_caza.url, date: '2026-12-04' },
      ...(protectedSpecies.length ? [{ title: 'Ley 21.600, art. 149 (reforma el art. 3 de la Ley 19.473), y DS 2/2024 del MMA (clasificación del caiquén y el canquén)', org: 'Diario Oficial de la República de Chile', url: 'https://www.diariooficial.interior.gob.cl/', date: '2026-12-05', confidence: 'oficial; la aplicación al art. 5 es lectura propia' }] : []),
      ...(r.name === 'Ñuble' ? [{ title: 'Ley 21.033 (crea la Región de Ñuble), art. 14 (texto de LeyChile publicado por el Ministerio del Interior)', org: 'Ministerio del Interior de Chile', url: 'https://www.interior.gob.cl/transparencia/doc/MarcoNormativoAplicable/200/5636676.pdf', date: '2026-12-05', confidence: 'oficial' }] : []),
      ...(LOCAL_BAN_SOURCES[r.name] ?? []),
    ],
  };
});

// Por especie, lo del país: presencia, nombres en Chile, origen y categoría nacional (RCE).
const CAT = { CR: 'En peligro crítico', EN: 'En peligro', 'EN-R': 'En peligro (rara)', VU: 'Vulnerable', NT: 'Casi amenazada', LC: 'Preocupación menor', DD: 'Datos insuficientes' };
const prohibidas = new Set(caza.especies_prohibidas.verificadas_en_la_imagen.map((x) => x.id_catalogo).filter(Boolean));
const lista = [
  ...especies.compartidas.map((x) => {
    const h = habitatCompartidas.get(x.id);
    return { id: x.id, names: x.nombres_en_chile, origen: x.origen_en_chile, habitat: h?.habitat_distribucion, fuentes: h?.fuentes };
  }),
  ...especies.nuevas.map((x) => {
    const f = fichasNuevas.get(x.id_propuesto);
    return { id: x.id_propuesto, names: f?.otros_nombres ?? [x.nombre_comun_en_chile], origen: f?.origen, habitat: f?.habitat_distribucion };
  }),
];
const species = lista.map(({ id, names, origen, habitat, fuentes }) => {
  const a = amenaza.get(id);
  const cat = a?.categoria_vigente;
  const label = cat ? (CAT[cat] ? `${CAT[cat]} (${cat})` : cat) : undefined;
  const threatened = cat && /^(CR|EN|VU)\b/.test(cat) && !/\b(LC|NT)\b/.test(cat) ? CAT[cat.split(/[\s(]/)[0]] ?? cat : undefined;
  return {
    id,
    ...(presencia.species[id] && Object.keys(presencia.species[id].depts).length && { presence: presencia.species[id].depts }),
    ...(names?.length && { otros_nombres: names }),
    ...(origen && { origen }),
    ...(habitat && { habitat_distribucion: habitat }),
    ...(fuentes?.length && { fuentes: fuentes.map(({ fuente, url, fecha, licencia, confianza }) => ({ fuente, url, fecha, licencia, confianza, uso: 'hábitat en Chile' })) }),
    ...(label && { estado_conservacion: { nacional_chile: `${label}. ${a.fuente_de_categoria ?? 'RCE'}, proceso ${a.proceso_RCE ?? '¿?'}${a.decreto_o_referencia ? `, ${a.decreto_o_referencia}` : ''} (Ministerio del Medio Ambiente).` } }),
    ...(threatened && { threatened }),
    ...((threatened || prohibidas.has(id)) && { protectedOnly: true }),
  };
});

// Toda especie nombrada en una zona tiene que estar en la lista del país (la ficha común puede faltar hasta la etapa 3).
const ids = new Set(species.map((s) => s.id));
for (const p of provinces) for (const z of p.zones) for (const s of [...z.species, ...(p.protectedSpecies ?? [])]) if (!ids.has(s.id)) throw new Error(`${p.name}: ${s.id} no está en la lista de Chile`);
const sinFicha = species.filter((s) => !catalog.has(s.id)).map((s) => s.id);

const pack = {
  version: 2,
  generatedAt: new Date().toISOString().slice(0, 19) + 'Z',
  country: 'CL',
  catalog: 'fauna-especies.json',
  limits: 'limites-CL.json',
  provinces,
  species,
  presenceSource: { name: 'GBIF.org, registros con coordenadas en Chile desde 1990, por provincia', date: presencia.date },
};
writeFileSync(app('fauna-CL.json'), JSON.stringify(pack));
console.log(`fauna-CL.json: ${provinces.length} regiones, ${species.length} especies (${sinFicha.length} sin ficha común todavía), ${Math.round(JSON.stringify(pack).length / 1024)} KB`);
if (sinFicha.length) console.log(`Sin ficha común: ${sinFicha.join(', ')}`);
