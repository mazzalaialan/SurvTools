import type { Db } from '../db.ts';
import { getSetting, setSetting } from '../db.ts';

/**
 * Propagación de HF (punto 21): lo que mide cada ionosonda de Sudamérica y la absorción de la capa D.
 *
 * - Ionosondas: `prop.kc2g.com/api/stations.json` (KC2G, Andrew Rodland), que junta GIRO (Lowell) e INGV.
 *   foF2 = frecuencia más alta que rebota en vertical (NVIS); mufd = MUF(3000)F2, la más alta para un salto de 3000 km.
 *   Sin licencia declarada: se usa con crédito (CLAUDE.md). No tiene CORS, por eso pasa por el servidor.
 * - D-RAP del SWPC (NOAA, dominio público): por latitud y longitud, la frecuencia más alta que la capa D se come
 *   (debajo de eso no hay HF de día con una fulguración o protones).
 *
 * Se guarda cada lectura (cada 15 min) durante 27 días: con eso la app arma el ciclo del día de cada estación
 * (mediana por hora UTC, como el índice T del IPS australiano) y lo usa sin conexión.
 */

export const KC2G_STATIONS = 'https://prop.kc2g.com/api/stations.json';
export const SWPC_DRAP = 'https://services.swpc.noaa.gov/text/drap_global_frequencies.txt';
export const HF_CREDITS = 'Ionosondas: KC2G (prop.kc2g.com), con datos de GIRO e INGV. Absorción D-RAP: NOAA Space Weather Prediction Center.';

/** Una rotación solar: lo que se guarda y lo que entra en la mediana. */
export const HF_KEEP_MS = 27 * 86_400_000;
/** Una lectura más vieja que esto no se guarda (estaciones paradas que KC2G sigue listando, como Port Stanley desde 2017). */
export const HF_FRESH_MS = 3 * 3_600_000;
/** Recorte de Sudamérica: latitud y longitud (oeste negativo). */
const BOX = { latMin: -60, latMax: 15, lonMin: -95, lonMax: -30 };

export interface HfStation {
  code: string;
  name: string;
  lat: number;
  lon: number;
}
export interface HfReading {
  code: string;
  /** ms UTC. */
  at: number;
  fof2: number;
  mufd: number;
}

interface RawStation {
  fof2?: number | null;
  mufd?: number | null;
  cs?: number | null;
  time?: string;
  station?: { code?: string; name?: string; latitude?: string; longitude?: string };
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** Las estaciones de Sudamérica con una lectura válida y reciente. `cs` es la confianza del autoscaling (0 = la descartó; INGV manda -1, sin dato). */
export function parseStations(json: unknown, now = Date.now()): { station: HfStation; reading: HfReading }[] {
  if (!Array.isArray(json)) throw new Error('stations.json no es una lista');
  const out: { station: HfStation; reading: HfReading }[] = [];
  for (const r of json as RawStation[]) {
    const s = r?.station;
    const lat = Number(s?.latitude);
    let lon = Number(s?.longitude);
    if (lon > 180) lon = Math.round((lon - 360) * 100) / 100;
    const fof2 = num(r?.fof2);
    const mufd = num(r?.mufd);
    // La hora viene sin zona: es UTC.
    const at = Date.parse(`${r?.time}Z`);
    if (!s?.code || !Number.isFinite(lat) || !Number.isFinite(lon) || fof2 === null || mufd === null || r.cs === 0 || !Number.isFinite(at)) continue;
    if (lat < BOX.latMin || lat > BOX.latMax || lon < BOX.lonMin || lon > BOX.lonMax || now - at > HF_FRESH_MS) continue;
    // Una foF2 fuera de lo físico (el autoscaling a veces lee un eco) no se guarda.
    if (fof2 > 25 || mufd > 80 || mufd < fof2) continue;
    out.push({ station: { code: s.code, name: (s.name ?? s.code).replace(s.code, '').trim() || s.code, lat, lon }, reading: { code: s.code, at, fof2, mufd } });
  }
  return out;
}

export interface Drap {
  /** ms UTC del «Product Valid At». */
  validAt: number;
  lats: number[];
  lons: number[];
  /** MHz, una fila por latitud (de norte a sur, como en el archivo). */
  mhz: number[][];
}

/** La tabla del D-RAP, recortada a Sudamérica. */
export function parseDrap(text: string): Drap {
  const valid = /Product Valid At\s*:\s*(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/.exec(text);
  if (!valid) throw new Error('D-RAP sin «Product Valid At»');
  const lines = text.split('\n');
  const head = lines.find((l) => /^\s+-?\d+(\s+-?\d+){10,}\s*$/.test(l));
  if (!head) throw new Error('D-RAP sin la fila de longitudes');
  const allLons = head.trim().split(/\s+/).map(Number);
  const cols = allLons.map((lon, i) => [lon, i] as const).filter(([lon]) => lon >= BOX.lonMin && lon <= BOX.lonMax);
  const lats: number[] = [];
  const mhz: number[][] = [];
  for (const l of lines) {
    const m = /^\s*(-?\d+)\s*\|(.*)$/.exec(l);
    if (!m) continue;
    const lat = Number(m[1]);
    if (lat < BOX.latMin || lat > BOX.latMax) continue;
    const vals = m[2]!.trim().split(/\s+/).map(Number);
    if (vals.length !== allLons.length) throw new Error(`D-RAP: la latitud ${lat} tiene ${vals.length} valores`);
    lats.push(lat);
    mhz.push(cols.map(([, i]) => vals[i]!));
  }
  if (!lats.length) throw new Error('D-RAP sin filas de Sudamérica');
  return { validAt: Date.parse(`${valid[1]}T${valid[2]}:00Z`), lats, lons: cols.map(([lon]) => lon), mhz };
}

const get = async (url: string, fetchImpl: typeof fetch) => {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'VikArg (servidor propio)' } });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
};
export const fetchStations = async (fetchImpl: typeof fetch = fetch, now = Date.now()) => parseStations(await (await get(KC2G_STATIONS, fetchImpl)).json(), now);
export const fetchDrap = async (fetchImpl: typeof fetch = fetch) => parseDrap(await (await get(SWPC_DRAP, fetchImpl)).text());

