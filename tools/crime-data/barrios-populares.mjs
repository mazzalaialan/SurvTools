#!/usr/bin/env node
/**
 * Barrios populares y conjuntos habitacionales de la Argentina, Chile y Uruguay (pendiente 18; fuentes y decisiones del dueño del
 * 2026-12-07 en docs/investigaciones/zonas-peligrosas.md). Genera `app/public/data/popular-<país>.json`, uno por país (va con los datos de
 * ese país): el contorno, el nombre y la clase oficial de cada uno, para la capa «Barrios populares» del mapa sin conexión. No lleva nada
 * más (ni familias, ni servicios, ni personas).
 *
 * Fuentes de la Argentina:
 * 1. RENABAP (Registro Nacional de Barrios Populares, datos.gob.ar, Creative Commons Attribution): villas y asentamientos de todo el
 *    país, salvo la Ciudad de Buenos Aires, que sale de 2.
 * 2. BA Data «Barrios populares» (Ministerio de Desarrollo Humano y Hábitat de la Ciudad, CC-BY-2.5-AR): villas, asentamientos, núcleos
 *    habitacionales transitorios, conjuntos habitacionales y barrios municipales de la Ciudad. Más nuevo que el RENABAP.
 * 3. OpenStreetMap (ODbL), del extracto de Geofabrik de la Argentina, solo fuera de la Ciudad:
 *    - conjuntos habitacionales: no hay una etiqueta que los marque, así que se toman por el nombre (complejo, conjunto o núcleo
 *      habitacional, monoblock, FONAVI) y una lista de los grandes del conurbano que tienen otro nombre (`KNOWN`, como Fuerte Apache,
 *      cargado como «Barrio Ejército de los Andes»);
 *    - villas y asentamientos cargados en OSM (`residential=irregular_settlement`) que el RENABAP no tiene.
 * Chile: Catastro Nacional de Campamentos 2026 del MINVU (servicio público de geoide.minvu.cl, sin licencia declarada: se usa como CC BY
 * con crédito) y OSM como arriba.
 * Uruguay: Registro Nacional de Asentamientos Irregulares 2024 (DINISU, MVOT; servicio público de sit.mvot.gub.uy, sin licencia
 * declarada: CC BY con crédito) y OSM como arriba.
 * Brasil: Favelas e Comunidades Urbanas del Censo 2022 (IBGE, de libre uso citando la fuente), un paquete por sector (macrorregión) como
 * los demás datos de Brasil: `popular-BR-<sector>.json`. Sin OSM (no hay extracto de Brasil en este equipo y el IBGE ya es completo).
 * Perú, Paraguay y Bolivia: no hay contornos oficiales abiertos (ver el informe; quedan pedidos formales): solo OSM, con los nombres
 * propios de cada país («Asentamiento Humano», «AA.HH.», «Pueblo Joven» en Perú; «Asentamiento» en Paraguay y Bolivia).
 *
 * Uso: node tools/crime-data/barrios-populares.mjs [AR] [CL] [UY]   (sin argumentos, los tres; necesita osmium y los extractos de
 *   Geofabrik de `PBF`, o POPULAR_PBF_<PAÍS>=ruta. Lo bajado queda en ~/vikarg-crime-work/popular)
 * Después: `npm run data-sizes` en app/.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDbf, readPolygons } from '../lib/shp.mjs';

const OUT = (cc) => fileURLToPath(new URL(`../../app/public/data/popular-${cc}.json`, import.meta.url));
const WORK = join(homedir(), 'vikarg-crime-work', 'popular');
/** Extractos de Geofabrik de cada país (los que ya usan otras herramientas). */
const PBF = {
  AR: join(homedir(), 'vikarg-trails-work', 'argentina-latest.osm.pbf'),
  CL: join(homedir(), 'vikarg-streets-work', 'dl', 'chile-latest.osm.pbf'),
  UY: join(homedir(), 'vikarg-crime-work', 'osm', 'uruguay-latest.osm.pbf'),
  PE: join(homedir(), 'vikarg-crime-work', 'osm', 'peru-latest.osm.pbf'),
  PY: join(homedir(), 'vikarg-crime-work', 'osm', 'paraguay-latest.osm.pbf'),
  BO: join(homedir(), 'vikarg-crime-work', 'osm', 'bolivia-latest.osm.pbf'),
};
const pbfOf = (cc) => process.env[`POPULAR_PBF_${cc}`] ?? PBF[cc];

