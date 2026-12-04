/**
 * Hongos (docs/HONGOS.md): mortales, tóxicos y comestibles de Argentina, para reconocerlos (nunca para comerlos por una foto). Arma el
 * paquete aparte app/public/data/fungi-AR.json (se baja junto con las plantas silvestres, botón de la hoja en Ajustes → País) y copia las
 * fotos a app/public/fungi/. Datos de trabajo en ~/vikarg-fishing-work/hongos/ (especies-*.json, imagenes-*.json, listas/<id>.webp,
 * generalidades.json) y los registros de GBIF por departamento en gbif/presencia.json
 * (`node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/hongos Fungi`).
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
// Los tóxicos primero: si una especie está en las dos listas, gana la ficha de tóxico (lo más prudente).
const files = readdirSync(dir)
  .filter((f) => /^especies-.*\.json$/.test(f))
  .sort((a, b) => (b.includes('toxic') ? 1 : 0) - (a.includes('toxic') ? 1 : 0));
const credits = Object.assign({}, ...readdirSync(dir).filter((f) => /^imagenes-.*\.json$/.test(f)).map((f) => read(join(dir, f))));
const presence = existsSync(join(dir, 'gbif', 'presencia.json')) ? read(join(dir, 'gbif', 'presencia.json')) : null;
const general = existsSync(join(dir, 'generalidades.json')) ? read(join(dir, 'generalidades.json')) : null;
// Traducciones de los textos (inglés y portugués): automáticas, pendientes de revisión por una persona (la app lo avisa).
const translations = Object.fromEntries(['en', 'pt'].map((l) => [l, existsSync(join(dir, `traduccion-${l}.json`)) ? read(join(dir, `traduccion-${l}.json`)) : null]));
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
const sources = (list) => (list ?? []).map((s) => ({ org: s.organismo, title: s.titulo, url: /^https?:/.test(s.url ?? '') ? s.url : undefined, date: s.fecha, license: s.licencia }));

const seen = new Set();
const species = [];
for (const f of files) {
  for (const sp of read(join(dir, f)).especies ?? []) {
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
    if (existsSync(join(dir, 'listas', `${sp.id}.webp`)) && c?.license) {
      copyFileSync(join(dir, 'listas', `${sp.id}.webp`), join(out, `${sp.id}.webp`));
      image = `${sp.id}.webp`;
    } else if (existsSync(join(dir, 'listas', `${sp.id}.webp`))) console.warn(`  ${sp.id}: foto sin crédito, no se usa`);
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
// Los puntos marcados «(para el equipo)» son notas internas de los investigadores: no van a la app.
const generalPoints = (general?.puntos ?? []).filter((p) => !/para el equipo/i.test(p.tema ?? '')).map((p) => ({ topic: p.tema, text: txt(p.texto), sources: sources(p.fuentes) })).filter((p) => p.text);
// Paquete aparte: se baja junto con las plantas silvestres (Ajustes → País, botón de la hoja). Va en dos archivos (especies compartidas
// entre países, docs/investigaciones/cobertura-por-pais.md §4): el catálogo común (`fungi-especies.json`: ficha, foto, traducciones) y el
// paquete del país (`fungi-AR.json`: qué hongos, dónde se los vio, nombres locales, origen en el país y los puntos generales, que traen
// los teléfonos del país). La app los une (app/src/modules/fungi/fungi.ts).
const date = new Date().toISOString().slice(0, 10);
const generatedAt = new Date().toISOString().slice(0, 19) + 'Z';
const { catalog, local } = splitSpecies(species, { country: ['aka', 'origin', 'presence'] });
const file = here('../../app/public/data/fungi-AR.json');
writeFileSync(here('../../app/public/data/fungi-especies.json'), JSON.stringify({ version: 1, generatedAt, date, species: catalog }));
writeFileSync(
  file,
  JSON.stringify({
    version: 2,
    generatedAt,
    date,
    country: 'AR',
    catalog: 'fungi-especies.json',
    presenceSource: presence ? { name: presence.source, date: presence.date } : undefined,
    general: generalPoints,
    // Los puntos generales traducidos, en el mismo orden (solo si coinciden en cantidad: si no, se muestra el castellano).
    generalI18n: Object.fromEntries(
      Object.entries(translations)
        .filter(([, tr]) => Array.isArray(tr?.general) && tr.general.length === generalPoints.length)
        .map(([l, tr]) => [l, tr.general.map((g) => ({ topic: g.topic, text: g.text }))]),
    ),
    species: local,
  }),
);
const by = (g) => species.filter((s) => s.group === g).length;
const photos = species.filter((s) => s.image).length;
console.log(`${species.length} hongos (mortales ${by('deadly')}, tóxicos ${by('toxic')}, comestibles ${by('edible')}; ${photos} con foto; ${generalPoints.length} puntos generales) → ${file} (${Math.round(readFileSync(file).length / 1024)} KB)`);
