/**
 * Chile en Hongos, etapa 1 (docs/investigaciones/chile-hongos.md): arma, desde la investigación de la etapa 0
 * (`chile/investigacion.json`), la lista de trabajo de Chile `chile/especies.json`, que es la entrada de
 * `tools/fauna-data/occurrences.mjs` con `COUNTRY=CL` y «Fungi» (presencia de GBIF por provincia).
 *
 * Primera pasada (decisión del dueño del 2026-12-05): las compartidas con Argentina que están en Chile (`en_chile` «sí»; las tres
 * dudosas y las dos que no están, afuera) y cuatro fichas nuevas: loyo, pique, hongo liebre y chicharrón de monte (este como tóxico,
 * porque las fuentes discrepan). La callampa morada va como aviso en «Qué hacer», no como ficha; *Amanita rubescens* queda afuera
 * por riesgo alto y *Lepiota locaniensis* porque probablemente está extinta.
 *
 * Uso: node tools/fungi-data/prepare-cl.mjs ~/vikarg-fishing-work/hongos
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('Uso: node tools/fungi-data/prepare-cl.mjs <carpeta de hongos>');
  process.exit(1);
}
const cl = join(dir, 'chile');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const inv = read(join(cl, 'investigacion.json'));
const ar = new Map(['especies-toxicos.json', 'especies-comestibles.json'].flatMap((f) => read(join(dir, f)).especies.map((s) => [s.id, s])));

/**
 * Nombre para GBIF en Chile, cuando no alcanza con las dos primeras palabras del científico argentino. *Amanita gemmata*: en Chile se
 * la registra como *A. toxica* (177 registros contra 4; Garrido y Bresinsky); la ficha es una sola (decisión del dueño). Los géneros
 * (morillas, digüeñes) se cuentan por el género.
 */
const GBIF_CL = { 'amanita-gemmata': 'Amanita toxica', 'morchella-spp': 'Morchella spp.', 'cyttaria-spp': 'Cyttaria spp.' };
/** Fichas nuevas: nombre científico de la investigación → id y grupo de la ficha. */
const NEW = {
  'Butyriboletus loyo': { id: 'butyriboletus-loyo', grupo: 'comestible' },
  'Armillaria montagnei': { id: 'armillaria-montagnei', grupo: 'comestible' },
  'Cortinarius lebre': { id: 'cortinarius-lebre', grupo: 'comestible' },
  'Gyromitra antarctica': { id: 'gyromitra-antarctica', grupo: 'toxico' },
};
const key = (s) => String(s).replace(/[()]/g, ' ').trim().split(/\s+/).slice(0, 2).join(' ');

const compartidas = inv.compartidas
  .filter((x) => /^s[ií]$/.test(x.en_chile))
  .map((x) => {
    const f = ar.get(x.id);
    if (!f) throw new Error(`Compartida sin ficha argentina: ${x.id}`);
    return { id: x.id, cientifico_catalogo: f.cientifico, nombre_gbif: GBIF_CL[x.id] ?? key(f.cientifico), nombre_chile: x.nombre_chile };
  });
const nuevas = inv.candidatas
  .filter((x) => NEW[key(x.cientifico)])
  .map((x) => ({ id_propuesto: NEW[key(x.cientifico)].id, grupo: NEW[key(x.cientifico)].grupo, nombre_comun: x.nombre_comun, cientifico: x.cientifico, nombre_gbif: key(x.cientifico) }));
const miss = Object.values(NEW).filter((n) => !nuevas.some((x) => x.id_propuesto === n.id));
if (miss.length) throw new Error(`Candidatas sin encontrar en la investigación: ${miss.map((n) => n.id).join(', ')}`);

writeFileSync(
  join(cl, 'especies.json'),
  JSON.stringify(
    {
      _meta: {
        generado: new Date().toISOString().slice(0, 10),
        criterio:
          'Decisión del dueño (2026-12-05): compartidas con Argentina presentes en Chile (en_chile «sí» en la etapa 0) y cuatro fichas nuevas (loyo, pique, hongo liebre, chicharrón de monte como tóxico). Generado por tools/fungi-data/prepare-cl.mjs.',
      },
      compartidas,
      nuevas,
    },
    null,
    1,
  ),
);
console.log(`Chile: ${compartidas.length} compartidas, ${nuevas.length} nuevas`);