const RENABAP_URL = 'https://archivo.infraestructura.gob.ar/dataset/ssisu/20231205_info_publica.geojson';
const RENABAP_PAGE = 'https://datos.gob.ar/dataset/habitat-registro-nacional-barrios-populares';
const RENABAP_DATE = '2023-12-05';
const CABA_URL = 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-desarrollo-humano-y-habitat/barrios-populares/barrios_populares_poligono.geojson';
const CABA_PAGE = 'https://data.buenosaires.gob.ar/dataset/barrios-populares';
/** Última actualización del dataset en BA Data (metadata_modified, consultado el 2026-12-07). */
const CABA_DATE = '2026-12-02';
const MINVU_URL = 'https://geoide.minvu.cl/server/rest/services/Catastros/Catastros_campamentos/FeatureServer/1';
const MINVU_PAGE = 'https://ide.minvu.cl/';
const MVOT_URL = 'https://sit.mvot.gub.uy/arcgis/rest/services/05_MVOT/HABITAT_Y_VIVIENDA/MapServer/2';
const MVOT_PAGE = 'https://geoportal.mvot.gub.uy/sitio/web/rnai/';
const IBGE_URL = 'https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Favelas_e_comunidades_urbanas_Resultados_do_universo/arquivos_vetoriais/poligonos_FCUs_shp.zip';
const IBGE_PAGE = 'https://www.ibge.gov.br/geociencias/organizacao-do-territorio/tipologias-do-territorio/42260-favelas-e-comunidades-urbanas.html';
/** Sectores de Brasil (los mismos de app/src/modules/emergency/sectors.ts). */
const BR_SECTORS = { sul: ['PR', 'SC', 'RS'], sudeste: ['SP', 'RJ', 'MG', 'ES'], 'centro-oeste': ['MT', 'MS', 'GO', 'DF'], nordeste: ['MA', 'PI', 'CE', 'RN', 'PB', 'PE', 'AL', 'SE', 'BA'], norte: ['AC', 'AM', 'AP', 'PA', 'RO', 'RR', 'TO'] };
/** Nombres que marcan un asentamiento en OSM, por país (además de `residential=irregular_settlement`). */
const SETTLEMENT_NAME = {
  PE: /^(asentamiento hu?ma?no|asentamiento huamno|aa\.? ?hh\.?|a\.h\.|pueblo joven|p\.j\.)\s/i,
  PY: /^asentamiento\b/i,
  BO: /^asentamiento\b/i,
};

/** Tolerancia de simplificación (grados, ~8 m) y decimales que se guardan (~1 m). */
const TOLERANCE = 0.00008;
const DECIMALS = 5;
const TOLERANCE_BR = 0.00015;

/** Nombres que marcan un conjunto habitacional en OSM (en Chile también los «condominios sociales»). */
const HOUSING_NAME = /\b(complejo|conjunto|n[uú]cleo) habitacional\b|\bmonoblocks?\b|\bfonavi\b|\bcondominio social\b/i;
/**
 * Conjuntos grandes del conurbano que en OSM tienen otro nombre (se buscan en name, alt_name, loc_name y official_name), solo dentro de
 * `AMBA_BOX`: hay otros barrios comunes con el mismo nombre en el resto del país (un «Ejército de los Andes» en San Juan).
 */
