/**
 * Hongos (docs/HONGOS.md): mortales, tóxicos y comestibles de Argentina, para reconocerlos (nunca para comerlos por una foto). Arma el
 * paquete aparte app/public/data/fungi-AR.json (se baja junto con las plantas silvestres, botón de la hoja en Ajustes → País) y copia las
 * fotos a app/public/fungi/. Datos de trabajo en ~/vikarg-fishing-work/hongos/ (especies-*.json, imagenes-*.json, listas/<id>.webp,
 * generalidades.json) y los registros de GBIF por departamento en gbif/presencia.json
 * (`node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/hongos Fungi`).
 *
 * Chile (docs/investigaciones/chile-hongos.md) está en la subcarpeta chile/: ver más abajo.
 *
 * Uso: node tools/fungi-data/build.mjs ~/vikarg-fishing-work/hongos
 *
 * Licencias: textos propios con sus fuentes (Ministerio de Salud, CIEFAP, INTA, CONICET, universidades), que se citan sin copiar;
 * fotos de Wikimedia Commons o iNaturalist (CC0, dominio público, CC BY o CC BY-SA) con autor y licencia; registros de GBIF.org solo
 * como cantidades por zona.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { splitSpecies } from '../lib/species-split.mjs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const dir = process.argv[2];
if (!dir || !existsSync(dir)) {
  console.error('Uso: node tools/fungi-data/build.mjs <carpeta de hongos>');
  process.exit(1);
}
// Los tóxicos primero (en fichas()): si una especie está en las dos listas, gana la ficha de tóxico (lo más prudente).
const presence = existsSync(join(dir, 'gbif', 'presencia.json')) ? read(join(dir, 'gbif', 'presencia.json')) : null;
const general = existsSync(join(dir, 'generalidades.json')) ? read(join(dir, 'generalidades.json')) : null;
// Traducciones de los textos (inglés y portugués): automáticas, pendientes de revisión por una persona (la app lo avisa).
const translationsOf = (d) => Object.fromEntries(['en', 'pt'].map((l) => [l, existsSync(join(d, `traduccion-${l}.json`)) ? read(join(d, `traduccion-${l}.json`)) : null]));
const translations = translationsOf(dir);
const out = here('../../app/public/fungi/');
mkdirSync(out, { recursive: true });

/** Campos de cada ficha, en el orden en que se muestran (los que no tiene una ficha se omiten). */
export const FIELDS = [
  'como_reconocerlo',
  'se_confunde_con',
  'sindrome',
  'latencia',
  'sintomas',
  'que_hacer',
  'toxico_para_animales',
  'como_se_come',
  'precaucion',
  'donde_crece',
  'distribucion',
  'temporada',
  'normas',
  'en_supervivencia',
];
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
/** Un campo puede venir como texto, lista u objeto (según el investigador): queda en texto. */
const txt = (v) =>
  typeof v === 'string'
    ? v
    : Array.isArray(v)
      ? v.map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' ? Object.values(x).filter((y) => typeof y === 'string').join(': ') : '')).filter(Boolean).join(' ')
      : v && typeof v === 'object'
        ? Object.values(v).filter((x) => typeof x === 'string').join(' ')
        : '';
const confidence = (c) => (typeof c === 'string' ? c : c && typeof c === 'object' ? Object.entries(c).map(([k, v]) => `${k}: ${v}`).join(' · ') : undefined);
const GROUP = { mortal: 'deadly', toxico: 'toxic', tóxico: 'toxic', comestible: 'edible' };
/** Una fuente con licencia no comercial (NC, como INFOR/FAO) queda marcada: una copia paga la apaga (regla de licencias, CLAUDE.md). */
const sources = (list) =>
  (list ?? []).map((s) => ({
    org: s.organismo,
    title: s.titulo,
    url: /^https?:/.test(s.url ?? '') ? s.url : undefined,
    date: s.fecha,
    license: s.licencia,
    // Solo las licencias NC de la fuente misma; GBIF («cada registro trae su licencia: CC0, CC BY o CC BY-NC») usa solo cantidades.
    ...(/^\s*CC BY-NC/i.test(s.licencia ?? '') && { nonCommercial: true }),
  }));

