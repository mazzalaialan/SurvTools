/**
 * Chile en Plantas, etapa 1 (docs/investigaciones/chile-plantas.md): arma, desde la investigación de la etapa 0
 * (`chile/venenosas.json` y `chile/comestibles.json`), las dos listas de trabajo de Chile:
 *
 * - `chile/especies.json`: las especies de la primera pasada (decisión del dueño del 2026-12-05): las compartidas con Argentina que
 *   están en Chile (`en_chile` «sí») y las candidatas chilenas con una fuente que diga que es tóxica o que se come. Es la entrada de
 *   `tools/fauna-data/occurrences.mjs` con `COUNTRY=CL` y «Plantae» (presencia de GBIF por provincia).
 * - `chile/distribucion-cono-sur.json`: regiones de Chile según el Catálogo de las Plantas Vasculares del Cono Sur (Darwinion,
 *   CC BY-NC-SA 4.0), que va en un campo aparte, no comercial, como las provincias de Argentina.
 *
 * Uso: node tools/plants-data/prepare-cl.mjs ~/vikarg-fishing-work/plantas
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('Uso: node tools/plants-data/prepare-cl.mjs <carpeta de plantas>');
  process.exit(1);
}
const cl = join(dir, 'chile');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const ven = read(join(cl, 'venenosas.json'));
const com = read(join(cl, 'comestibles.json'));

/**
 * Candidatas que entran, con su id (nombre científico de la investigación → id). Las que no están quedan afuera porque la fuente leída
 * no dice que sea tóxica (huévil: uso medicinal; mayú: solo un estudio químico; quillay: sin fuente; taique, pichi romero, huayo y
 * quebracho: solo «posibles» tóxicas en una nota de prensa) o no dice que se coma (algarrobo chileno, chagual, calafatillo,
 * miñe-miñe).
 */
const NEW_POISON = {
  'Lithrea caustica': 'litre',
  'Coriaria ruscifolia': 'matarratones',
  'Latua pubiflora': 'latue',
  'Lobelia tupa': 'tupa',
  'Colliguaja odorifera': 'colliguay',
  'Aristolochia chilensis': 'oreja-de-zorro',
  'Elytropus chilensis': 'quilmay',
  'Astragalus spp.': 'hierba-loca',
  'Gaultheria insana': 'hued-hued',
  'Euphorbia peplus': 'lechetrezna',
  'Anagallis arvensis': 'pimpinela',
  'Papaver somniferum': 'adormidera',
  'Arum italicum': 'aro',
};
const NEW_EDIBLE = {
  'Gunnera tinctoria': 'nalca',
  'Peumus boldus': 'boldo',
  'Amomyrtus luma': 'luma',
  'Luma chequen': 'chequen',
  'Greigia sphacelata': 'chupon',
  'Eulychnia acida': 'copao',
  'Echinopsis chiloensis': 'quisco',
  'Jubaea chilensis': 'palma-chilena',
  'Cryptocarya alba': 'peumo',
  'Prumnopitys andina': 'lleuque',
  'Lardizabala biternata': 'coguil',
  'Lapageria rosea': 'copihue',
  'Empetrum rubrum': 'murtilla-de-magallanes',
  'Fuchsia magellanica': 'chilco',
  'Otholobium glandulosum': 'culen',
  'Mentha pulegium': 'poleo',
  'Gaultheria phillyreifolia': 'chaura-de-hoja-chica',
  'Ugni candollei': 'murta-blanca',
  'Myrteola nummularia': 'daudapo',
  'Gomortega keule': 'queule',
};
// Dos primeras palabras del nombre científico (sin autor ni aclaraciones), o «Género spp.».
const key = (s) => String(s).replace(/[()]/g, ' ').trim().split(/\s+/).slice(0, 2).join(' ');
const yes = (x) => /^s[ií]$/.test(x.en_chile);
/**
 * Nombre para GBIF. «género (conteo por género)» (narciso, azalea) se busca como «Género spp.»; el litre se busca por el nombre
 * aceptado (Lithraea): con «Lithrea», GBIF da un nombre «dudoso» con 31 registros en vez de unos 4.600.
 */
const GBIF_NAME = { 'Lithrea caustica': 'Lithraea caustica' };
const gbifName = (x, n) => (/^género/.test(n ?? '') ? `${String(x.cientifico).split(/\s+/)[0]} spp.` : n);

