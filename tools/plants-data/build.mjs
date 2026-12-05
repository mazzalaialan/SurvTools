/**
 * Plantas silvestres (docs/PLANTAS.md): venenosas, comestibles silvestres y frutales, para identificar. Arma los archivos de datos de la
 * app y copia las fotos. Datos de trabajo en ~/vikarg-fishing-work/plantas/ (especies-*.json, imagenes-*.json, listas/<id>.webp) y los
 * registros de GBIF por departamento en gbif/presencia.json (tools/fauna-data/occurrences.mjs con «Plantae»); los de Chile, en la
 * subcarpeta chile/ (ver más abajo y docs/investigaciones/chile-plantas.md).
 *
 * Uso: node tools/plants-data/build.mjs ~/vikarg-fishing-work/plantas
 *
 * Licencias: textos propios con sus fuentes (Ministerio de Salud, SIB, INTA, universidades y libros de la biblioteca, que se citan sin
 * copiar); fotos de Wikimedia Commons con autor y licencia; registros de GBIF.org solo como cantidades por zona.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { splitSpecies } from '../lib/species-split.mjs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const dir = process.argv[2];
if (!dir || !existsSync(dir)) {
  console.error('Uso: node tools/plants-data/build.mjs <carpeta de plantas>');
  process.exit(1);
}
const out = here('../../app/public/plants/');
mkdirSync(out, { recursive: true });

/** Campos de texto de cada ficha, en el orden en que se muestran (los que no tiene una ficha se omiten). La app los vuelve a poner en
 * este orden al unir el catálogo con el país (FIELD_ORDER en app/src/modules/plants/plants.ts). */
const FIELDS = ['como_reconocerla', 'partes_toxicas', 'sintomas', 'que_hacer', 'toxica_para_animales', 'partes_comestibles', 'como_se_come', 'precaucion', 'habitat_distribucion', 'temporada', 'en_supervivencia'];
/**
 * Campos que dependen del país y van en su paquete, no en el catálogo común (docs/investigaciones/chile-plantas.md): qué hacer (lleva el
 * teléfono de toxicología del país), dónde crece, cuándo, y las provincias o regiones del Catálogo del Cono Sur.
 */
