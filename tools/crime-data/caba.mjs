#!/usr/bin/env node
/**
 * Zonas peligrosas, etapa 0 (pendiente 18; investigación y decisiones en docs/investigaciones/zonas-peligrosas.md).
 *
 * Genera `app/public/data/crime-AR-CABA.json`: los delitos registrados en la Ciudad de Buenos Aires contados en una grilla de hexágonos
 * de ~500 m (0,25 km² cada uno), sumando los últimos tres años. Es la capa «Delitos» del mapa sin conexión.
 *
 * Fuente: BA Data, dataset «Delitos» (Ministerio de Justicia y Seguridad de la Ciudad, Dirección General de Estadística Criminal y Mapa
 * del Delito), CSV por año, licencia Creative Commons Atribución (cc-by según la ficha del dataset, consultada el 2026-12-06).
 *
 * Privacidad (decisión del dueño, 2026-12-06): el CSV trae un registro por hecho con fecha, hora y coordenadas casi exactas. Nada de eso
 * sale de esta herramienta: solo cuántos hechos cayeron en cada hexágono en tres años, por grupo. Un grupo con menos de 5 hechos en un
 * hexágono se guarda como 0 («menos de 5») para que no se pueda señalar un caso suelto (por ejemplo, un homicidio). No hay nombres de
 * villas ni de lugares: la celda lleva solo el barrio oficial al que pertenece la mayoría de sus hechos.
 *
 * Grupos (dos capas, decisión del dueño):
 * - violent: homicidios dolosos, lesiones dolosas y robos con arma (también de autos).
 * - street: robos sin arma y hurtos (sin los de autos), lo que pasa en la calle a la gente.
 * Quedan afuera los siniestros viales (no son delitos contra la persona en la calle), las amenazas y los robos y hurtos de autos sin arma.
 *
 * Grilla: hexágonos con vértice arriba, coordenadas axiales (q, r) en km medidos desde `origin` con una proyección equirrectangular
 * (kx, ky); el teléfono rearma los polígonos con los mismos números (app/src/modules/maps/crime.ts). Van en el archivo para que no se
 * desarmen si se cambian acá.
 *
 * Uso: node tools/crime-data/caba.mjs [año final]   (con conexión la primera vez; los CSV quedan en ~/vikarg-crime-work/caba)
 * Por defecto usa el último año completo publicado (hoy 2025) y los dos anteriores. Después: `npm run data-sizes` en app/.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../app/public/data/crime-AR-CABA.json', import.meta.url));
const WORK = join(homedir(), 'vikarg-crime-work', 'caba');
const CSV_URL = (y) => `https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-justicia-y-seguridad/delitos/delitos_${y}.csv`;
const DATASET = 'https://data.buenosaires.gob.ar/dataset/delitos';

const LAST = Number(process.argv[2] ?? 2025);
const YEARS = [LAST - 2, LAST - 1, LAST];
/** Menos de esto en un hexágono y un grupo se guarda como 0 («menos de 5»). */
const MIN_COUNT = 5;
/** Radio del hexágono (centro a vértice), en km: 0,31 km da 0,25 km², lo mismo que un cuadrado de 500 m. */
const SIZE_KM = 0.31;
/** Superficie de la Ciudad (km², Dirección General de Estadística y Censos de la Ciudad), para el promedio por km². */
const CITY_AREA_KM2 = 203.3;
const ORIGIN = [-34.6, -58.45];
const KX = round(111.32 * Math.cos((ORIGIN[0] * Math.PI) / 180), 4);
const KY = 110.57;
/** La grilla, tal como va en el paquete (la usa también tools/crime-data/homicides.mjs: los hexágonos del país coinciden con estos). */
export const GRID = { origin: ORIGIN, sizeKm: SIZE_KM, kx: KX, ky: KY };
/** Caja de la Ciudad con margen: lo que cae afuera es un error de carga. */
const BOX = { s: -34.71, n: -34.52, w: -58.54, e: -58.33 };

function round(x, d) {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}

/** Hexágono (q, r) que contiene el punto (misma cuenta que `hexAt` en app/src/modules/maps/crime.ts). */
export function hexAt(lat, lon) {
  const x = (lon - ORIGIN[1]) * KX;
  const y = (lat - ORIGIN[0]) * KY;
  const qf = ((Math.sqrt(3) / 3) * x - y / 3) / SIZE_KM;
  const rf = ((2 / 3) * y) / SIZE_KM;
  // Redondeo cúbico: el entero más cercano en las tres coordenadas, corrigiendo la que más se movió.
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return [q, r];
}

