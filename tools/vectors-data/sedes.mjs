#!/usr/bin/env node
/**
 * Sedes municipales de Brasil para la capa de enfermedades por mosquitos (InfoDengue): genera server/src/vectors/sedes.json con el
 * código IBGE de 7 dígitos, el nombre, la UF y las coordenadas de la sede de cada municipio de los estados que lee el servidor.
 *
 * Fuente: IBGE, Localidades 2022 (publicada el 2025-11-19), shapefile
 * https://geoftp.ibge.gov.br/organizacao_do_territorio/estrutura_territorial/localidades/Localidades_do_Brasil/2022/Localidades_Brasil_shp.zip
 * El índice del FTP dice «Todos os arquivos aqui disponíveis são públicos» y no declara licencia: se usa con crédito al IBGE
 * (política del proyecto). Consultado el 2026-12-03.
 *
 * Se lee solo el .dbf (las coordenadas vienen en LAT_LOCALI y LONG_LOCAL) y se filtran las filas con SCT_LOCALI = «Sede Municipal».
 *
 * Uso: descomprimir el zip y pasar el .dbf:
 *   node tools/vectors-data/sedes.mjs /ruta/BR_localidades_2022.dbf
 */
import { readFileSync, writeFileSync } from 'node:fs';

/** Los estados que se cargan: el sur (RS, SC, PR) y Mato Grosso do Sul, vecinos de Argentina, Paraguay y Uruguay. */
const UFS = ['RS', 'SC', 'PR', 'MS'];
const OUT = new URL('../../server/src/vectors/sedes.json', import.meta.url);

/** Lector mínimo de dBASE III: encabezado, descriptores de campo y registros de largo fijo (texto en UTF-8, según el .cpg). */
function readDbf(buf) {
  const count = buf.readUInt32LE(4);
  const headerLen = buf.readUInt16LE(8);
  const recordLen = buf.readUInt16LE(10);
  const fields = [];
  for (let off = 32; buf[off] !== 0x0d; off += 32) {
    const name = buf.toString('latin1', off, off + 11).replace(/\0.*$/, '');
    fields.push({ name, len: buf[off + 16] });
  }
  const rows = [];
  for (let i = 0; i < count; i++) {
    let off = headerLen + i * recordLen;
    if (buf[off] === 0x2a) continue; // borrado
    off += 1;
    const row = {};
    for (const f of fields) {
      row[f.name] = buf.toString('utf8', off, off + f.len).trim();
      off += f.len;
    }
    rows.push(row);
  }
  return rows;
}

const path = process.argv[2];
if (!path) {
  console.error('Uso: node tools/vectors-data/sedes.mjs BR_localidades_2022.dbf');
  process.exit(1);
}
const rows = readDbf(readFileSync(path));
const sedes = rows
  .filter((r) => r.SCT_LOCALI === 'Sede Municipal' && UFS.includes(r.SIGLA_UF))
  .map((r) => ({ c: r.CD_MUN, n: r.NM_MUN, uf: r.SIGLA_UF, lat: Math.round(Number(r.LAT_LOCALI) * 1e4) / 1e4, lon: Math.round(Number(r.LONG_LOCAL) * 1e4) / 1e4 }))
  .filter((s) => /^\d{7}$/.test(s.c) && s.lat < -5 && s.lat > -35 && s.lon < -40 && s.lon > -60)
  .sort((a, b) => a.c.localeCompare(b.c));
const byUf = Object.fromEntries(UFS.map((uf) => [uf, sedes.filter((s) => s.uf === uf).length]));
if (new Set(sedes.map((s) => s.c)).size !== sedes.length) throw new Error('códigos IBGE repetidos');
writeFileSync(
  OUT,
  JSON.stringify({ source: 'IBGE, Localidades 2022 (sedes municipais)', date: '2026-12-03', ufs: UFS, sedes }).replace(/\},\{/g, '},\n{') + '\n',
);
console.log(`${sedes.length} sedes`, byUf);
