#!/usr/bin/env node
/**
 * Geología de Chile, base nacional para usar sin conexión: app/public/data/geology-CL.json.
 *
 * Fuente (desde el 2026-12-10): SERNAGEOMIN, «Mapa Geológico de Chile, escala 1:1.000.000» (Publicación M61, 2002; capa `Lito_Geo`
 * revisada por SERNAGEOMIN en julio de 2026), del catálogo de publicaciones geológicas del Servicio:
 *   https://www.sernageomin.cl/doctransparencia/Productos/Paquetes_Mapas_OSIG/M61_Geologia_Chile_Millon.zip (54 MB)
 * El servidor no manda el certificado intermedio (GlobalSign GCC R6 AlphaSSL CA 2025): para bajarlo con curl, sumar el intermedio de
 * http://secure.globalsign.com/cacert/gsgccr6alphasslca2025.crt a las raíces del sistema (`--cacert`), sin saltear la verificación.
 * Antes se usaba la copia de CIGIDEN en ArcGIS Online (2015), sin nombre de unidad.
 * Licencia: el original dice «solo uso no comercial» (WMS de OneGeology, 2013): se usa mientras la app sea gratuita (interruptor para
 * una copia paga), con el crédito a SERNAGEOMIN.
 *
 * Campos usados: UNIDAD (nombre), CD_GEOL (código), EDAD_MAX y EDAD_MIN (edad), AMBIENTE (tipo de roca o depósito). La fuente viene sin
 * tildes: se corrigen las palabras de la tabla `TILDES`. Coordenadas UTM 19 S (SIRGAS-Chile): se pasan a grados (tools/lib/shapefile.mjs).
 *
 * Uso: node tools/geology-data/build-cl.mjs <carpeta M61_Geologia_Chile_Millon descomprimida>. El resultado se versiona.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ringArea, simplifyRing } from '../lib/osm-geo.mjs';
import { periodColor } from './periods.mjs';
import { groupRings, readDbf, readShpPolygons, utmSouthToLonLat } from '../lib/shapefile.mjs';

const OUT = fileURLToPath(new URL('../../app/public/data/geology-CL.json', import.meta.url));
const TOL = 0.01; // ≈1 km
const MIN_AREA = 0.0004; // grados² (≈5 km²)

// Tablas de traducción (la fuente viene sin tildes). Se busca en orden de aparición dentro del texto de `epoca`.
const EDADES = [
  ['holoceno', 'Holoceno'], ['pleistoceno', 'Pleistoceno'], ['cuaternario', 'Cuaternario'], ['plioceno', 'Plioceno'], ['mioceno', 'Mioceno'],
  ['neogeno', 'Neógeno'], ['oligoceno', 'Oligoceno'], ['eoceno', 'Eoceno'], ['paleoceno', 'Paleoceno'], ['paleogeno', 'Paleógeno'],
  ['terciario', 'Terciario'], ['cretacico', 'Cretácico'], ['campaniano', 'Cretácico'], ['maastrichtiano', 'Cretácico'], ['neocomiano', 'Cretácico'],
  ['aptiano', 'Cretácico'], ['barremiano', 'Cretácico'], ['hauteriviano', 'Cretácico'], ['maastrichiano', 'Cretácico'], ['cenomaniano', 'Cretácico'], ['jurasico', 'Jurásico'], ['triasico', 'Triásico'], ['permico', 'Pérmico'],
  ['carbonifero', 'Carbonífero'], ['devonico', 'Devónico'], ['silurico', 'Silúrico'], ['ordovicico', 'Ordovícico'], ['cambrico', 'Cámbrico'],
  ['paleozoico', 'Paleozoico'], ['proterozoico', 'Precámbrico'], ['mesozoico', 'Mesozoico'], ['cenozoico', 'Cenozoico'], ['precambrico', 'Precámbrico'],
];
/** Palabras que la fuente trae sin tilde (o con errores de tipeo) → como se escriben. */
const TILDES = {
  acidas: 'ácidas', acidos: 'ácidos', antropico: 'antrópico', bahia: 'bahía', basicos: 'básicos', clasticas: 'clásticas', cordon: 'cordón',
  depositos: 'depósitos', eolicas: 'eólicas', eolicos: 'eólicos', evaporiticos: 'evaporíticos', formacion: 'formación', frias: 'frías',
  ibanez: 'Ibáñez', igneo: 'ígneo', inutil: 'inútil', lavicas: 'lávicas', metamorficas: 'metamórficas', metamorfico: 'metamórfico',
  morrenicos: 'morrénicos', ofioliricos: 'ofiolíticos', paralicas: 'parálicas', peninsula: 'península', piroclasticas: 'piroclásticas',
  piroclastico: 'piroclástico', piroclasticos: 'piroclásticos', remocion: 'remoción', rio: 'río', surpatagonico: 'surpatagónico',
  transici: 'transición', turbiditicas: 'turbidíticas', volcanica: 'volcánica', volcanicas: 'volcánicas', volcanico: 'volcánico',
  volcanicos: 'volcánicos', fluvioglacioales: 'fluvioglaciales', mitrauquen: 'Mitrauquén', ramirez: 'Ramírez', traiguen: 'Traiguén',
  plutonico: 'plutónico', transicionales: 'transicionales',
};
const tildes = (s) =>
  String(s ?? '')
    .trim()
    .replace(/\p{L}+/gu, (w) => {
      const fix = TILDES[w.toLowerCase()];
      if (!fix) return w;
      return w[0] === w[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
    });
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const sinDato = (s) => !s.trim() || /^(s i|sin informacion)$/.test(s.trim());

/** Nombres de edad que aparecen en el texto, en orden. */
function edades(texto) {
  const t = norm(texto);
  if (sinDato(t)) return [];
  const hits = [];
  for (const [k, v] of EDADES) { const m = new RegExp('\\b' + k + '\\b').exec(t); if (m) hits.push([m.index, v]); }
  return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
}
function edadDe(p) {
  const max = edades(p.EDAD_MAX);
  const min = edades(p.EDAD_MIN);
  const from = max[0] ?? min[0] ?? '';
  const to = min.at(-1) ?? max.at(-1) ?? '';
  return { from, to };
}

const dir = process.argv[2];
if (!dir) throw new Error('falta la carpeta M61_Geologia_Chile_Millon (ver el comentario de arriba)');
const shapes = readShpPolygons(join(dir, 'Lito_Geo.shp'));
const rows = readDbf(join(dir, 'Lito_Geo.dbf'));
if (shapes.length !== rows.length) throw new Error(`Lito_Geo: ${shapes.length} formas y ${rows.length} registros`);
const units = [];
const byKey = new Map();
const polys = [];
shapes.forEach((rings, k) => {
  if (!rings) return;
  const p = rows[k];
  // Sin unidad ni ambiente son los campos de hielo (Hielo Sur y Norte, Cordillera Darwin) y los lagos grandes (General Carrera,
  // Llanquihue, Ranco): el mapa no les da geología y se dejan sin pintar.
  if (!p.UNIDAD.trim() && !p.AMBIENTE.trim()) return;
  const code = p.CD_GEOL.trim();
  const unidad = tildes(p.UNIDAD) || tildes(p.AMBIENTE);
  const litho = tildes(p.AMBIENTE);
  const unit = { name: code ? `${unidad} (${code})` : unidad, litho, ...edadDe(p) };
  const key = JSON.stringify(unit);
  let i = byKey.get(key);
  if (i === undefined) {
    i = units.push({ ...unit, color: periodColor(unit.to || unit.from) }) - 1;
    byKey.set(key, i);
  }
  for (const part of groupRings(rings)) {
    const lonlat = part.map((r) => r.map(([x, y]) => utmSouthToLonLat(x, y, 19)));
    const out = lonlat
      .map((r) => simplifyRing(r, TOL).map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]))
      .filter((r, j) => r.length >= 4 && (j > 0 || ringArea(r) > MIN_AREA));
    if (out.length && ringArea(out[0]) > MIN_AREA) polys.push({ u: i, p: out.map((r) => r.flat()) });
  }
});
const data = {
  generatedAt: new Date().toISOString().slice(0, 10),
  source: 'SERNAGEOMIN, Mapa Geológico de Chile 1:1.000.000 (M61, revisión 2026); solo uso no comercial',
  units,
  polys,
};
const s = JSON.stringify(data);
await writeFile(OUT, s);
console.log(`${units.length} unidades, ${polys.length} polígonos → ${OUT} (${s.length} bytes)`);
