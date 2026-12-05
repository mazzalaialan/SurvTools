/**
 * Chile en Plantas, etapa 3 (docs/investigaciones/chile-plantas.md): arma `chile/textos.json`, lo propio de Chile de cada especie
 * compartida con Argentina, que build.mjs pone en `plants-CL.json`.
 *
 * - `que_hacer`: el mismo consejo que en Argentina (decisión del dueño del 2026-12-05) con los teléfonos de Chile: el CITUC
 *   (+56 2 2635 3800, gratis y 24 h, cituc.uc.cl) y Salud Responde (600 360 7777, 24 h, ficha de ChileAtiende). «No provocar el vómito»
 *   está en una fuente secundaria que remite al CITUC (Salcobrand); no se halló en una página oficial de Chile.
 * - `habitat_distribucion`, `temporada`, `otros_nombres`, `origen`, `fuentes` (y, si hace falta, `precaucion` o `como_reconocerla` de
 *   Chile, que reemplazan a los comunes): de `chile/textos-entrada.json` (investigación). Sin temporada propia de Chile se usa la argentina
 *   (la fenología es la misma; la ficha argentina no nombra lugares).
 *
 * Uso: node tools/plants-data/textos-cl.mjs ~/vikarg-fishing-work/plantas
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('Uso: node tools/plants-data/textos-cl.mjs <carpeta de plantas>');
  process.exit(1);
}
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const cl = join(dir, 'chile');
const lista = read(join(cl, 'especies.json'));
const entrada = existsSync(join(cl, 'textos-entrada.json')) ? read(join(cl, 'textos-entrada.json')) : {};
const ar = new Map(['especies-venenosas.json', 'especies-comestibles.json'].flatMap((f) => read(join(dir, f)).especies.map((s) => [s.id, s])));

const CITUC = 'al CITUC (Centro de Información Toxicológica de la UC, gratis y las 24 h) +56 2 2635 3800 o a Salud Responde 600 360 7777';
/** Los teléfonos y lugares de Argentina dentro de «qué hacer», en el orden en que hay que reemplazarlos (de lo más largo a lo más corto). */
const SWAPS = [
  [/al Centro Nacional de Intoxicaciones \(Hospital Posadas, 24 h\) 0800-333-0160 o andá a una guardia/g, `${CITUC}, o andá a un servicio de urgencia`],
  [/al Centro Nacional de Intoxicaciones 0800-333-0160/g, CITUC],
  [/al 0800-333-0160/g, CITUC],
  [/andá a una guardia/g, 'andá a un servicio de urgencia'],
];
function queHacerCL(text) {
  let t = text;
  for (const [re, by] of SWAPS) t = t.replace(re, by);
  if (/0800|Posadas|Centro Nacional|guardia/.test(t)) throw new Error(`Quedó un dato de Argentina en «qué hacer»: ${t}`);
  return t;
}
const FUENTES_TOX = [
  {
    organismo: 'Pontificia Universidad Católica de Chile – CITUC (Centro de Información Toxicológica)',
    titulo: 'Emergencias toxicológicas, +56 2 2635 3800 (asistencia telefónica gratuita las 24 h)',
    url: 'https://cituc.uc.cl/',
    fecha: '2026-12-05 (consulta)',
    licencia: 'sin licencia declarada (se usa con crédito)',
  },
  {
    organismo: 'ChileAtiende – Ministerio de Salud (Salud Responde)',
    titulo: 'Salud Responde, 600 360 7777 (24 h, todo el año)',
    url: 'https://www.chileatiende.gob.cl/fichas/2467-salud-responde',
    fecha: '2026-12-05 (consulta)',
    licencia: 'sin licencia declarada (se usa con crédito)',
  },
  {
    organismo: 'Salcobrand (farmacia), página que remite al CITUC: fuente secundaria',
    titulo: 'Información toxicológica: «no provocar el vómito» y llevar la planta',
    url: 'https://salcobrand.cl/content/servicios/informacion-toxicologica',
    fecha: '2026-12-05 (consulta)',
    licencia: 'sin licencia declarada (se usa con crédito)',
  },
];

const out = {};
const sinHabitat = [];
for (const { id } of lista.compartidas) {
  const a = ar.get(id);
  if (!a) throw new Error(`Sin ficha argentina: ${id}`);
  const e = entrada[id] ?? {};
  const t = {};
  if (a.que_hacer) t.que_hacer = queHacerCL(a.que_hacer);
  if (e.habitat_distribucion) t.habitat_distribucion = e.habitat_distribucion;
  else sinHabitat.push(id);
  t.temporada = e.temporada || a.temporada;
  for (const k of ['precaucion', 'como_reconocerla']) if (e[k]) t[k] = e[k];
  // La zarzamora: en el sur de Chile hay un arbusto de bayas negras muy tóxico (el deu o matarratones, ficha propia de Chile).
  if (id === 'zarzamora' && t.como_reconocerla)
    t.como_reconocerla = t.como_reconocerla.replace(/Confusión: sin parecido venenoso grave en Chile;[^.]*\./, 'Confusión: en el centro y sur de Chile, cuidado con las bayas negras del deu o matarratones (Coriaria ruscifolia), muy tóxicas: es un arbusto sin espinas, de hojas simples y opuestas, con los frutos en racimos colgantes.');
  if (e.otros_nombres?.length) t.otros_nombres = e.otros_nombres;
  if (e.origen) t.origen = e.origen;
  // El Catálogo del Cono Sur lo pone build.mjs (marcado no comercial), con las regiones: no se repite acá.
  const own = [...(e.fuentes ?? []), ...(e.precaucion_fuentes ?? [])].filter((f) => !/Darwinion|Cono Sur/.test(f.organismo ?? ''));
  t.fuentes = [...(a.que_hacer ? FUENTES_TOX : []), ...own.filter((f, i) => own.findIndex((g) => g.url === f.url && g.titulo === f.titulo) === i)];
  out[id] = t;
}
writeFileSync(join(cl, 'textos.json'), JSON.stringify(out, null, 1));
console.log(`textos.json: ${Object.keys(out).length} especies; sin hábitat de Chile: ${sinHabitat.length ? sinHabitat.join(', ') : 'ninguna'}`);
