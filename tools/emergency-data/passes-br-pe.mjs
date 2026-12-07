#!/usr/bin/env node
/**
 * Pasos internacionales de Brasil y de Perú que no están en los listados de Argentina (passes-ar.mjs) ni de Chile (passes-cl.mjs), para
 * el buscador del mapa sin conexión: app/public/data/passes-BR.json, passes-PE.json y passes-PY.json, en el formato de geo-<zona>.json.
 *
 * - Brasil: «Pontos de Fronteira Alfandegados» de la Receita Federal (PDF en gov.br/receitafederal → Recintos Aduaneiros → Pontos de
 *   Fronteiras Alfandegados, consultado el 2026-12-07): los terrestres con Bolivia, Perú, Colombia, Venezuela, Guyana, Guayana Francesa,
 *   Paraguay y Uruguay (los de Argentina ya vienen en passes-AR.json). Tabatinga se suma aunque es fluvial: es el único con Colombia.
 * - Perú: «Oficinas de Control Migratorio en el Perú» (Superintendencia Nacional de Migraciones, mapa de MINCETUR actualizado a dic. 2024,
 *   gob.pe): los puestos terrestres con Bolivia y Ecuador (Chile ya viene en passes-CL.json y Brasil, en passes-BR.json).
 * - Paraguay con Bolivia: «Puestos de Control Migratorio» de la Dirección Nacional de Migraciones (migraciones.gov.py, consultado el
 *   2026-12-07): el único terrestre es Mayor Infante Rivarola (frente a Cañada Oruro, Villa Montes), con la ubicación del mapa que
 *   enlaza esa página (Google My Maps del organismo, exportado en KML). Va en passes-PY.json.
 * - Ninguna de las tres fuentes declara licencia: se usan con el crédito (regla del proyecto). Ninguna trae coordenadas.
 * - Ubicación: el punto medio entre las dos ciudades gemelas (localidades de los paquetes de país: GeoNames, CC BY 4.0, y OpenStreetMap,
 *   ODbL), que cae sobre la frontera (se controló que cada par esté a menos de 10 km); donde OpenStreetMap tiene la aduana (`barrier=border_control`), la aduana. Es para encontrar el
 *   paso y llegar, no para medir.
 * - Lista fija: se rehace a mano si cambian los pasos habilitados. No corre cada mes.
 *
 * Uso: node tools/emergency-data/passes-br-pe.mjs
 */

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = (f) => (process.env.VIKARG_DATA_OUT ? `${process.env.VIKARG_DATA_OUT.replace(/\/$/, '')}/${f}` : fileURLToPath(new URL(`../../app/public/data/${f}`, import.meta.url)));
const mid = (a, b) => [Math.round(((a[0] + b[0]) / 2) * 1e4) / 1e4, Math.round(((a[1] + b[1]) / 2) * 1e4) / 1e4];

// Localidades (lat, lon), de los paquetes de país de la app; Guajará-Mirim y Santana do Livramento (que faltan ahí) y las de
// países que no tenemos (Leticia, Lethem, Saint-Georges) van al centro del pueblo, a mano (precisión de ~1 km).
const T = {
  sanMatias: [-16.36, -58.4],
  guajara: [-10.783, -65.339], guayaramerin: [-10.826, -65.358],
  epitaciolandia: [-11.029, -68.741], cobija: [-11.027, -68.769],
  assis: [-10.941, -69.567], inapari: [-10.955, -69.582],
  tabatinga: [-4.231, -69.939], leticia: [-4.215, -69.94],
  bonfim: [3.36, -59.833], lethem: [3.38, -59.8],
  oiapoque: [3.843, -51.835], saintGeorges: [3.893, -51.805],
  foz: [-25.548, -54.588], cde: [-25.504, -54.651],
  pontaPora: [-22.536, -55.726], pjc: [-22.549, -55.739],
  belaVista: [-22.108, -56.533], bellaVistaNorte: [-22.1153, -56.5188],
  chui: [-33.691, -53.457], chuy: [-33.698, -53.459],
  quarai: [-30.387, -56.451], artigas: [-30.404, -56.469],
  acegua: [-31.865, -54.167], aceguaUy: [-31.872, -54.164],
  jaguarao: [-32.566, -53.376], rioBranco: [-32.598, -53.386],
  livramento: [-30.891, -55.532], rivera: [-30.905, -55.551],
  barraQuarai: [-30.207, -57.555], bellaUnion: [-30.26, -57.599],
};

