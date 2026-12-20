#!/usr/bin/env node
/**
 * Zonas peligrosas, etapa 3: estado de Rio de Janeiro (pendiente 18; docs/investigaciones/zonas-peligrosas.md).
 *
 * Genera `crime-BR-RJ.json`, un paquete por zona de la capa «Delitos» con las 137 áreas de delegacia (CISP) del estado, sumando los
 * últimos tres años completos (hoy 2023-2025). La fuente no trae coordenadas, solo la CISP de cada hecho; por eso son polígonos y no
 * hexágonos, como en Montevideo.
 * - violent: robos en la calle (a peatones, de celulares y en colectivos), robos de vehículos y lesiones dolosas. En Brasil el «roubo» es
 *   siempre con violencia o amenaza (la rapiña de Uruguay).
 * - street: hurtos a peatones, en colectivos, de celulares y de bicicletas.
 * - homicide: CVLI (homicidios dolosos, latrocinios y lesiones seguidas de muerte); sin las muertes por intervención policial.
 *
 * Fuentes:
 * - ISP-RJ, «Estatísticas de segurança: série histórica mensal por área de delegacia» (BaseDPEvolucaoMensalCisp.csv). En el portal de
 *   datos abiertos del estado figura con la licencia ODC-PDDL (dominio público).
 * - Límites: ISP-RJ, «Bases cartográficas digitais: CISP, limites de 2019» (KML), y los nombres de cada área (Relacao_RISPxAISPxCISP.csv):
 *   sin licencia declarada, se usan con crédito.
 * - Población: IBGE, Censo 2022 (tabla 4709), por municipio.
 *
 * Color (lo hace el teléfono, crime.ts): hechos por km² del área contra la densidad que vive el vecino promedio (promedio de las densidades
 * de las áreas pesado por su población). La población del municipio se reparte entre sus áreas por superficie; un área de varios
 * municipios los suma enteros. Contra el promedio del estado (casi todo campo) se pintaban 60 de las 137.
 *
 * Uso: node tools/crime-data/rio.mjs [año final]   (con conexión la primera vez; todo queda en ~/vikarg-crime-work/rj).
 * Necesita ogr2ogr (GDAL) y unar (el KML viene en un RAR). Después: `npm run data-sizes` en app/.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsvLine } from './homicides.mjs';
import { flatRings, ogr } from './uruguay.mjs';

const DATA = fileURLToPath(new URL('../../app/public/data/', import.meta.url));
const WORK = join(homedir(), 'vikarg-crime-work', 'rj');
const ISP = 'https://www.ispdados.rj.gov.br/Arquivos';
const FILES = {
  stats: [`${ISP}/BaseDPEvolucaoMensalCisp.csv`, 'BaseDPEvolucaoMensalCisp.csv'],
  names: [`${ISP}/Relacao_RISPxAISPxCISP.csv`, 'rel.csv'],
  limits: [`${ISP}/CISPkml.rar`, 'CISPkml.rar'],
  pop: ['https://servicodados.ibge.gov.br/api/v3/agregados/4709/periodos/2022/variaveis/93?localidades=N6[N3[33]]', 'pop2022.json'],
};
const DATASET = 'https://www.dadosabertos.rj.gov.br/dataset/isp-estatisticas-de-seguranca-publica';
const LAST = Number(process.argv[2] ?? 2025);
const YEARS = [LAST - 2, LAST - 1, LAST];
const MIN_COUNT = 5;
/**
 * Grados: ~30 m en las áreas de menos de 100 km² (las de la ciudad, donde se mira de cerca) y ~250 m en las del interior, de cientos de km².
 * Con 40 m en todas el paquete pesaba 730 KB; así, unos 260 KB. Los islotes de menos de 0,1 km² se descartan.
 */
const TOLERANCE = { small: 0.0003, big: 0.0025, smallKm2: 100 };
const MIN_RING_KM2 = 0.1;
/** Superficie (km²) de un anillo plano [lon, lat, …], equirrectangular a la latitud de Rio. */
const ringKm2 = (r) => {
  let s = 0;
  for (let i = 0; i < r.length - 2; i += 2) s += r[i] * r[i + 3] - r[i + 2] * r[i + 1];
  return (Math.abs(s) / 2) * 111.32 * Math.cos((22.9 * Math.PI) / 180) * 110.57;
};
/** Columnas del ISP que suma cada grupo, en el orden de `kinds`. */
const KINDS = {
  violent: ['roubo_rua', 'roubo_veiculo', 'lesao_corp_dolosa'],
  street: ['furto_transeunte', 'furto_coletivo', 'furto_celular', 'furto_bicicleta'],
  homicide: ['cvli'],
};
/** El ISP escribe así algunos municipios que el IBGE escribe distinto. */
const IBGE_NAME = {
  'Barra do Pirai': 'Barra do Piraí',
  'Paty dos Alferes': 'Paty do Alferes',
  'Trajano de Morais': 'Trajano de Moraes',
  'Bom Jesus de Itabapoana': 'Bom Jesus do Itabapoana',
  'Conceição de Macabú': 'Conceição de Macabu',
};
const r5 = (x) => Math.round(x * 1e5) / 1e5;
const keepCount = (n) => (n >= MIN_COUNT ? n : 0);

async function fetchOnce([url, name]) {
  const path = join(WORK, name);
  if (existsSync(path)) return path;
  mkdirSync(WORK, { recursive: true });
  const res = await fetch(url, { headers: { 'User-Agent': 'VikArg-Prepping-Tools/1.0' } });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  return path;
}