const COUNTRY_FIELDS = ['que_hacer', 'habitat_distribucion', 'temporada', 'provincias'];
/** Fuentes del país: el centro de toxicología (su teléfono va en «qué hacer») y el Catálogo del Cono Sur (las provincias). */
const isCountrySource = (s) => /Posadas|Centro Nacional de Intoxicaciones|CITUC|Salud Responde|Darwinion|Cono Sur/.test(`${s.org ?? ''} ${s.title ?? ''}`);
/** Autor de la foto, limpio: sin enlaces ni mails (regla del proyecto). */
const cleanAuthor = (x) =>
  String(x ?? '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s*(I.d |I would|appreciate|please|mail me|e-?mail)[\s\S]*$/i, '')
    .replace(/\S+@\S+/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'Wikimedia Commons';

/** Fichas de una carpeta, las venenosas primero: si una especie está en dos listas (el tasi), gana la de venenosa (lo más prudente). */
const filesOf = (d) =>
  readdirSync(d)
    .filter((f) => /^especies-.*\.json$/.test(f) && f !== 'especies-ar.json')
    .sort((a, b) => (b.includes('venenosas') ? 1 : 0) - (a.includes('venenosas') ? 1 : 0));
const creditsOf = (d) => Object.assign({}, ...readdirSync(d).filter((f) => /^imagenes-.*\.json$/.test(f)).map((f) => read(join(d, f))));
const txt = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.join(' ') : v && typeof v === 'object' ? Object.values(v).filter((x) => typeof x === 'string').join(' ') : '');
/** Una fuente con licencia no comercial (NC) queda marcada: la app la oculta en una copia paga (regla de licencias, CLAUDE.md). */
const source = (s) => ({
  org: s.organismo,
  title: s.titulo,
  url: /^https?:/.test(s.url ?? '') ? s.url : undefined,
  date: s.fecha,
  ...(/\bNC\b|-NC/.test(s.licencia ?? '') && { license: s.licencia, nonCommercial: true }),
});
const akaOf = (v) => (Array.isArray(v) ? (v.length ? v : undefined) : v ? String(v).split(/[,;]\s*/) : undefined);
/** Fuente del Catálogo del Cono Sur de una especie (uso no comercial: la app la oculta en una copia paga). */
const darwinion = (cs) =>
  (cs?.fuentes ?? []).filter((s) => /Darwinion|Cono Sur/.test(s.organismo ?? '')).map((s) => ({ ...source(s), license: 'CC BY-NC-SA 4.0', nonCommercial: true }));

const PARTS = ['fruto', 'flor', 'hojas'];
function extras(base, extra, id) {
  const list = (extra[id] ?? [])
    .filter((x) => PARTS.includes(x.parte) && existsSync(join(base, x.file)))
    .sort((a, b) => PARTS.indexOf(a.parte) - PARTS.indexOf(b.parte))
    .map((x) => {
      const name = x.file.split('/').pop();
      copyFileSync(join(base, x.file), join(out, name));
      return { image: name, part: { fruto: 'fruit', flor: 'flower', hojas: 'leaves' }[x.parte], credit: { author: cleanAuthor(x.credit), license: x.license, url: x.url } };
    });
  return list.length ? list : undefined;
}

/**
 * Fichas completas de una carpeta (Argentina, o las especies nuevas de otro país en la suya), con las fotos copiadas a la app y lo del
 * país (presencia, provincias del Cono Sur) adentro; después `split` las parte en catálogo común y paquete del país.
 */
function fichas(base, seen) {
  const credits = creditsOf(base);
  const extra = existsSync(join(base, 'imagenes-extra.json')) ? read(join(base, 'imagenes-extra.json')) : {};
  const presence = existsSync(join(base, 'gbif', 'presencia.json')) ? read(join(base, 'gbif', 'presencia.json')) : null;
  // Provincias o regiones del Catálogo de las Plantas Vasculares del Cono Sur (Darwinion, CC BY-NC-SA 4.0; uso aceptado por el dueño el
  // 2026-11-29): van en un campo aparte marcado no comercial, que la app oculta en una copia paga (COMMERCIAL_BUILD).
  const conoSur = existsSync(join(base, 'distribucion-cono-sur.json')) ? read(join(base, 'distribucion-cono-sur.json')) : {};
  const list = [];
  for (const f of filesOf(base)) {
    for (const sp of read(join(base, f)).especies ?? []) {
      if (seen.has(sp.id)) continue; // una especie en dos listas (p. ej. el tasi): queda la primera
      seen.add(sp.id);
      let image;
      if (existsSync(join(base, 'listas', `${sp.id}.webp`))) {
        copyFileSync(join(base, 'listas', `${sp.id}.webp`), join(out, `${sp.id}.webp`));
        image = `${sp.id}.webp`;
      }
      let c = credits[sp.id];
      let images = extras(base, extra, sp.id);
      // Sin foto principal propia (p. ej. el tasi comestible, que compartía id con el venenoso): la primera foto extra pasa a ser la principal.
      if (!image && images?.length) {
        const [first, ...rest] = images;
        image = first.image;
        c = { credit: first.credit.author, license: first.credit.license, url: first.credit.url };
        images = rest.length ? rest : undefined;
      }
      const cs = conoSur[sp.id];
      list.push({
        id: sp.id,
        group: sp.grupo === 'venenosa' ? 'poison' : sp.grupo === 'frutal' ? 'fruit' : 'edible',
        // La marca «(sin confirmar)» del nombre en inglés o portugués no va al título (quedaba en castellano dentro del nombre).
        name: Object.fromEntries(Object.entries(sp.nombre ?? {}).map(([k, v]) => [k, k === 'es' ? v : String(v).replace(/\s*\((sin confirmar|orientativo)[^)]*\)/gi, '').trim()])),
        aka: akaOf(sp.otros_nombres),
        scientific: sp.cientifico,
        family: sp.familia,
        origin: sp.origen,
        fields: [...FIELDS.map((k) => [k, txt(sp[k])]), ...(cs?.distribucion ? [['provincias', cs.distribucion]] : [])].filter(([, v]) => v),
        nonCommercialFields: cs?.distribucion ? ['provincias'] : undefined,
        sources: [...(sp.fuentes ?? []).map(source), ...darwinion(cs)],
        confidence: typeof sp.confianza === 'string' ? sp.confianza : undefined,
        image,
        imageCredit: c ? { author: cleanAuthor(c.credit), license: c.license, url: c.url } : undefined,
        // Fotos extra (fruto, flor, hojas) para el deslizador de la ficha y la pantalla grande.
        images,
        presence: presence?.species?.[sp.id]?.depts,
      });
    }
  }
  return { list, presence };
}

/** Parte fichas completas en catálogo común y paquete del país (los campos y las fuentes del país van al paquete). */
function split(list) {
  const { catalog, local } = splitSpecies(list, { country: ['aka', 'origin', 'nonCommercialFields', 'presence'], fieldKeys: { fields: COUNTRY_FIELDS } });
  catalog.forEach((c, i) => {
    const mine = c.sources.filter(isCountrySource);
    c.sources = c.sources.filter((s) => !isCountrySource(s));
    if (mine.length) local[i].sources = mine;
  });
  return { catalog, local };
}

const seen = new Set();
const ar = fichas(dir, seen);
const arSplit = split(ar.list);
const catalog = [...arSplit.catalog];
const packs = { AR: { local: arSplit.local, presence: ar.presence } };