const KNOWN = [/fuerte apache/i, /ej[eé]rcito de los andes/i, /barrio carlos gardel/i, /^barrio presidente sarmiento$/i, /don orione/i, /las catonas/i];
const AMBA_BOX = { s: -35.2, n: -34.2, w: -59.2, e: -57.9 };
/** Caja de la Ciudad: lo de OSM que cae adentro ya viene de BA Data. */
const CABA_BOX = { s: -34.705, n: -34.527, w: -58.531, e: -58.335 };

async function download(url, file) {
  mkdirSync(WORK, { recursive: true });
  const path = join(WORK, file);
  if (!existsSync(path)) {
    console.log(`Bajando ${url}…`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Todas las entidades de una capa de ArcGIS en GeoJSON (de a 1.000, en WGS84), guardadas en `file`. */
async function arcgis(layerUrl, file) {
  mkdirSync(WORK, { recursive: true });
  const path = join(WORK, file);
  if (!existsSync(path)) {
    const features = [];
    for (let offset = 0; ; offset += 1000) {
      const q = new URLSearchParams({ where: '1=1', outFields: '*', outSR: '4326', f: 'geojson', resultOffset: String(offset), resultRecordCount: '1000' });
      console.log(`Bajando ${layerUrl} desde ${offset}…`);
      const res = await fetch(`${layerUrl}/query?${q}`);
      if (!res.ok) throw new Error(`${layerUrl} respondió ${res.status}`);
      const page = await res.json();
      if (page.error) throw new Error(`${layerUrl}: ${JSON.stringify(page.error)}`);
      features.push(...page.features);
      if (page.features.length < 1000 && !page.properties?.exceededTransferLimit) break;
    }
    writeFileSync(path, JSON.stringify({ type: 'FeatureCollection', features }));
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Douglas-Peucker sobre un anillo (lon/lat). */
function simplifyRing(ring, tol = TOLERANCE) {
  if (ring.length <= 4) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x1, y1] = ring[a];
    const [x2, y2] = ring[b];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    let worst = -1;
    let dist = 0;
    for (let i = a + 1; i < b; i++) {
      // Anillo cerrado: el primer tramo va de un punto a sí mismo; ahí la distancia es al punto (antes daba 0 y no se simplificaba nada).
      const d = len < 1e-12 ? Math.hypot(ring[i][0] - x1, ring[i][1] - y1) : Math.abs(dy * ring[i][0] - dx * ring[i][1] + x2 * y1 - y2 * x1) / len;
      if (d > dist) {
        dist = d;
        worst = i;
      }
    }
    if (worst > 0 && dist > tol) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : ring;
}

const f = 10 ** DECIMALS;
const roundPt = ([x, y]) => [Math.round(x * f) / f, Math.round(y * f) / f];

/** Polígono o multipolígono → lista de polígonos simplificados (solo el anillo exterior: los huecos no hacen falta para un contorno). */
function polygons(geom, tol = TOLERANCE) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  return polys.map((p) => [simplifyRing(p[0], tol).map(roundPt)]).filter((p) => p[0].length >= 4);
}

function centroid(polys) {
  let x = 0;
  let y = 0;
  let n = 0;
  for (const p of polys) for (const pt of p[0]) (x += pt[0]), (y += pt[1]), n++;
  return [x / n, y / n];
}

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Clase de BA Data → la de la capa. */
function cabaClass(tipo) {
  if (/^villa/i.test(tipo)) return 'villa';
  if (/asentamiento/i.test(tipo)) return 'asentamiento';
  if (/conjunto|n[uú]cleo/i.test(tipo)) return 'conjunto';
  return 'otro';
}

function renabapClass(c) {
  if (c === 'Villa') return 'villa';
  if (/conjunto/i.test(c)) return 'conjunto';
  return 'asentamiento';
}

function osmFeatures(cc) {
  const pbf = pbfOf(cc);
  if (!existsSync(pbf)) throw new Error(`No está el extracto de OSM ${pbf}`);
  mkdirSync(WORK, { recursive: true });
  const filtered = join(WORK, `residential-${cc}.osm.pbf`);
  const seq = join(WORK, `residential-${cc}.geojsonseq`);
  if (!existsSync(seq) || statSync(seq).mtimeMs < statSync(pbf).mtimeMs) {
    console.log(`Filtrando OSM de ${cc} con osmium…`);
    execFileSync('osmium', ['tags-filter', '-O', '-o', filtered, pbf, 'wr/landuse=residential', 'wr/place=neighbourhood,quarter', 'wr/residential'], { stdio: 'inherit' });
    execFileSync('osmium', ['export', '-O', '-f', 'geojsonseq', '-o', seq, filtered], { stdio: 'inherit' });
  }
  const out = [];
  for (const line of readFileSync(seq, 'utf8').split('\n')) {
    const l = line.replace(/^\x1e/, '').trim();
    if (!l) continue;
    const feat = JSON.parse(l);
    const g = feat.geometry;
    if (g.type !== 'Polygon' && g.type !== 'MultiPolygon') continue;
    const p = feat.properties;
    const names = [p.name, p.alt_name, p.loc_name, p.official_name].filter(Boolean);
    const c0 = g.type === 'Polygon' ? g.coordinates[0][0] : g.coordinates[0][0][0];
    const inAmba = c0[1] > AMBA_BOX.s && c0[1] < AMBA_BOX.n && c0[0] > AMBA_BOX.w && c0[0] < AMBA_BOX.e;
    const known = cc === 'AR' && inAmba && names.some((n) => KNOWN.some((re) => re.test(n)));
    const housing = known || names.some((n) => HOUSING_NAME.test(n));
    const settlement = p.residential === 'irregular_settlement' || !!(p.name && SETTLEMENT_NAME[cc]?.test(p.name));
    if (!housing && !settlement) continue;
    out.push({ g, name: p.name ?? p.alt_name ?? p.loc_name ?? null, alt: p.alt_name ?? p.loc_name ?? null, c: housing ? 'conjunto' : p.name && /^villa\b/i.test(p.name) ? 'villa' : 'asentamiento', known });
  }
  return out;
}

const today = () => new Date().toLocaleDateString('sv');
const OSM_SOURCE = (cc) => ({ name: '© colaboradores de OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL', date: new Date(statSync(pbfOf(cc)).mtimeMs).toLocaleDateString('sv') });
const uniq = (...parts) => parts.filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');

/** Lo oficial de cada país: [clave de la fuente, crédito, entidades { polys, props }] y una caja donde OSM no suma nada (ya está cubierta). */
const OFFICIAL = {
  async AR() {
    const renabap = await download(RENABAP_URL, 'renabap.geojson');
    const caba = await download(CABA_URL, 'caba.geojson');
    return {
      sources: {
        renabap: { name: 'Registro Nacional de Barrios Populares (RENABAP), Secretaría de Integración Socio Urbana', url: RENABAP_PAGE, license: 'CC BY', date: RENABAP_DATE },
        caba: { name: 'Barrios populares, Ministerio de Desarrollo Humano y Hábitat de la Ciudad de Buenos Aires (BA Data)', url: CABA_PAGE, license: 'CC BY 2.5 AR', date: CABA_DATE },
      },
      items: [
        ...renabap.features
          .filter((ft) => !/Ciudad Aut/i.test(ft.properties.provincia))
          .map((ft) => ({ g: ft.geometry, props: { n: ft.properties.nombre_barrio, c: renabapClass(ft.properties.clasificacion_barrio), l: uniq(ft.properties.localidad, ft.properties.departamento, ft.properties.provincia), s: 'renabap' } })),
        ...caba.features.map((ft) => ({ g: ft.geometry, props: { n: ft.properties.nombre, c: cabaClass(ft.properties.tipo), t: ft.properties.tipo, l: 'Ciudad de Buenos Aires', s: 'caba' } })),
      ],
      osmSkip: CABA_BOX,
    };
  },
  async CL() {
    const fc = await arcgis(MINVU_URL, 'minvu-campamentos-2026.geojson');
    return {
      sources: { minvu: { name: 'Catastro Nacional de Campamentos 2026, Ministerio de Vivienda y Urbanismo (MINVU)', url: MINVU_PAGE, license: 'CC BY', date: '2026' } },
      items: fc.features.map((ft) => ({ g: ft.geometry, props: { n: ft.properties.NOM ?? null, c: 'asentamiento', t: 'Campamento', l: uniq(ft.properties.COM, ft.properties.REG), s: 'minvu' } })),
    };
  },
  async UY() {
    const fc = await arcgis(MVOT_URL, 'mvot-asentamientos-2024.geojson');
    return {
      sources: { mvot: { name: 'Registro Nacional de Asentamientos Irregulares 2024, DINISU, Ministerio de Vivienda y Ordenamiento Territorial (MVOT)', url: MVOT_PAGE, license: 'CC BY', date: '2024' } },
      items: fc.features.map((ft) => ({ g: ft.geometry, props: { n: ft.properties.Nombre_AI ?? null, c: 'asentamiento', t: 'Asentamiento irregular', l: uniq(ft.properties.Nombre_loc, ft.properties.Nombre_dep), s: 'mvot' } })),
    };
  },
  async BR() {
    const dir = join(WORK, 'br');
    const shp = join(dir, 'qg_2022_670_fcu_agreg.shp');
    if (!existsSync(shp)) {
      mkdirSync(dir, { recursive: true });
      console.log(`Bajando ${IBGE_URL}…`);
      const res = await fetch(IBGE_URL);
      if (!res.ok) throw new Error(`IBGE respondió ${res.status}`);
      writeFileSync(join(dir, 'fcu.zip'), Buffer.from(await res.arrayBuffer()));
      execFileSync('unzip', ['-o', '-q', join(dir, 'fcu.zip'), '-d', dir]);
    }
    const rings = readPolygons(shp);
    const rows = readDbf(shp.replace(/\.shp$/, '.dbf'));
    return {
      sources: { ibge: { name: 'Favelas e Comunidades Urbanas, Censo Demográfico 2022, IBGE', url: IBGE_PAGE, license: 'uso libre citando la fuente', date: '2022' } },
      // SIRGAS 2000 ≈ WGS84 (diferencia de centímetros). Cada registro trae sus anillos: el primero exterior, como el resto de las fuentes.
      items: rows.map((r, i) => ({ g: rings[i] ? { type: 'MultiPolygon', coordinates: outerRings(rings[i]).map((ring) => [ring]) } : null, uf: r.sigla_uf, props: { n: r.nm_fcu || null, c: 'asentamiento', t: 'Favela ou comunidade urbana', l: uniq(r.nm_mun, r.sigla_uf), s: 'ibge' } })),
      noOsm: true,
    };
  },
  PE: async () => ({ sources: {}, items: [] }),
  PY: async () => ({ sources: {}, items: [] }),
  BO: async () => ({ sources: {}, items: [] }),
};

/** Anillos exteriores de un shapefile (horario en el formato; los huecos van al revés y no hacen falta para un contorno). */
function outerRings(rings) {
  const area = (r) => r.reduce((a, [x1, y1], i) => (i ? a + (r[i - 1][0] * y1 - x1 * r[i - 1][1]) : a), 0) / 2;
  const outer = rings.filter((r) => area(r) <= 0);
  return outer.length ? outer : rings;
}

/** Arma y escribe un paquete con sus entidades. */
function writePack(file, cc, sources, features) {
  const pack = { country: cc, generatedAt: today(), sources, type: 'FeatureCollection', features };
  const text = JSON.stringify(pack);
  writeFileSync(file, text);
  return Math.round(text.length / 1024);
}

async function build(cc) {
  const official = await OFFICIAL[cc]();
  const features = [];
  const add = (polys, props) => {
    if (!polys.length) return;
    features.push({ type: 'Feature', properties: props, geometry: polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys } });
  };
  const count = {};
  if (official.noOsm) {
    // Brasil: un paquete por sector, según el estado de cada favela.
    const bySector = Object.fromEntries(Object.keys(BR_SECTORS).map((k) => [k, []]));
    for (const it of official.items) {
      // Brasil: 12.000 favelas; con ~15 m de tolerancia el Sudeste baja a la mitad y el contorno se sigue leyendo.
      const polys = it.g ? polygons(it.g, TOLERANCE_BR) : [];
      const sector = Object.entries(BR_SECTORS).find(([, ufs]) => ufs.includes(it.uf))?.[0];
      if (!polys.length || !sector) continue;
      bySector[sector].push({ type: 'Feature', properties: it.props, geometry: polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys } });
    }
    for (const [sector, fs] of Object.entries(bySector)) {
      const kb = writePack(OUT(`BR-${sector}`), 'BR', official.sources, fs);
      console.log(`BR-${sector}: ${fs.length} favelas; ${kb} KB → ${OUT(`BR-${sector}`)}`);
    }
    return;
  }
  for (const { g, props } of official.items) {
    if (!g) continue;
    add(polygons(g), props);
    count[props.s] = (count[props.s] ?? 0) + 1;
  }

  // OSM: lo que no esté ya (el centro cae dentro de un barrio cargado) ni en la caja que cubre lo oficial (la Ciudad de Buenos Aires).
  const rings = features.flatMap((ft) => (ft.geometry.type === 'Polygon' ? [ft.geometry.coordinates[0]] : ft.geometry.coordinates.map((p) => p[0])));
  const boxOf = (r) => {
    let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
    for (const [x, y] of r) (w = Math.min(w, x)), (e = Math.max(e, x)), (s = Math.min(s, y)), (n = Math.max(n, y));
    return { w, e, s, n };
  };
  const boxes = rings.map(boxOf);
  const covered = (pt) => rings.some((r, i) => pt[0] >= boxes[i].w && pt[0] <= boxes[i].e && pt[1] >= boxes[i].s && pt[1] <= boxes[i].n && inRing(pt, r));
  const skip = official.osmSkip;
  const knownFound = [];
  count.osm = 0;
  for (const o of osmFeatures(cc)) {
    const polys = polygons(o.g);
    if (!polys.length) continue;
    const c = centroid(polys);
    if (skip && c[1] > skip.s && c[1] < skip.n && c[0] > skip.w && c[0] < skip.e) continue;
    if (covered(c)) continue;
    if (o.known) knownFound.push(o.alt && o.alt !== o.name ? `${o.name} (${o.alt})` : o.name);
    add(polys, { n: o.name, ...(o.alt && o.alt !== o.name ? { a: o.alt } : {}), c: o.c, s: 'osm' });
    // Lo recién sumado también cuenta para no repetir el mismo lugar cargado de otra forma (contorno y relación).
    for (const p of polys) {
      rings.push(p[0]);
      boxes.push(boxOf(p[0]));
    }
    count.osm++;
  }

  const kb = writePack(OUT(cc), cc, { ...official.sources, osm: OSM_SOURCE(cc) }, features);
  const byClass = {};
  for (const ft of features) byClass[ft.properties.c] = (byClass[ft.properties.c] ?? 0) + 1;
  console.log(`${cc}: ${JSON.stringify(count)}; por clase ${JSON.stringify(byClass)}; ${kb} KB → ${OUT(cc)}`);
  if (knownFound.length) console.log(`  Conjuntos grandes hallados en OSM: ${knownFound.join('; ')}`);
}

async function main() {
  const wanted = process.argv.slice(2).filter((a) => OFFICIAL[a]);
  for (const cc of wanted.length ? wanted : Object.keys(OFFICIAL)) await build(cc);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
