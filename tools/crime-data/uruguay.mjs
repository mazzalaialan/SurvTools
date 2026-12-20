#!/usr/bin/env node
/**
 * Zonas peligrosas, etapa 2: Montevideo (pendiente 18; docs/investigaciones/zonas-peligrosas.md).
 *
 * Genera dos paquetes de la capa «Delitos», por zona oficial y no por hexágono, porque la fuente no trae coordenadas:
 * - `crime-UY-MVD.json`: violentos (rapiñas y lesiones) y en la calle (hurtos, sin los de vehículos ni los de casas) por barrio (62).
 * - `crime-UY-HD.json`: homicidios dolosos por seccional policial (25; la base de homicidios no trae el barrio).
 * Los dos suman los últimos tres años completos (hoy 2023-2025).
 *
 * Fuentes:
 * - Ministerio del Interior, «Delitos denunciados en el Uruguay» (catalogodatos.gub.uy), Licencia de Datos Abiertos - Uruguay: pide citar
 *   proveedor, licencia y conjunto, y decir qué se cambió (acá: se cuenta por barrio o seccional y año; no se copia ningún evento).
 * - Barrios: INE, «Unidades geoestadísticas Censo 2023» (barrios_mvd_23_pg, con superficie y población del censo): «el uso es libre,
 *   citando como fuente al INE».
 * - Seccionales: Ministerio del Interior, «Seccionales policiales» (KML del mismo catálogo, misma licencia).
 *
 * Privacidad: el CSV de homicidios trae edad, sexo, nacionalidad y antecedentes de cada víctima, y el de otros delitos la fecha y la hora de
 * cada evento. Nada de eso sale de acá: solo cuántos hechos hubo en cada zona en los tres años. Menos de 5 se guarda como 0.
 *
 * Color (lo hace el teléfono, crime.ts): hechos por km² de la zona contra `refDensity` del grupo.
 * - Barrios: la densidad que vive el vecino promedio (promedio de las densidades de los barrios pesado por su población del Censo 2023).
 *   El promedio de todo el departamento no sirve: la mitad de Montevideo es campo y con él 38 de los 62 barrios daban 2 veces o más.
 * - Seccionales (homicidios): el promedio del departamento (homicidios / superficie). Los homicidios se concentran en la periferia y no en el
 *   centro, y así quedan arriba las seccionales del Cerro, Casavalle y Piedras Blancas (la población por seccional no está publicada).
 *
 * Uso: node tools/crime-data/uruguay.mjs [año final]   (con conexión la primera vez; todo queda en ~/vikarg-crime-work/uy).
 * Necesita ogr2ogr (GDAL) para leer el GeoPackage del INE y el KML. Después: `npm run data-sizes` en app/.
 */

import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { simplify } from '../lib/limits.mjs';
import { parseCsvLine } from './homicides.mjs';

const DATA = fileURLToPath(new URL('../../app/public/data/', import.meta.url));
const WORK = join(homedir(), 'vikarg-crime-work', 'uy');
const MI = 'https://catalogodatos.gub.uy/dataset/999f2edc-5ef5-4d41-bed7-824a5635ea8d/resource';
const FILES = {
  otros: [`${MI}/4d76b716-a06a-45dd-ba1c-01fc6d88ee99/download/otros-delitos-2.csv`, 'otros.csv'],
  homicidios: [`${MI}/5ed98add-f127-4377-b529-aa8ad35b77e3/download/homicidios_dolosos_consumados.csv`, 'homicidios.csv'],
  seccionales: [
    'https://catalogodatos.gub.uy/dataset/0d3f05e1-f5b9-45aa-9a3c-5dde755e9fee/resource/4b7423bf-a1c2-49a5-9c36-7e5944d0e7f6/download/seccionalespoliciales-kml.kml',
    'seccionales.kml',
  ],
  ine: ['https://www5.ine.gub.uy/documents/CENSO%202023/Cartografia/Vectoriales/Unidades%20Geoestadisticas%20Censo%202023.zip', 'ine/ug.zip'],
};
const DATASET = 'https://catalogodatos.gub.uy/dataset/ministerio-del-interior-delitos_denunciados_en_el_uruguay';
const LICENSE = 'Licencia de Datos Abiertos - Uruguay';
const LAST = Number(process.argv[2] ?? 2025);
const YEARS = [LAST - 2, LAST - 1, LAST];
const MIN_COUNT = 5;
/** Grados: ~20 m, alcanza para ver el borde de un barrio sobre las calles. */
const TOLERANCE = 0.0002;
const r5 = (x) => Math.round(x * 1e5) / 1e5;

