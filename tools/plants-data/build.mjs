/**
 * Plantas silvestres (docs/PLANTAS.md): venenosas, comestibles silvestres y frutales, para identificar. Arma el archivo que va dentro
 * de la app (anda sin descargar nada) y copia las fotos. Datos de trabajo en ~/vikarg-fishing-work/plantas/ (especies-*.json,
 * imagenes-*.json, listas/<id>.webp) y los registros de GBIF por departamento en gbif/presencia.json (tools/fauna-data/occurrences.mjs
 * con «Plantae»).
 *
 * Uso: node tools/plants-data/build.mjs ~/vikarg-fishing-work/plantas
 *
 * Licencias: textos propios con sus fuentes (Ministerio de Salud, SIB, INTA, universidades y libros de la biblioteca, que se citan sin
 * copiar); fotos de Wikimedia Commons con autor y licencia; registros de GBIF.org solo como cantidades por zona.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const dir = process.argv[2];
if (!dir || !existsSync(dir)) {
  console.error('Uso: node tools/plants-data/build.mjs <carpeta de plantas>');
  process.exit(1);
}
// Las venenosas primero: si una especie está en dos listas (el tasi), gana la ficha de venenosa (lo más prudente).
const files = readdirSync(dir).filter((f) => /^especies-.*\.json$/.test(f)).sort((a, b) => (b.includes('venenosas') ? 1 : 0) - (a.includes('venenosas') ? 1 : 0));
const credits = Object.assign({}, ...readdirSync(dir).filter((f) => /^imagenes-.*\.json$/.test(f)).map((f) => read(join(dir, f))));
const presence = existsSync(join(dir, 'gbif', 'presencia.json')) ? read(join(dir, 'gbif', 'presencia.json')) : null;
const out = here('../../app/public/plants/');
mkdirSync(out, { recursive: true });

/** Campos de texto de cada ficha, en el orden en que se muestran (los que no tiene una ficha se omiten). */
const FIELDS = ['como_reconocerla', 'partes_toxicas', 'sintomas', 'que_hacer', 'toxica_para_animales', 'partes_comestibles', 'como_se_come', 'precaucion', 'habitat_distribucion', 'temporada', 'en_supervivencia'];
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

const extra = existsSync(join(dir, 'imagenes-extra.json')) ? read(join(dir, 'imagenes-extra.json')) : {};
// Provincias del Catálogo de las Plantas Vasculares del Cono Sur (Darwinion, CC BY-NC-SA 4.0; uso aceptado por el dueño el 2026-11-29):
// van en un campo aparte marcado no comercial, que la app oculta en una copia paga (COMMERCIAL_BUILD).
const conoSur = existsSync(join(dir, 'distribucion-cono-sur.json')) ? read(join(dir, 'distribucion-cono-sur.json')) : {};
const PARTS = ['fruto', 'flor', 'hojas'];
function extras(id) {
  const list = (extra[id] ?? [])
    .filter((x) => PARTS.includes(x.parte) && existsSync(join(dir, x.file)))
    .sort((a, b) => PARTS.indexOf(a.parte) - PARTS.indexOf(b.parte))
    .map((x) => {
      const name = x.file.split('/').pop();
      copyFileSync(join(dir, x.file), join(out, name));
      return { image: name, part: { fruto: 'fruit', flor: 'flower', hojas: 'leaves' }[x.parte], credit: { author: cleanAuthor(x.credit), license: x.license, url: x.url } };
    });
  return list.length ? list : undefined;
}

const seen = new Set();
const species = [];
for (const f of files) {
  for (const sp of read(join(dir, f)).especies ?? []) {
    if (seen.has(sp.id)) continue; // una especie en dos listas (p. ej. el tasi): queda la primera
    seen.add(sp.id);
    let image;
    if (existsSync(join(dir, 'listas', `${sp.id}.webp`))) {
      copyFileSync(join(dir, 'listas', `${sp.id}.webp`), join(out, `${sp.id}.webp`));
      image = `${sp.id}.webp`;
    }
    let c = credits[sp.id];
    let images = extras(sp.id);
    // Sin foto principal propia (p. ej. el tasi comestible, que compartía id con el venenoso): la primera foto extra pasa a ser la principal.
    if (!image && images?.length) {
      const [first, ...rest] = images;
      image = first.image;
      c = { credit: first.credit.author, license: first.credit.license, url: first.credit.url };
      images = rest.length ? rest : undefined;
    }
    const txt = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.join(' ') : v && typeof v === 'object' ? Object.values(v).filter((x) => typeof x === 'string').join(' ') : '');
    species.push({
      id: sp.id,
      group: sp.grupo === 'venenosa' ? 'poison' : sp.grupo === 'frutal' ? 'fruit' : 'edible',
      // La marca «(sin confirmar)» del nombre en inglés o portugués no va al título (quedaba en castellano dentro del nombre).
      name: Object.fromEntries(Object.entries(sp.nombre ?? {}).map(([k, v]) => [k, k === 'es' ? v : String(v).replace(/\s*\((sin confirmar|orientativo)[^)]*\)/gi, '').trim()])),
      aka: Array.isArray(sp.otros_nombres) ? (sp.otros_nombres.length ? sp.otros_nombres : undefined) : sp.otros_nombres ? String(sp.otros_nombres).split(/[,;]\s*/) : undefined,
      scientific: sp.cientifico,
      family: sp.familia,
      origin: sp.origen,
      fields: [...FIELDS.map((k) => [k, txt(sp[k])]), ...(conoSur[sp.id]?.distribucion ? [['provincias', conoSur[sp.id].distribucion]] : [])].filter(([, v]) => v),
      nonCommercialFields: conoSur[sp.id]?.distribucion ? ['provincias'] : undefined,
      sources: [
        ...(sp.fuentes ?? []).map((s) => ({ org: s.organismo, title: s.titulo, url: /^https?:/.test(s.url ?? '') ? s.url : undefined, date: s.fecha })),
        ...(conoSur[sp.id]?.fuentes ?? [])
          .filter((s) => /Darwinion|Cono Sur/.test(s.organismo ?? ''))
          .map((s) => ({ org: s.organismo, title: s.titulo, url: /^https?:/.test(s.url ?? '') ? s.url : undefined, date: s.fecha, license: 'CC BY-NC-SA 4.0', nonCommercial: true })),
      ],
      confidence: typeof sp.confianza === 'string' ? sp.confianza : undefined,
      image,
      imageCredit: c ? { author: cleanAuthor(c.credit), license: c.license, url: c.url } : undefined,
      // Fotos extra (fruto, flor, hojas) para el deslizador de la ficha y la pantalla grande.
      images,
      presence: presence?.species?.[sp.id]?.depts,
    });
  }
}
// Paquete aparte (como Fauna y Pesca): se baja desde Ajustes → País o desde la sección.
const file = here('../../app/public/data/plants-AR.json');
writeFileSync(file, JSON.stringify({ date: new Date().toISOString().slice(0, 10), presenceSource: presence ? { name: presence.source, date: presence.date } : undefined, species }));
const by = (g) => species.filter((s) => s.group === g).length;
console.log(`${species.length} plantas (venenosas ${by('poison')}, comestibles ${by('edible')}, frutales ${by('fruit')}) → ${file} (${Math.round(readFileSync(file).length / 1024)} KB)`);