/** Guarda las lecturas nuevas (la misma hora de una estación no se repite) y borra las de más de 27 días. Devuelve cuántas entraron. */
export function saveReadings(db: Db, rows: { station: HfStation; reading: HfReading }[], now = Date.now()): number {
  const st = db.prepare('INSERT INTO hf_stations (code, name, lat, lon) VALUES (?, ?, ?, ?) ON CONFLICT(code) DO UPDATE SET name = excluded.name, lat = excluded.lat, lon = excluded.lon');
  const rd = db.prepare('INSERT OR IGNORE INTO hf_readings (code, at, fof2, mufd) VALUES (?, ?, ?, ?)');
  let added = 0;
  for (const { station: s, reading: r } of rows) {
    st.run(s.code, s.name, s.lat, s.lon);
    added += Number(rd.run(r.code, r.at, r.fof2, r.mufd).changes);
  }
  db.prepare('DELETE FROM hf_readings WHERE at < ?').run(now - HF_KEEP_MS);
  return added;
}

const DRAP_KEY = 'hf:drap';
export const saveDrap = (db: Db, d: Drap) => setSetting(db, DRAP_KEY, JSON.stringify(d));
export const loadDrap = (db: Db): Drap | null => {
  const raw = getSetting(db, DRAP_KEY);
  return raw ? (JSON.parse(raw) as Drap) : null;
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const r2 = (x: number) => Math.round(x * 100) / 100;

export interface HfStationSummary extends HfStation {
  last: { at: string; fof2: number; mufd: number } | null;
  /** 24 valores por hora UTC (0 a 23): mediana de los últimos 27 días; null en una hora sin lecturas. */
  fof2: (number | null)[];
  mufd: (number | null)[];
  /** Cuántos días distintos entraron en cada hora (para saber cuánto confiar). */
  days: number[];
}

/** Lo que va a la app: cada estación con su última lectura y el ciclo del día. Estaciones sin lecturas en 27 días no se mandan. */
export function hfSummary(db: Db, now = Date.now()): HfStationSummary[] {
  const stations = db.prepare('SELECT code, name, lat, lon FROM hf_stations ORDER BY code').all() as unknown as HfStation[];
  const q = db.prepare('SELECT at, fof2, mufd FROM hf_readings WHERE code = ? AND at >= ? ORDER BY at');
  const out: HfStationSummary[] = [];
  for (const s of stations) {
    const rows = q.all(s.code, now - HF_KEEP_MS) as unknown as Omit<HfReading, 'code'>[];
    if (!rows.length) continue;
    const byHour = Array.from({ length: 24 }, () => ({ f: [] as number[], m: [] as number[], d: new Set<number>() }));
    for (const r of rows) {
      const h = byHour[new Date(r.at).getUTCHours()]!;
      h.f.push(r.fof2);
      h.m.push(r.mufd);
      h.d.add(Math.floor(r.at / 86_400_000));
    }
    const last = rows[rows.length - 1]!;
    out.push({
      ...s,
      last: { at: new Date(last.at).toISOString(), fof2: last.fof2, mufd: last.mufd },
      fof2: byHour.map((h) => (h.f.length ? r2(median(h.f)) : null)),
      mufd: byHour.map((h) => (h.m.length ? r2(median(h.m)) : null)),
      days: byHour.map((h) => h.d.size),
    });
  }
  return out;
}