async function fetchOnce([url, name]) {
  const path = join(WORK, name);
  if (existsSync(path)) return path;
  mkdirSync(join(path, '..'), { recursive: true });
  const res = await fetch(url, { headers: { 'User-Agent': 'VikArg-Prepping-Tools/1.0' } });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  return path;
}

export const ogr = (src) => JSON.parse(execFileSync('ogr2ogr', ['-f', 'GeoJSON', '-t_srs', 'EPSG:4326', '/vsistdout/', src], { maxBuffer: 1 << 30 }).toString());

/** «PASO DE LA ARENA» → «Paso de la Arena». */
export function titleCase(s) {
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i && ['de', 'del', 'la', 'las', 'los', 'y'].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/** Anillos exteriores de un Polygon, MultiPolygon o GeometryCollection. */
function outerRings(g) {
  if (g.type === 'Polygon') return [g.coordinates[0]];
  if (g.type === 'MultiPolygon') return g.coordinates.map((p) => p[0]);
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(outerRings);
  return [];
}

/** Anillos simplificados y planos [lon, lat, …]; se descartan los que quedan en menos de 4 puntos (islotes). */
export const flatRings = (g, tolerance = TOLERANCE) =>
  outerRings(g)
    .map((r) => simplify(r.map((p) => [p[0], p[1]]), tolerance))
    .filter((r) => r.length >= 4)
    .map((r) => r.flatMap(([lon, lat]) => [r5(lon), r5(lat)]));

/** Superficie en km² de una geometría (proyección equirrectangular local; alcanza para Montevideo). */
export function areaKm2(g) {
  const kx = 111.32 * Math.cos((34.85 * Math.PI) / 180);
  const ring = (r) => Math.abs(r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + x1 * kx * y2 * 110.57 - x2 * kx * y1 * 110.57; }, 0)) / 2;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : g.geometries.flatMap((x) => (x.type === 'Polygon' ? [x.coordinates] : x.coordinates));
  return polys.reduce((s, p) => s + ring(p[0]) - p.slice(1).reduce((h, r) => h + ring(r), 0), 0);
}

const keepCount = (n) => (n >= MIN_COUNT ? n : 0);