const compartidas = [
  ...ven.lista1_compartidas.filter(yes).map((x) => ({ id: x.id, grupo: 'venenosa', cientifico_catalogo: x.cientifico, nombre_gbif: gbifName(x, x.gbif_nombre_usado), regiones_cono_sur: x.regiones_cono_sur })),
  ...com.lista1_compartidas.filter(yes).map((x) => ({ id: x.id, grupo: x.group === 'fruit' ? 'frutal' : 'comestible', nombre_chile: x.nombre_chile, cientifico_catalogo: x.cientifico, nombre_gbif: gbifName(x, x.gbif_nombre), regiones_cono_sur: x.regiones_cono_sur })),
];
const pick = (list, ids, grupo) =>
  list
    .filter((x) => ids[key(x.cientifico)])
    .map((x) => ({ id_propuesto: ids[key(x.cientifico)], grupo, nombre_comun: x.nombre_comun, cientifico: x.cientifico, nombre_gbif: GBIF_NAME[key(x.cientifico)], regiones_cono_sur: x.regiones_cono_sur, confianza: x.confianza }));
const nuevas = [...pick(ven.lista2_candidatas, NEW_POISON, 'venenosa'), ...pick(com.lista2_candidatas, NEW_EDIBLE, 'comestible')];
for (const [ids, n] of [[NEW_POISON, 'venenosas'], [NEW_EDIBLE, 'comestibles']]) {
  const found = new Set(nuevas.map((x) => x.id_propuesto));
  const miss = Object.values(ids).filter((id) => !found.has(id));
  if (miss.length) throw new Error(`Candidatas ${n} sin encontrar en la investigación: ${miss.join(', ')}`);
}
const date = new Date().toISOString().slice(0, 10);
writeFileSync(
  join(cl, 'especies.json'),
  JSON.stringify(
    {
      _meta: {
        generado: date,
        criterio:
          'Decisión del dueño (2026-12-05): compartidas con Argentina presentes en Chile (en_chile «sí» en la etapa 0) y candidatas chilenas con una fuente de toxicidad o de uso. Dudosas, solo cultivadas y sin fuente, afuera. Generado por tools/plants-data/prepare-cl.mjs.',
      },
      compartidas,
      nuevas,
    },
    null,
    1,
  ),
);

/**
 * Regiones del Catálogo del Cono Sur, con la misma forma que distribucion-cono-sur.json de Argentina. La investigación las dejó de
 * tres formas: lista, texto («Coquimbo a Araucanía») u objeto por especie cuando la ficha junta dos (chamico, ruda). «Sin Chile en el
 * Catálogo» o «no figura» no se muestra (no quiere decir que no esté: el Catálogo no cubre las cultivadas).
 */
const NONE = /sin Chile|no figura|sin entrada/i;
function regionText(r) {
  if (Array.isArray(r)) return r.join(', ');
  // Sin los conteos de GBIF que la investigación anotó entre paréntesis («L. excelsa (904 registros)»): no son del Catálogo.
  if (typeof r === 'string') return NONE.test(r) ? '' : r.replace(/\s*\(\d+( registros)?\)/g, '');
  if (r && typeof r === 'object') {
    const parts = Object.entries(r).map(([sp, v]) => [sp, regionText(v)]).filter(([, v]) => v);
    return parts.length === 1 && Object.keys(r).length === 1 ? parts[0][1] : parts.map(([sp, v]) => `${sp}: ${v}`).join('; ');
  }
  return '';
}
const conoSur = {};
for (const x of [...compartidas.map((c) => ({ id: c.id, cientifico: c.cientifico_catalogo, r: c.regiones_cono_sur })), ...nuevas.map((n) => ({ id: n.id_propuesto, cientifico: n.cientifico, r: n.regiones_cono_sur }))]) {
  const text = regionText(x.r);
  if (!text) continue;
  conoSur[x.id] = {
    cientifico: x.cientifico,
    distribucion: `Catálogo de las Plantas Vasculares del Cono Sur (Darwinion/CONICET): ${text}.`,
    fuentes: [
      {
        organismo: 'Instituto de Botánica Darwinion (Catálogo de las Plantas Vasculares del Cono Sur)',
        titulo: 'Catálogo de las Plantas Vasculares del Cono Sur (distribución por región de Chile)',
        url: 'https://app.floraargentina.edu.ar/cono-sur/',
        fecha: 'leído 2026-12-05 (búsqueda pública del sitio)',
        licencia: 'CC BY-NC-SA 4.0',
      },
    ],
  };
}
writeFileSync(join(cl, 'distribucion-cono-sur.json'), JSON.stringify(conoSur, null, 1));
console.log(`Chile: ${compartidas.length} compartidas, ${nuevas.length} nuevas; regiones del Catálogo en ${Object.keys(conoSur).length}`);
