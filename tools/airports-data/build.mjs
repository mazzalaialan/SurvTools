#!/usr/bin/env node
/**
 * Aeropuertos del mundo para los avisos de llegada del modo grupo (TripWatch.java): un vuelo de un aeropuerto a otro dice «llegó del
 * aeropuerto EZE a MDZ» o, si cambió de país, «aterrizó en Madrid (MAD), España». Va dentro de la APK (`app/android/app/src/main/assets/airports.txt`),
 * así anda sin conexión y con la app cerrada, en cualquier país (también los que la app no tiene).
 *
 * Fuente: OurAirports (https://ourairports.com/data/), dominio público (Unlicense). Solo los que tienen código IATA, vuelos regulares
 * (`scheduled_service=yes`) y no están cerrados. Una línea por aeropuerto: `lat lon IATA país ciudad` (país ISO 3166-1, dos letras; la ciudad puede faltar), con tabuladores.
 *
 * Uso: node tools/airports-data/build.mjs [airports.csv]   (sin archivo, lo baja)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const URL_CSV = 'https://davidmegginson.github.io/ourairports-data/airports.csv';
const OUT = fileURLToPath(new URL('../../app/android/app/src/main/assets/airports.txt', import.meta.url));

/** CSV con comillas (los nombres tienen comas). */
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const file = process.argv[2];
const text = file ? await readFile(file, 'utf8') : await (await fetch(URL_CSV)).text();
const [head, ...rows] = parseCsv(text);
const col = Object.fromEntries(head.map((h, i) => [h, i]));
const r4 = (n) => Math.round(Number(n) * 1e4) / 1e4;
const lines = rows
  .filter((r) => /^[A-Z]{3}$/.test(r[col.iata_code] ?? '') && r[col.scheduled_service] === 'yes' && r[col.type] !== 'closed' && /^[A-Z]{2}$/.test(r[col.iso_country] ?? ''))
  .map((r) => [r4(r[col.latitude_deg]), r4(r[col.longitude_deg]), r[col.iata_code], r[col.iso_country], (r[col.municipality] ?? '').replace(/[\t\n\r]+/g, ' ').trim()].join('\t'))
  .sort();
if (lines.length < 3000) throw new Error(`muy pocos aeropuertos (${lines.length}): ¿cambió el formato de OurAirports?`);
await writeFile(OUT, lines.join('\n') + '\n');
console.log(`airports.txt: ${lines.length} aeropuertos`);