const seen = new Set();
/** Fichas completas de una carpeta (Argentina, o las nuevas de un país en su subcarpeta), con fotos, traducciones y presencia. */
function fichas(d, presence, translations) {
const files = readdirSync(d)
  .filter((f) => /^especies-.*\.json$/.test(f))
  .sort((a, b) => (b.includes('toxic') ? 1 : 0) - (a.includes('toxic') ? 1 : 0));
const credits = Object.assign({}, ...readdirSync(d).filter((f) => /^imagenes-.*\.json$/.test(f)).map((f) => read(join(d, f))));
const species = [];
for (const f of files) {
  for (const sp of read(join(d, f)).especies ?? []) {
    if (seen.has(sp.id)) continue;
    const group = GROUP[String(sp.grupo ?? '').toLowerCase()];
    if (!group) {
      console.warn(`  ${sp.id}: grupo desconocido «${sp.grupo}», se omite`);
      continue;
    }
    seen.add(sp.id);
    const c = credits[sp.id];
    let image;
    // Una foto sin crédito (autor y licencia) no entra: no se puede mostrar sin atribución.
    if (existsSync(join(d, 'listas', `${sp.id}.webp`)) && c?.license) {
      copyFileSync(join(d, 'listas', `${sp.id}.webp`), join(out, `${sp.id}.webp`));
      image = `${sp.id}.webp`;
    } else if (existsSync(join(d, 'listas', `${sp.id}.webp`))) console.warn(`  ${sp.id}: foto sin crédito, no se usa`);
    species.push({
      id: sp.id,
      group,
      // Los investigadores marcan «(sin confirmar)» en el nombre en inglés o portugués: en la app iba pegado al título, en castellano.
      name: Object.fromEntries(Object.entries(sp.nombre ?? {}).map(([k, v]) => [k, k === 'es' ? v : String(v).replace(/\s*\((sin confirmar|orientativo)[^)]*\)/gi, '').trim()])),
      aka: Array.isArray(sp.otros_nombres) ? (sp.otros_nombres.length ? sp.otros_nombres : undefined) : sp.otros_nombres ? String(sp.otros_nombres).split(/[,;]\s*/) : undefined,
      scientific: sp.cientifico,
      family: sp.familia,
      origin: sp.origen,
      fields: FIELDS.map((k) => [k, txt(sp[k])]).filter(([, v]) => v),
      sources: sources(sp.fuentes),
      confidence: confidence(sp.confianza),
      image,
      imageCredit: c ? { author: cleanAuthor(c.credit), license: c.license, url: c.url } : undefined,
      presence: presence?.species?.[sp.id]?.depts,
      i18n: Object.fromEntries(
        Object.entries(translations)
          .filter(([, tr]) => tr?.species?.[sp.id])
          .map(([l, tr]) => [l, { fields: tr.species[sp.id].fields ?? {}, origin: tr.species[sp.id].origin ?? null }]),
      ),
    });
  }
}
return species;
}
/**
 * Campos que dependen del país y van en su paquete, no en el catálogo común (docs/investigaciones/chile-hongos.md): qué hacer (lleva el
 * teléfono de toxicología del país), en qué provincias o regiones está, cuándo sale y las normas. Sus traducciones van con ellos.
 */
export const COUNTRY_FIELDS = ['que_hacer', 'distribucion', 'temporada', 'normas'];
/** Fuentes del país: el centro de toxicología, cuyo teléfono va en «qué hacer». */
const isCountrySource = (s) => /Posadas|Centro Nacional de Intoxicaciones|CITUC|Salud Responde/.test(`${s.org ?? ''} ${s.title ?? ''}`);

/** Parte fichas completas en catálogo común y paquete del país: campos, traducciones de esos campos y fuentes del país van al paquete. */
function split(list) {
  const { catalog, local } = splitSpecies(list, { country: ['aka', 'origin', 'presence'], fieldKeys: { fields: COUNTRY_FIELDS } });
  catalog.forEach((c, i) => {
    const mine = c.sources.filter(isCountrySource);
    c.sources = c.sources.filter((s) => !isCountrySource(s));
    if (mine.length) local[i].sources = mine;
    const tr = {};
    for (const [l, v] of Object.entries(c.i18n ?? {})) {
      // El origen también es del país («introducida en Chile»): su traducción va con él.
      const own = Object.fromEntries(Object.entries(v.fields ?? {}).filter(([k]) => COUNTRY_FIELDS.includes(k)));
      if (Object.keys(own).length || v.origin) tr[l] = { fields: own, ...(v.origin && { origin: v.origin }) };
      v.fields = Object.fromEntries(Object.entries(v.fields ?? {}).filter(([k]) => !COUNTRY_FIELDS.includes(k)));
      delete v.origin;
    }
    if (Object.keys(tr).length) local[i].i18n = tr;
  });
  return { catalog, local };
}
// Los puntos marcados «(para el equipo)» son notas internas de los investigadores: no van a la app.
const generalOf = (g) => (g?.puntos ?? []).filter((p) => !/para el equipo/i.test(p.tema ?? '')).map((p) => ({ topic: p.tema, text: txt(p.texto), sources: sources(p.fuentes) })).filter((p) => p.text);
/** Los puntos generales traducidos, en el mismo orden (solo si coinciden en cantidad: si no, se muestra el castellano). */
const generalI18nOf = (tr, points) =>
  Object.fromEntries(
    Object.entries(tr)
      .filter(([, t]) => Array.isArray(t?.general) && t.general.length === points.length)
      .map(([l, t]) => [l, t.general.map((g) => ({ topic: g.topic, text: g.text }))]),
  );

