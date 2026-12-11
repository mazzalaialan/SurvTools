#!/usr/bin/env node
/**
 * Geología fina de Chile para el servidor: las cartas 1:100.000 y 1:250.000 de SERNAGEOMIN (Geología Básica), juntas en un solo archivo
 * que el servidor sirve por teselas de 0,4° como el detalle de los otros países (server/src/layers/geology-cl.ts). No va en la app ni en
 * el repositorio: pesa unos MB y es de uso no comercial.
 *
 * Fuente: catálogo de publicaciones geológicas de SERNAGEOMIN (https://www.sernageomin.cl/doctransparencia/Productos/
 * Paquetes_Mapas_OSIG/<carta>.zip|rar), bajado el 2026-12-10: 103 cartas, casi todas del norte. El servidor no manda el certificado
 * intermedio: se baja con el de GlobalSign sumado (ver build-cl.mjs). Licencia: «solo uso no comercial», como la base 1:1.000.000: en una
 * copia paga no se usa. Crédito: «SERNAGEOMIN, Cartas geológicas 1:100.000 y 1:250.000».
 *
 * Cada carta trae la capa de unidades geológicas (GB_UNIDAD_GEO_P) en uno de tres formatos, con nombres de campo que cambian de una
 * época a otra (se prueban todos los conocidos):
 *  - shapefile con los campos ya traducidos (d_PERIODO_, d_AMBIENTE…) o con el texto directo (PERIODO_MA, EPOCA_ESTR…);
 *  - File Geodatabase (.gdb);
 *  - cartas viejas (M23, M27, M117, M123, M56, M57): GB_UNIDAD_GEO.shp sin atributos y la tabla en una base Access (Atributos.mdb), que
 *    se cruza por INT_ORIG. Las cuatro sin .prj están en UTM 19 S WGS84: el marco de la carta cae justo en el medio grado así (con PSAD56
 *    o SAD69 se corre 40 m).
 * La edad sale de los campos de época y período; si la carta no los trae, de la nota («Edad= …») y, por último, de las mayúsculas del
 * código de la unidad (Q, Pl, M, K, J…), que es la convención de las cartas chilenas.
 *
 * Requiere GDAL (ogr2ogr) y mdbtools (mdb-export): `sudo apt install gdal-bin mdbtools`.
 * Uso: node tools/geology-data/build-cl-sheets.mjs <carpeta con x/<carta>/ descomprimidas y sheets.tsv> <salida .json.gz>
 * Deja un GeoJSON por carta en <carpeta>/out (caché: se borra para rehacerla).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { flatPolys } from '../../server/src/layers/simplify.ts';
import { edades, tildes } from './cl-common.mjs';

/** Las mismas tolerancias que el detalle del servidor (~130 m). */
const TOL = 0.0012;
const MIN_AREA = 2e-8;

const [dir, outFile] = process.argv.slice(2);
if (!dir || !outFile) throw new Error('uso: build-cl-sheets.mjs <carpeta de cartas> <salida .json.gz>');

/** Todos los archivos bajo una carpeta. */
function walk(d) {
  return readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? (f.toLowerCase().endsWith('.gdb') ? [p] : [p, ...walk(p)]) : [p];
  });
}