/** Parte una línea de CSV con comillas dobles (el de BA Data no tiene saltos de línea dentro de los campos). */
function splitCsv(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Grupo del hecho, o null si no entra en ninguna de las dos capas. */
function groupOf(tipo, subtipo, arma) {
  if (tipo === 'Homicidios' || tipo === 'Lesiones') return 'violent';
  if (tipo === 'Robo' && arma === 'SI') return 'violent';
  if (/automotor/i.test(subtipo)) return null;
  if (tipo === 'Robo' || tipo === 'Hurto') return 'street';
  return null;
}

async function csvFor(year) {
  mkdirSync(WORK, { recursive: true });
  const file = join(WORK, `delitos_${year}.csv`);
  if (!existsSync(file)) {
    console.log(`Bajando ${CSV_URL(year)}…`);
    const res = await fetch(CSV_URL(year));
    if (!res.ok) throw new Error(`BA Data respondió ${res.status} para ${year}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return readFileSync(file, 'utf8');
}

/** Nombre del barrio como se escribe (BA Data lo da en mayúsculas y sin tildes). */
const BARRIO_NAMES = {
  'SAN NICOLAS': 'San Nicolás', CONSTITUCION: 'Constitución', AGRONOMIA: 'Agronomía', 'VILLA GRAL. MITRE': 'Villa General Mitre',
  'VELEZ SARSFIELD': 'Vélez Sarsfield', 'VILLA ORTUZAR': 'Villa Ortúzar', 'VILLA PUEYRREDON': 'Villa Pueyrredón', BOCA: 'La Boca',
  'SAN CRISTOBAL': 'San Cristóbal', PATERNAL: 'La Paternal', 'NUÑEZ': 'Núñez',
};
function barrioName(s) {
  if (BARRIO_NAMES[s]) return BARRIO_NAMES[s];
  const small = new Set(['de', 'del', 'la']);
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

async function main() {
  /** clave "q,r" → { violent, street, barrios: Map } */
  const cells = new Map();
  const totals = { violent: 0, street: 0 };
  const stats = { rows: 0, used: 0, noCoords: 0, outside: 0, lastDate: '' };
  for (const year of YEARS) {
    const lines = (await csvFor(year)).split(/\r?\n/);
    const head = splitCsv(lines[0].replace(/^﻿/, ''));
    const col = (name) => {
      const i = head.indexOf(name);
      if (i < 0) throw new Error(`Falta la columna ${name} en ${year} (cambió el formato de BA Data)`);
      return i;
    };
    const iT = col('tipo'), iS = col('subtipo'), iA = col('uso_arma'), iB = col('barrio'), iLa = col('latitud'), iLo = col('longitud'), iN = col('cantidad'), iF = col('fecha');
    for (const line of lines.slice(1)) {
      if (!line.trim()) continue;
      const f = splitCsv(line);
      stats.rows++;
      const g = groupOf(f[iT], f[iS], f[iA]);
      if (!g) continue;
      const lat = Number(f[iLa]);
      const lon = Number(f[iLo]);
      if (!lat || !lon || Number.isNaN(lat) || Number.isNaN(lon)) {
        stats.noCoords++;
        continue;
      }
      if (lat < BOX.s || lat > BOX.n || lon < BOX.w || lon > BOX.e) {
        stats.outside++;
        continue;
      }
      const n = Number(f[iN]) || 1;
      const key = hexAt(lat, lon).join(',');
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { violent: 0, street: 0, barrios: new Map() }));
      c[g] += n;
      totals[g] += n;
      const b = f[iB];
      if (b && b !== 'NULL') c.barrios.set(b, (c.barrios.get(b) ?? 0) + n);
      stats.used += n;
      if (f[iF] > stats.lastDate) stats.lastDate = f[iF];
    }
  }

  const barrios = [];
  const out = [];
  for (const [key, c] of cells) {
    const [q, r] = key.split(',').map(Number);
    const top = [...c.barrios].sort((a, b) => b[1] - a[1])[0]?.[0];
    let bi = -1;
    if (top) {
      const name = barrioName(top);
      bi = barrios.indexOf(name);
      if (bi < 0) bi = barrios.push(name) - 1;
    }
    const v = c.violent >= MIN_COUNT ? c.violent : 0;
    const s = c.street >= MIN_COUNT ? c.street : 0;
    out.push([q, r, v, s, bi]);
  }
  out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);

  const pack = {
    region: 'AR-C',
    name: 'Ciudad de Buenos Aires',
    generatedAt: new Date().toLocaleDateString('sv'),
    years: YEARS,
    dataUntil: stats.lastDate,
    source: {
      name: 'Ministerio de Justicia y Seguridad de la Ciudad de Buenos Aires (Mapa del Delito), BA Data',
      url: DATASET,
      license: 'CC BY',
    },
    grid: GRID,
    minCount: MIN_COUNT,
    cityAreaKm2: CITY_AREA_KM2,
    totals,
    barrios,
    /** [q, r, violentos en 3 años, en la calle en 3 años, índice del barrio (-1 sin barrio)]; 0 = menos de 5. */
    cells: out,
  };
  writeFileSync(OUT, JSON.stringify(pack));
  const kb = Math.round(JSON.stringify(pack).length / 1024);
  console.log(`${YEARS.join(', ')}: ${stats.rows} filas, ${stats.used} hechos usados (sin coordenadas ${stats.noCoords}, fuera de la Ciudad ${stats.outside}), datos hasta ${stats.lastDate}`);
  console.log(`${out.length} hexágonos, ${barrios.length} barrios; violentos ${totals.violent}, en la calle ${totals.street}; ${kb} KB → ${OUT}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
