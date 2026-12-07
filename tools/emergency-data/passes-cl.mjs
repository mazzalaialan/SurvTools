#!/usr/bin/env node
/**
 * Pasos internacionales de Chile con Perú y Bolivia (los que no están en el listado de Argentina, passes-ar.mjs) para el buscador del mapa
 * sin conexión: app/public/data/passes-CL.json, en el formato de geo-<zona>.json.
 *
 * - Nombre, país vecino y altura: Unidad de Pasos Fronterizos del Ministerio del Interior de Chile (https://www.pasosfronterizos.gov.cl,
 *   «Complejos Fronterizos», consultado el 2026-12-07). El sitio no declara licencia: se usa con el crédito (regla del proyecto). No publica
 *   coordenadas, ni datos abiertos, ni el estado de los pasos (lo avisa por WhatsApp y X).
 * - Ubicación: la aduana de cada complejo en OpenStreetMap (`barrier=border_control`, ODbL, extracto del 2026-11-03); Visviri no tiene
 *   aduana en OSM y va con la Tenencia de Carabineros del pueblo, junto al paso.
 * - Es una lista fija (cinco complejos): se rehace a mano si Chile habilita otro. No corre cada mes.
 *
 * Uso: node tools/emergency-data/passes-cl.mjs
 */

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OUT = process.env.VIKARG_DATA_OUT
  ? `${process.env.VIKARG_DATA_OUT.replace(/\/$/, '')}/passes-CL.json`
  : fileURLToPath(new URL('../../app/public/data/passes-CL.json', import.meta.url));

/** [nombre, lat, lon, altura en m (la de la Unidad de Pasos Fronterizos), país vecino]. */
const PASSES = [
  // El paso se llama Concordia; el complejo chileno, Chacalluta (frente a Santa Rosa, en Perú).
  ['Paso Concordia (Complejo Chacalluta)', -18.315, -70.313, 98, 'Perú'],
  ['Paso Chungará', -18.2839, -69.076, 4678, 'Bolivia'],
  ['Paso Visviri', -17.59495, -69.47699, 4095, 'Bolivia'],
  ['Paso Colchane', -19.2759, -68.6218, 3690, 'Bolivia'],
  ['Paso Ollagüe', -21.2228, -68.2493, 3695, 'Bolivia'],
];

const pack = {
  country: 'CL',
  generatedAt: new Date().toISOString().slice(0, 10),
  osmDate: '2026-11-03',
  license: 'Unidad de Pasos Fronterizos (Ministerio del Interior de Chile), con crédito; ubicación: © colaboradores de OpenStreetMap (ODbL)',
  source: 'https://www.pasosfronterizos.gov.cl/complejos-fronterizos/',
  items: PASSES.map(([name, lat, lon, ele]) => [name, 'pass', lat, lon, ele]),
};
await writeFile(OUT, JSON.stringify(pack));
console.log(`passes-CL.json: ${pack.items.length} pasos`);