/** CSV de mdb-export (comillas dobles, comas). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let f = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...rest] = rows;
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** Pasa la capa de unidades de una carta a GeoJSON en grados (una línea por polígono), con su tabla de Access si la tiene. */
function convert(code) {
  const out = join(dir, 'out', `${code}.geojsonl`);
  const attrs = join(dir, 'out', `${code}.attr.csv`);
  const files = walk(join(dir, 'x', code));
  const find = (re) => files.find((f) => re.test(f.split('/').pop()));
  const shpP = find(/^GB_UNIDAD_GEO_P\.shp$/i);
  const gdb = files.find((f) => /\.gdb$/i.test(f));
  const shpOld = find(/^GB_UNIDAD_GEO\.shp$/i);
  const mdb = find(/\.mdb$/i);
  if (!existsSync(out)) {
    const args = ['-f', 'GeoJSONSeq', '-t_srs', 'EPSG:4326', '-simplify', '40', '-lco', 'COORDINATE_PRECISION=5', out];
    // SHAPE_RESTORE_SHX: la M310 trae el índice .shx roto.
    const env = { ...process.env, SHAPE_RESTORE_SHX: 'YES' };
    if (shpP) execFileSync('ogr2ogr', [...args, shpP], { env, stdio: 'pipe' });
    else if (gdb) execFileSync('ogr2ogr', [...args, gdb, 'GB_UNIDAD_GEO_P'], { env, stdio: 'pipe' });
    else if (shpOld) {
      const prj = existsSync(shpOld.replace(/\.shp$/i, '.prj'));
      execFileSync('ogr2ogr', [...(prj ? [] : ['-s_srs', 'EPSG:32719']), ...args, shpOld], { env, stdio: 'pipe' });
    } else return null;
  }
  if (!shpP && !gdb && mdb && !existsSync(attrs)) writeFileSync(attrs, execFileSync('mdb-export', [mdb, 'GB_UNIDAD_GEO']));
  const table = existsSync(attrs) ? new Map(parseCsv(readFileSync(attrs, 'utf8')).map((r) => [r.INT_ORIG, r])) : null;
  return readFileSync(out, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const f = JSON.parse(l);
      return { props: table ? { ...f.properties, ...table.get(f.properties.INT_ORIG) } : f.properties, geometry: f.geometry };
    });
}

