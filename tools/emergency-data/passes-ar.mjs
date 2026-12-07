#!/usr/bin/env node
/**
 * Pasos internacionales de Argentina (con Chile, Bolivia, Paraguay, Brasil y Uruguay) para el buscador del mapa sin conexión:
 * app/public/data/passes-AR.json, en el mismo formato que los paquetes geo-<zona>.json (tools/osm-index/features.mjs).
 *
 * Rellena el hueco de OpenStreetMap: los pasos más usados (Cristo Redentor, Jama, los puentes del Litoral) no están marcados ahí como paso
 * de montaña (mountain_pass / natural=saddle), así que el buscador no los encontraba (docs/investigaciones/buscador-geografia.md).
 *
 * - Fuente: listado oficial del Ministerio de Seguridad Nacional, el mismo que usa su mapa de pasos internacionales
 *   (https://www.argentina.gob.ar/seguridad/pasosinternacionales; datos en /seguridad/pasosinternacionales/listado, JSON).
 *   Licencia: Creative Commons Atribución 4.0 (aviso del pie de argentina.gob.ar). Consultado el 2026-12-07: 155 pasos.
 * - La ubicación es la del paso según el Ministerio (en general, el complejo fronterizo o el puente), no la cumbre del portezuelo.
 * - Solo el nombre y la ubicación: el estado (abierto o cerrado) y los horarios cambian en el día y no sirven guardados.
 * - Nombre: «Paso » + el oficial («Jama» → «Paso Jama»); «Sistema Cristo Redentor» queda «Paso Cristo Redentor», como se lo conoce.
 *
 * Uso: node tools/emergency-data/passes-ar.mjs   (necesita conexión; el resultado se versiona y el servidor lo rehace cada mes)
 */

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OUT = process.env.VIKARG_DATA_OUT
  ? `${process.env.VIKARG_DATA_OUT.replace(/\/$/, '')}/passes-AR.json`
  : fileURLToPath(new URL('../../app/public/data/passes-AR.json', import.meta.url));
const URL_LIST = 'https://www.argentina.gob.ar/seguridad/pasosinternacionales/listado';

const res = await fetch(URL_LIST, { headers: { 'User-Agent': 'VikArg-Prepping-Tools/1.0', Accept: 'application/json' } });
if (!res.ok) throw new Error(`listado de pasos: HTTP ${res.status}`);
const list = await res.json();
if (!Array.isArray(list) || list.length < 100) throw new Error(`listado de pasos: ${Array.isArray(list) ? list.length : 'sin'} pasos`);

const round = (x) => Math.round(x * 1e5) / 1e5;
/** «Jama» → «Paso Jama»; «Sistema Cristo Redentor» → «Paso Cristo Redentor»; espacios de más afuera. */
export function passName(raw) {
  const n = String(raw).replace(/\s+/g, ' ').trim().replace(/^Sistema /, '');
  return /^paso\b/i.test(n) ? n : `Paso ${n}`;
}

const seen = new Set();
const items = [];
for (const p of list) {
  const lat = Number(p.latitud);
  const lon = Number(p.longitud);
  // Solo lo que cae en la zona (Argentina y sus vecinos): un dato con las coordenadas al revés o en cero no entra.
  if (!p.nombre_paso || !Number.isFinite(lat) || !Number.isFinite(lon) || lat > -10 || lat < -56 || lon < -76 || lon > -50) continue;
  const name = passName(p.nombre_paso);
  const key = `${name.toLowerCase()}|${Math.round(lat * 50)}|${Math.round(lon * 50)}`;
  if (seen.has(key)) continue;
  seen.add(key);
  items.push([name, 'pass', round(lat), round(lon)]);
}
items.sort((a, b) => a[0].localeCompare(b[0], 'es'));

const pack = {
  country: 'AR',
  generatedAt: new Date().toISOString().slice(0, 10),
  osmDate: null,
  license: 'CC BY 4.0: Ministerio de Seguridad Nacional (Argentina), pasos internacionales',
  source: 'https://www.argentina.gob.ar/seguridad/pasosinternacionales',
  items,
};
await writeFile(OUT, JSON.stringify(pack));
console.log(`passes-AR.json: ${items.length} pasos`);