const ar = split(fichas(dir, presence, translations));
const catalog = [...ar.catalog];
const arGeneral = generalOf(general);
const packs = { AR: { local: ar.local, presence, general: arGeneral, generalI18n: generalI18nOf(translations, arGeneral) } };

/**
 * Chile (docs/investigaciones/chile-hongos.md), en `<carpeta>/chile/`:
 * - `especies.json` (prepare-cl.mjs): las compartidas con Argentina que están en Chile y las nuevas;
 * - fichas completas de las nuevas (`especies-*.json`, fotos en `listas/` e `imagenes-*.json`), como las de Argentina;
 * - `textos.json`: por id, lo de Chile de cada compartida (los campos de COUNTRY_FIELDS, `otros_nombres`, `origen`, `fuentes`, y
 *   `nombre`/`cientifico` cuando en Chile se la conoce con otro nombre; `donde_crece`, `precaucion` o `en_supervivencia` de Chile
 *   reemplazan a los comunes);
 * - `generalidades.json` (los temas generales con el CITUC) y `gbif/presencia.json`, como en Argentina.
 * Una especie de la lista que todavía no tiene ficha común queda fuera del paquete (y se avisa).
 */
const cl = join(dir, 'chile');
if (existsSync(join(cl, 'especies.json'))) {
  const lista = read(join(cl, 'especies.json'));
  const clPresence = read(join(cl, 'gbif', 'presencia.json'));
  const nuevas = split(fichas(cl, clPresence, translationsOf(cl)));
  catalog.push(...nuevas.catalog);
  const textos = existsSync(join(cl, 'textos.json')) ? read(join(cl, 'textos.json')) : {};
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
    const fields = [...COUNTRY_FIELDS, 'donde_crece', 'precaucion', 'en_supervivencia'].map((k) => [k, txt(t[k])]).filter(([, v]) => v);
    const aka = Array.isArray(t.otros_nombres) ? t.otros_nombres : t.otros_nombres ? String(t.otros_nombres).split(/[,;]\s*/) : [];
    const depts = clPresence.species?.[id]?.depts;
    local.push({
      id,
      ...(t.nombre && { name: t.nombre }),
      ...(t.cientifico && { scientific: t.cientifico }),
      ...(aka.length && { aka }),
      ...(t.origen && { origin: t.origen }),
      ...(fields.length && { fields }),
      ...(t.fuentes?.length && { sources: sources(t.fuentes) }),
      ...(depts && Object.keys(depts).length && { presence: depts }),
    });
  }
  const clGeneral = existsSync(join(cl, 'generalidades.json')) ? generalOf(read(join(cl, 'generalidades.json'))) : [];
  packs.CL = { local, presence: clPresence, general: clGeneral, generalI18n: generalI18nOf(translationsOf(cl), clGeneral) };
  if (missing.length) console.log(`Chile: ${missing.length} sin ficha común todavía (quedan fuera del paquete): ${missing.join(', ')}`);
}

// Paquete aparte: se baja junto con las plantas silvestres (Ajustes → País, botón de la hoja). Va en dos archivos (especies compartidas
// entre países, docs/investigaciones/cobertura-por-pais.md §4): el catálogo común (`fungi-especies.json`: ficha, foto, traducciones) y el
// paquete de cada país (`fungi-<PAÍS>.json`: qué hongos, dónde se los vio, nombres locales, origen, qué hacer, distribución, temporada,
// normas y los puntos generales, que traen los teléfonos del país). La app los une (mergeFungi, app/src/modules/fungi/fungi.ts).
const date = new Date().toISOString().slice(0, 10);
const generatedAt = new Date().toISOString().slice(0, 19) + 'Z';
writeFileSync(here('../../app/public/data/fungi-especies.json'), JSON.stringify({ version: 1, generatedAt, date, species: catalog }));
for (const [cc, p] of Object.entries(packs)) {
  const data = {
    version: 2,
    generatedAt,
    date,
    country: cc,
    catalog: 'fungi-especies.json',
    presenceSource: p.presence ? { name: p.presence.source, date: p.presence.date } : undefined,
    general: p.general,
    generalI18n: p.generalI18n,
    species: p.local,
  };
  writeFileSync(here(`../../app/public/data/fungi-${cc}.json`), JSON.stringify(data));
  console.log(`fungi-${cc}.json: ${Math.round(JSON.stringify(data).length / 1024)} KB, ${data.species.length} hongos, ${data.general.length} puntos generales`);
}
const by = (g) => catalog.filter((s) => s.group === g).length;
const photos = catalog.filter((s) => s.image).length;
console.log(`Catálogo: ${catalog.length} hongos (mortales ${by('deadly')}, tóxicos ${by('toxic')}, comestibles ${by('edible')}; ${photos} con foto)`);