/** Filas de un CSV con `;` (los municipios de un área de varios van entre comillas y separados por `;`). */
function readCsv(path, encoding) {
  const lines = readFileSync(path, encoding).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const head = parseCsvLine(lines[0], ';');
  return lines.slice(1).map((l) => Object.fromEntries(parseCsvLine(l, ';').map((v, i) => [head[i], v])));
}

async function main() {
  const paths = {};
  for (const [k, f] of Object.entries(FILES)) paths[k] = await fetchOnce(f);
  const kml = join(WORK, 'cisp', 'CISPkml', 'cisp.kml');
  if (!existsSync(kml)) execFileSync('unar', ['-q', '-o', join(WORK, 'cisp'), paths.limits]);

  const zones = new Map();
  for (const f of ogr(kml).features) {
    const id = Number(f.properties.CISP);
    if (zones.has(id)) throw new Error(`CISP repetida: ${id}`);
    zones.set(id, { id, km2: f.properties.areakm2, geometry: f.geometry, n: [0, 0, 0], munis: null, name: '' });
  }
  for (const r of readCsv(paths.names, 'utf8')) {
    const z = zones.get(Number(r.CISP));
    if (z) z.name = `${r['Unidade Territorial'].trim()} (${z.id}ª DP)`;
  }

  const kinds = Object.keys(KINDS);
  for (const r of readCsv(paths.stats, 'latin1')) {
    if (!YEARS.includes(Number(r.ano))) continue;
    const z = zones.get(Number(r.cisp));
    if (!z) throw new Error(`CISP ${r.cisp} sin límite en el KML de 2019`);
    kinds.forEach((k, i) => (z.n[i] += KINDS[k].reduce((s, c) => s + Number(r[c] || 0), 0)));
    z.munis ??= r.munic.split(';').map((m) => IBGE_NAME[m.trim()] ?? m.trim());
  }

  // Población del área: la del municipio repartida por superficie entre sus áreas; un área de varios municipios los suma.
  const pop = new Map(JSON.parse(readFileSync(paths.pop, 'utf8'))[0].resultados[0].series.map((s) => [s.localidade.nome.replace(/ - RJ$/, ''), Number(s.serie['2022'])]));
  const all = [...zones.values()];
  const muniKm2 = new Map();
  for (const z of all) if (z.munis?.length === 1) muniKm2.set(z.munis[0], (muniKm2.get(z.munis[0]) ?? 0) + z.km2);
  for (const z of all) {
    if (!z.munis) throw new Error(`CISP ${z.id} sin datos en ${YEARS.join('-')}`);
    for (const m of z.munis) if (!pop.has(m)) throw new Error(`Municipio sin población del IBGE: ${m}`);
    z.pop = z.munis.length === 1 ? (pop.get(z.munis[0]) * z.km2) / muniKm2.get(z.munis[0]) : z.munis.reduce((s, m) => s + pop.get(m), 0);
  }
  const popTotal = all.reduce((s, z) => s + z.pop, 0);
  const ref = (i) => r5(all.reduce((s, z) => s + (z.n[i] / z.km2) * z.pop, 0) / popTotal);

  const pack = {
    region: 'BR-RJ',
    name: 'Estado de Rio de Janeiro',
    kinds,
    zoneUnit: 'delegacia',
    generatedAt: new Date().toISOString(),
    years: YEARS,
    dataUntil: `${LAST}-12-31`,
    source: { name: 'Instituto de Segurança Pública (ISP-RJ); población: IBGE (Censo 2022)', url: DATASET, license: 'ODC-PDDL (dominio público); límites de las delegacias: ISP-RJ, sin licencia declarada' },
    minCount: MIN_COUNT,
    mode: 'density',
    cells: [],
    barrios: [],
    totals: Object.fromEntries(kinds.map((k, i) => [k, all.reduce((s, z) => s + z.n[i], 0)])),
    refDensity: Object.fromEntries(kinds.map((k, i) => [k, ref(i)])),
    zones: all.sort((a, b) => a.id - b.id).map((z) => ({ name: z.name, km2: Math.round(z.km2 * 100) / 100, n: z.n.map(keepCount), rings: flatRings(z.geometry, z.km2 < TOLERANCE.smallKm2 ? TOLERANCE.small : TOLERANCE.big).filter((r) => ringKm2(r) >= MIN_RING_KM2) })),
  };
  const text = JSON.stringify(pack);
  writeFileSync(join(DATA, 'crime-BR-RJ.json'), text);
  console.log(`crime-BR-RJ.json: ${pack.zones.length} áreas, ${JSON.stringify(pack.totals)}, referencia por km² ${JSON.stringify(pack.refDensity)}, ${(text.length / 1024).toFixed(0)} KB`);
  // Autocontrol: las 137 áreas, con nombre, forma y población que cierra con el censo.
  if (pack.zones.length !== 137) throw new Error(`Se esperaban 137 áreas: ${pack.zones.length}`);
  for (const z of pack.zones) if (!z.rings.length || !z.name) throw new Error(`${z.name}: sin polígono o sin nombre`);
  const censo = [...pop.values()].reduce((s, p) => s + p, 0);
  if (Math.abs(popTotal - censo) > 1) throw new Error(`La población repartida (${popTotal}) no da la del censo (${censo})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
