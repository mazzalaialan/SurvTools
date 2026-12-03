import type { FastifyInstance } from 'fastify';
import { getSetting, setSetting, type Db } from '../db.ts';
import { aicCyanoState } from './aic.ts';
import { montevideoCyanoState } from './montevideo.ts';
import { uyCyanoState } from './uruguay.ts';

/**
 * Cianobacterias: el «cianosemáforo» de la Provincia de Buenos Aires (Subsecretaría de Recursos Hídricos, Autoridad del Agua), que
 * publica el estado de ~96 puntos de ríos, lagunas y la costa del Río de la Plata en un CSV que lee su propio visor
 * (https://www.minfra.gba.gob.ar/visorciano/visorciano.html). Sin licencia declarada: se usa con el crédito (política del proyecto).
 * Es un dato de salud: se copia el color y el texto de cada punto tal cual, sin interpretarlo, y la app lo muestra como aviso
 * «informativo», con la fecha del dato y el enlace al visor oficial. El organismo lo actualiza más o menos una vez por semana; se lee
 * una vez por día y lo último leído queda en `settings` («cyano:pba») para servirlo aunque el sitio no responda.
 * Investigación y muestras: ~/vikarg-fishing-work/cianobacterias/ (2026-12-02).
 */

export const PBA_CSV = 'https://www.minfra.gba.gob.ar/visorciano/datos.csv';
export const PBA_VIEWER = 'https://www.minfra.gba.gob.ar/visorciano/visorciano.html';
const KEY = 'cyano:pba';

/** Los colores del semáforo, como los escribe la fuente. */
export type CyanoLevel = 'VERDE' | 'AMARILLO' | 'NARANJA' | 'ROJO' | 'SIN DATOS';
const LEVELS: CyanoLevel[] = ['VERDE', 'AMARILLO', 'NARANJA', 'ROJO', 'SIN DATOS'];

export interface CyanoPoint {
  municipio: string;
  punto: string;
  lat: number;
  lon: number;
  level: CyanoLevel;
  /** El texto de «SITUACIÓN», tal cual. */
  text: string;
  /** La fecha del dato que trae el texto («26/11/26…»), en ISO (AAAA-MM-DD), si se pudo leer. */
  date: string | null;
  /** La ubicación es aproximada (Montevideo: playas que no están en OpenStreetMap). */
  approx?: boolean;
}

export interface CyanoState {
  source: string;
  viewer: string;
  /** Cuándo se leyó el CSV por última vez con éxito (ISO). */
  fetchedAt: string;
  /** La cabecera Last-Modified del CSV (ISO), si vino. */
  modifiedAt: string | null;
  points: CyanoPoint[];
}

/** Separa un CSV con comillas (campos con comas adentro y comillas dobladas). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}

/**
 * Coordenadas en grados, minutos y segundos como las escribe la fuente, con formato irregular: «34°42'32.2S 58°13'15.6W»,
 * «34°39'56.10 S  58°18'12.77 W», «35°34'57.89S  58° 1'4.72 W», «36°53'28S 56°57'42W». Devuelve [lat, lon] o null.
 */
export function parseDms(text: string): [number, number] | null {
  const re = /(\d+(?:[.,]\d+)?)\s*°\s*(?:(\d+(?:[.,]\d+)?)\s*['’′]\s*)?(?:(\d+(?:[.,]\d+)?)\s*(?:"|''|”|″)?\s*)?([NSEOW])/gi;
  const parts: { v: number; h: string }[] = [];
  for (const m of text.matchAll(re)) {
    const n = (x: string | undefined) => (x ? Number(x.replace(',', '.')) : 0);
    parts.push({ v: n(m[1]) + n(m[2]) / 60 + n(m[3]) / 3600, h: m[4]!.toUpperCase() });
  }
  const lat = parts.find((p) => p.h === 'N' || p.h === 'S');
  const lon = parts.find((p) => p.h === 'E' || p.h === 'W' || p.h === 'O');
  if (!lat || !lon) return null;
  const la = lat.h === 'S' ? -lat.v : lat.v;
  const lo = lon.h === 'E' ? lon.v : -lon.v;
  if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  return [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5];
}

/** La fecha con que empieza el texto de «SITUACIÓN» («26/11/26.», «26/11/2026»), en ISO; null si no hay. */
export function situationDate(text: string): string | null {
  const m = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .trim();

/** Los puntos del CSV del cianosemáforo, sin repetidos y sin los que no traen coordenadas legibles. */
export function parseCyanoCsv(text: string): CyanoPoint[] {
  const rows = parseCsv(text);
  const head = rows.shift()?.map(norm) ?? [];
  const col = (name: string) => head.findIndex((h) => h.startsWith(name));
  const iM = col('MUNICIPIO');
  const iP = col('PUNTO');
  const iC = col('COORDENADAS');
  const iL = col('COLOR');
  const iS = col('SITUACION');
  if ([iM, iP, iC, iL, iS].some((i) => i < 0)) throw new Error('el CSV cambió de columnas');
  const seen = new Set<string>();
  const out: CyanoPoint[] = [];
  for (const r of rows) {
    const coords = parseDms(r[iC] ?? '');
    if (!coords) continue;
    const raw = norm(r[iL] ?? '');
    const level = LEVELS.find((l) => l === raw) ?? 'SIN DATOS';
    const municipio = (r[iM] ?? '').trim();
    const punto = (r[iP] ?? '').trim();
    const key = `${norm(municipio)}|${norm(punto)}|${coords.join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const text = (r[iS] ?? '').replace(/\s+/g, ' ').trim();
    out.push({ municipio, punto, lat: coords[0], lon: coords[1], level, text, date: situationDate(text) });
  }
  return out;
}

/** Lee el CSV y guarda los puntos. Si falla, queda lo último leído. */
export async function refreshPbaCyano(db: Db, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<CyanoState> {
  const res = await fetchImpl(PBA_CSV, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'VikArg-server/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const points = parseCyanoCsv(await res.text());
  if (points.length < 10) throw new Error(`CSV con ${points.length} puntos`);
  const lm = res.headers.get('last-modified');
  const modifiedAt = lm && Number.isFinite(Date.parse(lm)) ? new Date(lm).toISOString() : null;
  const state: CyanoState = { source: PBA_CSV, viewer: PBA_VIEWER, fetchedAt: now.toISOString(), modifiedAt, points };
  setSetting(db, KEY, JSON.stringify(state));
  return state;
}

export function pbaCyanoState(db: Db): CyanoState | null {
  const raw = getSetting(db, KEY);
  return raw ? (JSON.parse(raw) as CyanoState) : null;
}

/**
 * GET /api/cyano: el último estado que se pudo leer de cada fuente: el cianosemáforo de la Provincia de Buenos Aires (`pba`) y las
 * playas de Montevideo (`montevideo`, ver montevideo.ts), el embalse Ramos Mexía (`aic`, aic.ts) y los comunicados del Ministerio de
 * Ambiente de Uruguay (`uruguay`, uruguay.ts). Una app vieja lee solo `pba` (y la de la 0.139, `pba` y `montevideo`).
 */
export function cyanoRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/cyano', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=3600');
    return { pba: pbaCyanoState(db), montevideo: montevideoCyanoState(db), aic: aicCyanoState(db), uruguay: uyCyanoState(db) };
  });
}