/** Primer valor con texto entre varios nombres de campo; los códigos sin traducir (T-PERIODO-2, GB-AMBSED-11) no cuentan. */
const pick = (p, ...keys) => {
  for (const k of keys) {
    const v = String(p[k] ?? '').trim();
    if (v && !/^(T|GB|RX|TP)-[A-Z-]+-?\d+$/i.test(v)) return v;
  }
  return '';
};
const sentence = (s) => (s && s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

/** Edad por las mayúsculas del código (Q, PlH, MP, Ki…): de la más vieja a la más nueva. */
const CODE_AGES = [
  ['Pz', 'Paleozoico'], ['Pl', 'Pleistoceno'], ['Pa', 'Paleoceno'], ['Pe', 'Pérmico'], ['S', 'Silúrico'], ['Tr', 'Triásico'], ['Q', 'Cuaternario'], ['H', 'Holoceno'], ['M', 'Mioceno'],
  ['O', 'Oligoceno'], ['E', 'Eoceno'], ['K', 'Cretácico'], ['J', 'Jurásico'], ['C', 'Carbonífero'], ['D', 'Devónico'], ['T', 'Terciario'],
];
export function codeAges(code) {
  const ages = [];
  let s = String(code ?? '').trim();
  while (s) {
    const hit = CODE_AGES.find(([k]) => s.startsWith(k));
    // P solo: Plioceno después de Mioceno (MP, MPl…); en otro lugar es ambiguo (Pérmico, Paleoceno) y se deja.
    if (!hit && s[0] === 'P' && ages.at(-1) === 'Mioceno') { ages.push('Plioceno'); s = s.slice(1); continue; }
    if (!hit) break;
    ages.push(hit[1]);
    s = s.slice(hit[0].length);
  }
  return ages;
}

/** Unidad de la carta: nombre con su código, ambiente y edad, con los campos de cualquiera de las versiones. */
export function sheetUnit(p, scale) {
  let code = pick(p, 'CODIGO');
  let name = pick(p, 'NOMBRE', 'NOMBRE_UNI', 'NOMBRE_UNIDAD');
  const old = pick(p, 'MAP_UNIT', 'UNIDAD_GEOLOGICA'); // «M23.Jigf(a) Plutón Flamenco (granodioritas)»
  if (!name && old) {
    const m = /^M\d+\.(\S+)\s+(.*)$/.exec(old);
    if (m) [code, name] = [m[1], m[2]];
    else name = old.replace(/^M\d+\./, '');
  }
  // El mar y los huecos sin mapear vienen como unidades en algunas cartas: se dejan sin pintar.
  if (!name || /^(oc[eé]ano|sin informaci[oó]n)/i.test(name)) return null;
  const amb = pick(p, 'd_AMBIENTE', 'AMBIENTE', 'AMBIENTE_GEOL_GICO', 'd_STP_UNID', 'STP_UNIDAD', 'd_SUBTIPO', 'SUBTIPO_DE', 'SUBTIPO_DESC');
  const rock = pick(p, 'TIPO_DE_ROCA');
  const litho = tildes(sentence(amb)) + (rock ? `${amb ? ': ' : ''}${rock}` : '');
  const max = `${pick(p, 'd_EDAD_EST', 'EDAD_ESTRA', 'EDAD_ESTRAT_MAX', 'EDAD_ESTRAT___MAX', 'EDAD_ESTRATIGRAFICA_MAX')} ${pick(p, 'd_EPOCA_ES', 'EPOCA_ESTR', 'EPOCA_ESTRAT_MAX')} ${pick(p, 'd_PERIODO_', 'PERIODO_MA', 'PERIODO_MAX')}`;
  const min = `${pick(p, 'd_EDAD_E_1', 'EDAD_EST_1', 'EDAD_T_MIN', 'EDAD_ESTRAT_MIN', 'EDAD_ESTRAT___MIN', 'EDAD_ESTRATIGRAFICA_MIN')} ${pick(p, 'd_EPOCA__1', 'EPOCA_ES_1', 'EPOCAT_MIN', 'EPOCA_ESTRAT_MIN')} ${pick(p, 'd_PERIODO1', 'PERIODO_MI', 'PERIODO_MIN')}`;
  let from = edades(max)[0] ?? edades(min)[0] ?? '';
  let to = edades(min)[0] ?? edades(max)[0] ?? '';
  if (!from && !to) {
    const nota = /edad\s*=\s*([^.;]*(\.[^;]*)?)/i.exec(pick(p, 'NOTA', 'OBSERVACIO', 'OBSERVACION'))?.[1] ?? '';
    const n = edades(nota);
    const c = codeAges(code);
    const ages = n.length ? n : c;
    from = ages[0] ?? '';
    to = ages.at(-1) ?? '';
  }
  return { name: tildes(code ? `${name} (${code})` : name), litho, from, to, scale };
}

const sheets = readFileSync(join(dir, 'sheets.tsv'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => l.split('\t'));
mkdirSync(join(dir, 'out'), { recursive: true });
const units = [];
const byKey = new Map();
const polys = [];
const report = { cartas: 0, sinDatos: [], sinEdad: 0, porCodigo: 0 };
for (const [code, escala] of sheets) {
  const feats = convert(code);
  if (!feats) { report.sinDatos.push(code); continue; }
  report.cartas++;
  const scale = Number(escala.replace(/\D/g, '').slice(1)) || 100000; // «1:100.000» → 100000
  for (const { props, geometry } of feats) {
    // La escala de la carta (la M117 figura como 1:100.000 en el catálogo y es 1:250.000).
    const unit = sheetUnit(props, [100000, 250000].includes(Number(props.ESCALA)) ? Number(props.ESCALA) : scale);
    if (!unit || !geometry) continue;
    if (!unit.from) report.sinEdad++;
    const key = JSON.stringify(unit);
    let u = byKey.get(key);
    if (u === undefined) byKey.set(key, (u = units.push(unit) - 1));
    for (const p of flatPolys(geometry, TOL, MIN_AREA)) {
      const xs = p[0].filter((_, i) => i % 2 === 0);
      const ys = p[0].filter((_, i) => i % 2 === 1);
      polys.push({ u, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], p });
    }
  }
}
const data = {
  generatedAt: new Date().toISOString().slice(0, 10),
  source: 'SERNAGEOMIN, Cartas geológicas 1:100.000 y 1:250.000 (Chile); solo uso no comercial',
  units,
  polys,
};
const json = JSON.stringify(data);
writeFileSync(outFile, gzipSync(json));
console.log(`${report.cartas} cartas, ${units.length} unidades, ${polys.length} polígonos; ${(json.length / 1e6).toFixed(1)} MB (${(statSync(outFile).size / 1e6).toFixed(1)} MB comprimido)`);
const sinEdad = units.filter((u) => !u.from);
console.log(`sin datos: ${report.sinDatos.join(' ') || '—'}; unidades sin edad: ${sinEdad.length}`, sinEdad.slice(0, 15).map((u) => u.name));