/**
 * Chile (docs/investigaciones/chile-plantas.md), en `<carpeta>/chile/`:
 * - `especies.json` (prepare-cl.mjs): las especies compartidas con Argentina que están en Chile y las nuevas;
 * - fichas completas de las nuevas (`especies-*.json`, fotos en `listas/` e `imagenes-*.json`), como las de Argentina;
 * - `textos.json` (textos-cl.mjs): por id, lo de Chile de cada compartida (`que_hacer`, `habitat_distribucion`, `temporada`,
 *   `otros_nombres`, `origen` y sus `fuentes`; `precaucion` o `como_reconocerla` de Chile reemplazan a los comunes);
 * - `gbif/presencia.json` y `distribucion-cono-sur.json`, como en Argentina.
 * Una especie de la lista que todavía no tiene ficha común queda fuera del paquete (y se avisa).
 */
const cl = join(dir, 'chile');
if (existsSync(join(cl, 'especies.json'))) {
  const lista = read(join(cl, 'especies.json'));
  const nuevas = split(fichas(cl, seen).list);
  catalog.push(...nuevas.catalog);
  const textos = existsSync(join(cl, 'textos.json')) ? read(join(cl, 'textos.json')) : {};
  const conoSur = existsSync(join(cl, 'distribucion-cono-sur.json')) ? read(join(cl, 'distribucion-cono-sur.json')) : {};
  const presence = read(join(cl, 'gbif', 'presencia.json'));
  const ids = new Set(catalog.map((s) => s.id));
  const nuevasById = new Map(nuevas.local.map((s) => [s.id, s]));
  const local = [];
  const missing = [];
  for (const id of [...lista.compartidas.map((x) => x.id), ...lista.nuevas.map((x) => x.id_propuesto)]) {
    if (!ids.has(id)) {
      missing.push(id);
      continue;
    }
    if (nuevasById.has(id)) {
      local.push(nuevasById.get(id));
      continue;
    }
    const t = textos[id] ?? {};
    const cs = conoSur[id];
    // `precaucion` o `como_reconocerla` de Chile, si los hay, reemplazan a los comunes al unir (el pehuén: la norma de Chile, no la de Neuquén).
    const fields = [...['como_reconocerla', 'que_hacer', 'precaucion', 'habitat_distribucion', 'temporada'].map((k) => [k, txt(t[k])]), ...(cs?.distribucion ? [['provincias', cs.distribucion]] : [])].filter(([, v]) => v);
    const sources = [...(t.fuentes ?? []).map(source), ...darwinion(cs)];
    const depts = presence.species?.[id]?.depts;
    local.push({
      id,
      ...(akaOf(t.otros_nombres) && { aka: akaOf(t.otros_nombres) }),
      ...(t.origen && { origin: t.origen }),
      ...(fields.length && { fields }),
      ...(cs?.distribucion && { nonCommercialFields: ['provincias'] }),
      ...(sources.length && { sources }),
      ...(depts && Object.keys(depts).length && { presence: depts }),
    });
  }
  packs.CL = { local, presence };
  if (missing.length) console.log(`Chile: ${missing.length} sin ficha común todavía (quedan fuera del paquete): ${missing.join(', ')}`);
}

// Paquete aparte (como Fauna y Pesca): se baja desde Ajustes → País o desde la sección. Va en dos archivos (especies compartidas entre
// países, docs/investigaciones/cobertura-por-pais.md §4): el catálogo común (`plants-especies.json`: ficha, fotos, traducciones) y el
// paquete de cada país (`plants-<PAÍS>.json`: qué plantas, dónde se las vio, nombres locales, origen en el país, qué hacer ante una
// intoxicación, hábitat, temporada y las provincias del Catálogo del Cono Sur, que es de uso no comercial). La app los une
// (app/src/modules/plants/plants.ts).
const date = new Date().toISOString().slice(0, 10);
const generatedAt = new Date().toISOString().slice(0, 19) + 'Z';
const outs = [
  ['plants-especies.json', { version: 1, generatedAt, date, species: catalog }],
  ...Object.entries(packs).map(([cc, p]) => [
    `plants-${cc}.json`,
    { version: 2, generatedAt, date, country: cc, catalog: 'plants-especies.json', presenceSource: p.presence ? { name: p.presence.source, date: p.presence.date } : undefined, species: p.local },
  ]),
];
for (const [name, data] of outs) {
  writeFileSync(here(`../../app/public/data/${name}`), JSON.stringify(data));
  console.log(`${name}: ${Math.round(JSON.stringify(data).length / 1024)} KB, ${data.species.length} plantas`);
}
const by = (g) => catalog.filter((s) => s.group === g).length;
console.log(`Catálogo: ${catalog.length} plantas (venenosas ${by('poison')}, comestibles ${by('edible')}, frutales ${by('fruit')})`);
