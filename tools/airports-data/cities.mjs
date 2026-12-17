#!/usr/bin/env node
/**
 * Ciudades del mundo de más de 5.000 habitantes para los avisos de llegada por tierra del modo grupo (TripWatch.java): fuera del país
 * elegido (o sin localidad de la app cerca) dice «Alan llegó a Valparaíso, Chile». Va dentro de la APK
 * (`app/android/app/src/main/assets/cities.txt`), así anda sin conexión y con la app cerrada.
 *
 * Fuente: GeoNames, `cities5000.zip` (https://download.geonames.org/export/dump/), CC BY 4.0: el crédito está en Licencias
 * (`licenses.credit.travel`) y en docs/FUENTES-DE-DATOS.md. Una línea por ciudad: `lat lon nombre país` (ISO 3166-1), con tabuladores.
 *
 * Uso: node tools/airports-data/cities.mjs <cities5000.txt>   (el .txt de adentro del zip)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../app/android/app/src/main/assets/cities.txt', import.meta.url));
const file = process.argv[2];
if (!file) throw new Error('Falta el archivo: node tools/airports-data/cities.mjs cities5000.txt');
const r3 = (n) => Math.round(Number(n) * 1e3) / 1e3;
const lines = (await readFile(file, 'utf8'))
  .split('\n')
  .map((l) => l.split('\t'))
  // 1 nombre, 4 lat, 5 lon, 8 país; sin barrios sueltos de una ciudad grande (PPLX).
  .filter((f) => f.length > 8 && f[1] && /^[A-Z]{2}$/.test(f[8]) && f[7] !== 'PPLX')
  .map((f) => [r3(f[4]), r3(f[5]), f[1].replace(/[\t\r\n]+/g, ' ').trim(), f[8]].join('\t'))
  .sort();
if (lines.length < 40_000) throw new Error(`muy pocas ciudades (${lines.length}): ¿cambió el formato de GeoNames?`);
await writeFile(OUT, lines.join('\n') + '\n');
console.log(`cities.txt: ${lines.length} ciudades`);