async function main() {
  const paths = {};
  for (const [k, f] of Object.entries(FILES)) paths[k] = await fetchOnce(f);

  // Barrios del INE (Censo 2023). El Ministerio escribe «MANGA RURAL» donde el INE abrevia «MANGA RUR.».
  const barrios = ogr(`/vsizip/${paths.ine}/barrios_mvd_23_pg.gpkg`)
    .features.filter((f) => f.properties.NOMBARRIOINE && f.properties.POB_TOT_23 != null)
    .map((f) => ({ key: f.properties.NOMBARRIOINE.replace('MANGA RUR.', 'MANGA RURAL'), km2: f.properties.AREA_KM2, pop: f.properties.POB_TOT_23, geometry: f.geometry, n: [0, 0] }));
  const byBarrio = new Map(barrios.map((b) => [b.key, b]));

  // Seccionales de Montevideo (el KML guarda los campos en una tabla HTML dentro de la descripción).
  const field = (desc, name) => desc.match(new RegExp(`<td>${name}</td>\\s*<td>([^<]*)</td>`))?.[1].trim();
  const secc = new Map();
  for (const f of ogr(paths.seccionales).features) {
    const d = f.properties.description ?? '';
    if (field(d, 'DEPARTAMEN') !== 'MONTEVIDEO') continue;
    const key = `SECCIONAL ${field(d, 'SECCION')}`;
    if (secc.has(key)) throw new Error(`Seccional repetida: ${key}`);
    secc.set(key, { key, km2: areaKm2(f.geometry), geometry: f.geometry, n: [0] });
  }

  // Otros delitos (383 MB): de a una línea.
  let lost = 0;
  const lines = createInterface({ input: createReadStream(paths.otros, 'utf8'), crlfDelay: Infinity });
  let head = null;
  for await (const raw of lines) {
    const f = raw.replace(/^﻿/, '').split(';');
    if (!head) {
      head = Object.fromEntries(f.map((h, i) => [h, i]));
      for (const c of ['DELITO', 'VICT_HUR', 'AÑO', 'DEPTO', 'BARRIO_MONTEVIDEO']) if (!(c in head)) throw new Error(`Falta la columna ${c}`);
      continue;
    }
    if (f[head.DEPTO] !== 'MONTEVIDEO' || !YEARS.includes(Number(f[head.AÑO]))) continue;
    const delito = f[head.DELITO];
    const hurto = f[head.VICT_HUR];
    const kind = delito === 'RAPIÑA' || delito === 'LESIONES' ? 0 : delito === 'HURTO' && !['DE VEHICULO', 'EN INT. DE VEHICULO', 'CASA DE FAMILIA'].includes(hurto) ? 1 : -1;
    if (kind < 0) continue;
    const b = byBarrio.get(f[head.BARRIO_MONTEVIDEO]);
    if (b) b.n[kind]++;
    else lost++;
  }

  // Homicidios (por víctima: cada fila es un homicidio).
  const hl = readFileSync(paths.homicidios, 'utf8').replace(/^﻿/, '').split('\n');
  const hh = parseCsvLine(hl[0]);
  const [cDep, cJur, cYear] = ['DEPARTAMENTO', 'JURISDICCION', 'AÑO'].map((c) => {
    const i = hh.indexOf(c);
    if (i < 0) throw new Error(`Homicidios: falta la columna ${c}`);
    return i;
  });
  let hLost = 0;
  for (const line of hl.slice(1)) {
    if (!line.trim()) continue;
    const f = parseCsvLine(line);
    if (f[cDep] !== 'MONTEVIDEO' || !YEARS.includes(Number(f[cYear]))) continue;
    const s = secc.get(f[cJur]);
    if (s) s.n[0]++;
    else hLost++;
  }

  const pop = barrios.reduce((s, b) => s + b.pop, 0);
  const refBarrio = (k) => r5(barrios.reduce((s, b) => s + (b.n[k] / b.km2) * b.pop, 0) / pop);
  const seccAll = [...secc.values()];
  const common = {
    generatedAt: new Date().toISOString(),
    years: YEARS,
    dataUntil: `${LAST}-12-31`,
    source: { name: 'Ministerio del Interior de Uruguay («Delitos denunciados en el Uruguay»); límites: INE (Censo 2023) y Ministerio del Interior', url: DATASET, license: LICENSE },
    minCount: MIN_COUNT,
    mode: 'density',
    cells: [],
    barrios: [],
  };
  const zone = (name, z) => ({ name, km2: Math.round(z.km2 * 100) / 100, n: z.n.map(keepCount), rings: flatRings(z.geometry) });
  const mvd = {
    region: 'UY-MVD',
    name: 'Montevideo',
    kinds: ['violent', 'street'],
    zoneUnit: 'barrio',
    ...common,
    totals: { violent: barrios.reduce((s, b) => s + b.n[0], 0), street: barrios.reduce((s, b) => s + b.n[1], 0) },
    refDensity: { violent: refBarrio(0), street: refBarrio(1) },
    zones: barrios.sort((a, b) => a.key.localeCompare(b.key)).map((b) => zone(titleCase(b.key), b)),
  };
  const hdTotal = seccAll.reduce((s, z) => s + z.n[0], 0);
  const hd = {
    region: 'UY-HD',
    name: 'Montevideo',
    kinds: ['homicide'],
    zoneUnit: 'seccional',
    ...common,
    totals: { homicide: hdTotal },
    refDensity: { homicide: r5(hdTotal / seccAll.reduce((s, z) => s + z.km2, 0)) },
    zones: seccAll.sort((a, b) => Number(a.key.split(' ')[1]) - Number(b.key.split(' ')[1])).map((z) => zone(titleCase(z.key), z)),
  };
  for (const [file, pack] of [['crime-UY-MVD.json', mvd], ['crime-UY-HD.json', hd]]) {
    const text = JSON.stringify(pack);
    writeFileSync(join(DATA, file), text);
    console.log(`${file}: ${pack.zones.length} zonas, ${JSON.stringify(pack.totals)}, referencia por km² ${JSON.stringify(pack.refDensity)}, ${(text.length / 1024).toFixed(0)} KB`);
  }
  console.log(`${YEARS.join('-')}: ${lost} delitos sin barrio («SIN CLASIFICAR»), ${hLost} homicidios fuera de las 25 seccionales`);
  // Autocontrol: los 62 barrios y las 25 seccionales, y ninguna zona sin forma.
  if (barrios.length !== 62 || secc.size !== 25) throw new Error(`Se esperaban 62 barrios y 25 seccionales: ${barrios.length}, ${secc.size}`);
  for (const z of [...mvd.zones, ...hd.zones]) if (!z.rings.length) throw new Error(`${z.name}: sin polígono`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