/** [nombre, lat, lon]. */
const BR = [
  ['Paso Corumbá - Puerto Quijarro', -19.0204, -57.6971], // aduana en OSM (la localidad de Quijarro está mal ubicada en GeoNames)
  // Corixa: el puesto de Cáceres está sobre la ruta a San Matías; sin la aduana en OSM, va en San Matías (unos 10 km al oeste del hito).
  ['Paso Corixa (Cáceres - San Matías)', ...T.sanMatias],
  ['Paso Guajará-Mirim - Guayaramerín', ...mid(T.guajara, T.guayaramerin)],
  ['Paso Epitaciolândia - Cobija', ...mid(T.epitaciolandia, T.cobija)],
  ['Paso Assis Brasil - Iñapari', -10.9553, -69.5775], // aduana de Iñapari en OSM
  ['Paso Tabatinga - Leticia', ...mid(T.tabatinga, T.leticia)],
  ['Paso Pacaraima - Santa Elena de Uairén', 4.4881, -61.1489], // aduana en OSM (Santa Elena está 15 km adentro)
  ['Paso Bonfim - Lethem', ...mid(T.bonfim, T.lethem)],
  ['Paso Oiapoque - Saint-Georges', ...mid(T.oiapoque, T.saintGeorges)],
  ['Paso Foz do Iguaçu - Ciudad del Este (Ponte da Amizade)', ...mid(T.foz, T.cde)],
  ['Paso Ponta Porã - Pedro Juan Caballero', ...mid(T.pontaPora, T.pjc)],
  ['Paso Mundo Novo - Salto del Guairá', -24.0029, -54.32], // aduana de la Receita Federal en OSM
  ['Paso Bela Vista - Bella Vista Norte', ...mid(T.belaVista, T.bellaVistaNorte)],
  ['Paso Chuí - Chuy', ...mid(T.chui, T.chuy)],
  ['Paso Quaraí - Artigas', ...mid(T.quarai, T.artigas)],
  ['Paso Aceguá', ...mid(T.acegua, T.aceguaUy)],
  ['Paso Jaguarão - Río Branco', ...mid(T.jaguarao, T.rioBranco)],
  ['Paso Santana do Livramento - Rivera', ...mid(T.livramento, T.rivera)],
  ['Paso Barra do Quaraí - Bella Unión', ...mid(T.barraQuarai, T.bellaUnion)],
];

const PE = [
  ['Paso Desaguadero (CEBAF)', -16.5808, -69.032], // aduana del puente nuevo en OSM
  ['Paso Kasani (Copacabana)', -16.2249, -69.0956], // aduana en OSM
  ['Paso Tilali (Puerto Acosta)', -15.515, -69.3477], // Migraciones Tilali en OSM
  ['Paso Aguas Verdes - Huaquillas (CEBAF Tumbes)', -3.4858, -80.2611], // control de Aguas Verdes en OSM
  ['Paso La Tina - Macará', -4.3925, -79.9662], // control de Macará en OSM
  ['Paso La Balsa (Namballe)', -5.004, -79.089],
  // Iñapari - Assis Brasil viene en passes-BR.json (Perú también lo baja).
];

const today = new Date().toISOString().slice(0, 10);
const pack = (country, license, source, list) => ({
  country,
  generatedAt: today,
  osmDate: '2026-11-03',
  license,
  source,
  items: list.map(([name, lat, lon]) => [name, 'pass', lat, lon]),
});

await writeFile(
  out('passes-BR.json'),
  JSON.stringify(
    pack(
      'BR',
      'Receita Federal do Brasil (Pontos de Fronteira Alfandegados), con crédito; ubicación: GeoNames (CC BY 4.0) y © colaboradores de OpenStreetMap (ODbL)',
      'https://www.gov.br/receitafederal/pt-br/assuntos/aduana-e-comercio-exterior/importacao-e-exportacao/recinto-aduaneiros/pontos-de-fronteiras-alfandegados',
      BR,
    ),
  ),
);
await writeFile(
  out('passes-PE.json'),
  JSON.stringify(
    pack(
      'PE',
      'Superintendencia Nacional de Migraciones del Perú (Oficinas de Control Migratorio, MINCETUR, dic. 2024), con crédito; ubicación: GeoNames (CC BY 4.0) y © colaboradores de OpenStreetMap (ODbL)',
      'https://www.gob.pe/institucion/mincetur/informes-publicaciones/4219832-oficinas-de-control-migratorio-en-el-peru',
      PE,
    ),
  ),
);
await writeFile(
  out('passes-PY.json'),
  JSON.stringify(
    pack(
      'PY',
      'Dirección Nacional de Migraciones del Paraguay (Puestos de Control Migratorio), con crédito',
      'https://migraciones.gov.py/puestos-de-control-migratorio/',
      [['Paso Mayor Infante Rivarola - Cañada Oruro', -21.6718, -62.4616]],
    ),
  ),
);
console.log(`passes-BR.json: ${BR.length} pasos; passes-PE.json: ${PE.length} pasos; passes-PY.json: 1 paso`);
