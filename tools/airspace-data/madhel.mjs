/**
 * Lectura de la lista de aeródromos y helipuertos del Madhel de la ANAC (https://datos.anac.gob.ar/madhel/api/v2/airports/, sin clave).
 * La lista trae el punto y un nombre con todo junto: «ROSARIO / ISLAS MALVINAS - (ROS / SAAR) - DRCE - PÚBLICO CONTROLADO INTERNACIONAL».
 * No dice si es helipuerto: se toma del CSV «lista-aeropuertos» de datos.transporte.gob.ar (CC BY 4.0, campo `tipo`) o del nombre (los «elevados» son helipuertos).
 */

const TITLE_LOWER = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'a']);

/** «SAN CARLOS DE BARILOCHE» → «San Carlos de Bariloche» (siglas cortas con punto quedan como están). */
export function titleCase(s) {
  return s
    .toLowerCase()
    .split(/(\s+|\/|-)/)
    .map((w, i) => (i > 0 && TITLE_LOWER.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('')
    .replace(/(\/\s*)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(S\.a|S\.r\.l)\b\.?/gi, (m) => m.toUpperCase());
}

/**
 * Una fila de la lista → aeródromo del paquete, o null si está cerrado o inhabilitado. `heliIds`: identificadores locales que el CSV
 * de Transporte marca como helipuerto.
 */
export function parseAirport(row, heliIds = new Set()) {
  const full = String(row.human_readable_identifier ?? '').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  const [lon, lat] = row.the_geom?.geometry?.coordinates ?? [];
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (/INHABILITADO|CERRADO \(CLSD\)/.test(full)) return null;
  const id = String(row.local_identifier ?? '').trim();
  const codes = full.match(/\(\s*([A-Z0-9]{3,4})(?:\s*\/\s*([A-Z]{4}))?\s*\)/);
  const name = titleCase(full.split(/\s*-?\s*\(/)[0].trim());
  const after = full.slice(codes ? full.indexOf(codes[0]) + codes[0].length : 0);
  const out = { id, n: name, lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5, t: heliIds.has(id) || /HELI|\bHLP\b|\bELEVADO\b/.test(full) ? 'hp' : 'ad' };
  if (codes?.[2]) out.icao = codes[2];
  if (/CONTROLADO/.test(after) && !/NO CONTROLADO/.test(after)) out.c = 1;
  if (/P[ÚU]BLICO/.test(after)) out.p = 1;
  if (/MILITAR/.test(after)) out.m = 1;
  if (/AGROA[ÉE]REO/.test(after)) out.a = 1;
  return out;
}

/** Identificadores locales de los helipuertos del CSV de Transporte (UTF-8 con BOM, separado por `;`, columnas `local` y `tipo`). */
export function heliIdsFromCsv(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const head = lines[0].split(';').map((h) => h.replace(/"/g, ''));
  const iLocal = head.indexOf('local'), iTipo = head.indexOf('tipo');
  const ids = new Set();
  for (const l of lines.slice(1)) {
    const f = l.split(';').map((x) => x.replace(/"/g, '').trim());
    if (f[iTipo] === 'Helipuerto') ids.add(f[iLocal]);
  }
  return ids;
}
