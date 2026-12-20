#!/usr/bin/env node
/**
 * Zonas peligrosas, homicidios de todo el país (pendiente 18; docs/investigaciones/zonas-peligrosas.md, decisión del dueño del 2026-12-18).
 *
 * Genera `app/public/data/crime-AR-HD.json`: los homicidios dolosos de Argentina contados en la misma grilla de hexágonos de ~500 m que
 * CABA (GRID de caba.mjs), sumando TODOS los años de la base (2017 en adelante): con tres años casi ningún hexágono llega a 5 fuera de
 * Rosario. Es la opción «Homicidios» de la capa «Delitos».
 *
 * Fuente: SNIC, Sistema de Alerta Temprana de Homicidios Dolosos (Ministerio de Seguridad), «SAT-HD-BU.csv» de
 * https://datos.gob.ar/dataset/seguridad-homicidios-dolosos-sistema-de-alerta-temprana-estadisticas-criminales-en-la-republica-argentina,
 * CC BY 4.0. Una fila por víctima o imputado; se cuenta una vez cada hecho (`id_hecho`).
 *
 * Privacidad: la base trae fecha, hora y datos de víctimas e imputados. Nada de eso sale de acá: solo cuántos hechos hubo en cada
 * hexágono en todos los años. La ubicación de la base ya es el centro del radio censal, no el lugar del hecho. Solo se guardan los
 * hexágonos con 5 hechos o más (los demás no se pintan, y así no se señala un caso suelto).
 *
 * Grilla: una sola proyección equirrectangular centrada en Buenos Aires para todo el país. shortcut: los hexágonos quedan ~10 % más
 * anchos en el norte y ~30 % más angostos en Tierra del Fuego; si molesta, una grilla por región con su propio `kx`.
 *
 * Uso: node tools/crime-data/homicides.mjs   (con conexión la primera vez; el CSV queda en ~/vikarg-crime-work/sat)
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GRID, hexAt } from './caba.mjs';

const OUT = fileURLToPath(new URL('../../app/public/data/crime-AR-HD.json', import.meta.url));
const WORK = join(homedir(), 'vikarg-crime-work', 'sat');
const CSV = join(WORK, 'SAT-HD-BU.csv');
const CSV_URL = 'https://cloud-snic.minseg.gob.ar/Bases/SAT/HD/SAT-HD-BU.csv';
const DATASET = 'https://datos.gob.ar/dataset/seguridad-homicidios-dolosos-sistema-de-alerta-temprana-estadisticas-criminales-en-la-republica-argentina';
const MIN_COUNT = 5;

/** Una línea de CSV con comas y comillas dobles ("" adentro de un campo entre comillas). */
export function parseCsvLine(line, sep = ',') {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) out.push(cur), (cur = '');
    else cur += ch;
  }
  out.push(cur.replace(/\r$/, ''));
  return out;
}

async function main() {
  mkdirSync(WORK, { recursive: true });
  if (!existsSync(CSV)) {
    const res = await fetch(CSV_URL, { headers: { 'User-Agent': 'VikArg-Prepping-Tools/1.0' } });
    if (!res.ok) throw new Error(`SAT-HD: HTTP ${res.status}`);
    writeFileSync(CSV, Buffer.from(await res.arrayBuffer()));
  }
  const lines = readFileSync(CSV, 'utf8').replace(/^﻿/, '').split('\n');
  const head = parseCsvLine(lines[0]);
  const col = (name) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`SAT-HD: falta la columna ${name}`);
    return i;
  };
  const [cId, cProv, cDept, cLat, cLon, cYear] = ['id_hecho', 'provincia_nombre', 'departamento_nombre', 'latitud_radio', 'longitud_radio', 'anio'].map(col);

  const seen = new Set();
  const cells = new Map();
  const years = new Set();
  let total = 0;
  let noPlace = 0;
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const f = parseCsvLine(line);
    if (seen.has(f[cId])) continue;
    seen.add(f[cId]);
    total++;
    const lat = Number(f[cLat].replace(',', '.'));
    const lon = Number(f[cLon].replace(',', '.'));
    // Caja de Argentina continental con margen: lo de afuera (o vacío) no tiene lugar.
    if (!f[cLat] || !(lat < -21 && lat > -56 && lon < -53 && lon > -74)) {
      noPlace++;
      continue;
    }
    years.add(Number(f[cYear]));
    const [q, r] = hexAt(lat, lon);
    const key = `${q},${r}`;
    const c = cells.get(key) ?? { q, r, n: 0, places: new Map() };
    cells.set(key, c);
    c.n++;
    const place = `${f[cDept]} (${f[cProv].replace(/, Antártida.*$/, '').replace('Ciudad Autónoma de Buenos Aires', 'Ciudad de Buenos Aires')})`;
    c.places.set(place, (c.places.get(place) ?? 0) + 1);
  }

  const barrios = [];
  const out = [];
  for (const c of [...cells.values()].sort((a, b) => a.r - b.r || a.q - b.q)) {
    if (c.n < MIN_COUNT) continue;
    const top = [...c.places].sort((a, b) => b[1] - a[1])[0][0];
    let bi = barrios.indexOf(top);
    if (bi < 0) bi = barrios.push(top) - 1;
    out.push([c.q, c.r, c.n, bi]);
  }
  const ys = [...years].filter(Number.isFinite).sort((a, b) => a - b);
  const pack = {
    region: 'AR-HD',
    name: 'Argentina',
    kinds: ['homicide'],
    mode: 'count',
    generatedAt: new Date().toISOString(),
    years: ys,
    dataUntil: `${ys[ys.length - 1]}-12-31`,
    source: { name: 'Ministerio de Seguridad, SNIC (Sistema de Alerta Temprana de Homicidios Dolosos)', url: DATASET, license: 'CC BY 4.0' },
    grid: GRID,
    minCount: MIN_COUNT,
    barrios,
    /** [q, r, homicidios, índice del lugar (departamento y provincia)]; solo los de minCount o más. */
    cells: out,
  };
  writeFileSync(OUT, JSON.stringify(pack));
  const kb = (JSON.stringify(pack).length / 1024).toFixed(0);
  console.log(`${total} hechos (${noPlace} sin lugar), ${ys[0]}-${ys[ys.length - 1]}; ${out.length} hexágonos con ${MIN_COUNT} o más; ${kb} KB → ${OUT}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
