import { readFileSync } from 'node:fs';
import { getSetting, setSetting, type Db } from '../db.ts';

/**
 * Enfermedades por mosquitos (dengue, chikungunya y zika) en el sur de Brasil y Mato Grosso do Sul, desde InfoDengue (Fiocruz/FGV):
 * un nivel de alerta semanal por municipio, de 1 (verde) a 4 (rojo), que el modelo calcula con los casos notificados al Ministério da
 * Saúde, el clima y el número reproductivo. Es un dato de salud: la app lo muestra como «informativo», con la semana del dato.
 *
 * La API sin clave (`/api/alertcity`) trae un municipio y una enfermedad por pedido (pedir varias enfermedades juntas devuelve un
 * error; probado el 2026-12-03). Para no repetir 3.810 pedidos sin necesidad, primero se consulta un municipio testigo (Porto Alegre)
 * por cada enfermedad: si la versión del modelo (`versao_modelo`, la fecha de la corrida) y la última semana epidemiológica no
 * cambiaron, no se baja nada más. Si cambiaron, se bajan todos de a uno con una pausa entre pedidos; el avance se guarda, así que una
 * corrida cortada (reinicio, falla de la fuente) sigue donde quedó.
 *
 * Con la clave gratuita de Mosqlimate (api.mosqlimate.org, `MOSQLIMATE_API_KEY`), la corrida completa se pide por estado y por la
 * semana exacta del testigo: ~18 pedidos (RS y PR en 2 páginas de 300, SC y MS en 1, por 3 enfermedades) en lugar de 3.810; probado
 * con una respuesta real el 2026-12-03 (mismos campos y misma versión del modelo). Si un estado falla, sus municipios se piden de a
 * uno por la API sin clave. Licencia de los datos: no declarada (el código de AlertaDengue es GPL-3.0): se usa con crédito (política del proyecto).
 * Investigación y muestras: ~/vikarg-fishing-work/vectores/README.md y README-2-infodengue.md (2026-12-03).
 */

export const INFODENGUE_API = 'https://info.dengue.mat.br/api/alertcity';
export const INFODENGUE_VIEWER = 'https://info.dengue.mat.br/';
export const MOSQLIMATE_API = 'https://api.mosqlimate.org/api/datastore/infodengue/';
export const DISEASES = ['dengue', 'chikungunya', 'zika'] as const;
export type Disease = (typeof DISEASES)[number];
/** Municipio testigo para saber si hay una corrida nueva del modelo: Porto Alegre (RS). */
export const SENTINEL = '4314902';

const KEY = 'vectors:infodengue';
const RUN_KEY = 'vectors:infodengue:run';
const UA = { 'user-agent': 'VikArg-server/1.0' };

export interface Sede {
  /** Código IBGE de 7 dígitos. */
  c: string;
  n: string;
  uf: string;
  lat: number;
  lon: number;
}

let sedesCache: Sede[] | null = null;
/** Las sedes municipales del IBGE (tools/vectors-data/sedes.mjs). */
export function loadSedes(): Sede[] {
  sedesCache ??= (JSON.parse(readFileSync(new URL('./sedes.json', import.meta.url), 'utf8')) as { sedes: Sede[] }).sedes;
  return sedesCache;
}

export interface DiseaseLevel {
  /** 1 verde, 2 amarillo, 3 naranja, 4 rojo (el `nivel` de InfoDengue). */
  nivel: 1 | 2 | 3 | 4;
  /** Semana epidemiológica, AAAASS (202647). */
  se: number;
  /** Domingo en que empieza esa semana (AAAA-MM-DD). */
  weekStart: string;
  casosEst: number;
  /** Incidencia estimada cada 100.000 habitantes. */
  inc100k: number;
}

export interface VectorPoint {
  code: string;
  municipio: string;
  uf: string;
  lat: number;
  lon: number;
  levels: Partial<Record<Disease, DiseaseLevel>>;
}

export interface VectorState {
  source: string;
  viewer: string;
  /** Cuándo terminó la última corrida completa (ISO). */
  fetchedAt: string;
  /** Lo que identifica esa corrida: versión del modelo y última semana de cada enfermedad en el municipio testigo. */
  key: string;
  /** Municipios leídos (con o sin alerta). */
  total: number;
  /** Solo los municipios con alguna enfermedad en nivel 2 o más (el verde no se dibuja y así la respuesta pesa poco). */
  points: VectorPoint[];
}

interface Run {
  key: string;
  startedAt: string;
  /** Por código IBGE y enfermedad: el nivel de la última semana, o null si la fuente no trae datos de ese municipio. */
  results: Record<string, Partial<Record<Disease, DiseaseLevel | null>>>;
}

interface AlertRow {
  SE?: number;
  nivel?: number;
  casos_est?: number | null;
  p_inc100k?: number | null;
  versao_modelo?: string;
  /** Milisegundos en la API de InfoDengue; «AAAA-MM-DD» en Mosqlimate. */
  data_iniSE?: number | string;
  /** Solo en Mosqlimate. */
  municipio_geocodigo?: number;
}

/**
 * Semana epidemiológica (la del Ministério da Saúde, igual que la MMWR): de domingo a sábado; la semana 1 es la que tiene el 4 de
 * enero. Se calcula sobre la fecha UTC.
 */
export function epiWeek(d: Date): { year: number; week: number } {
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const sunday = day - new Date(day).getUTCDay() * 86_400_000;
  const year = new Date(sunday + 3 * 86_400_000).getUTCFullYear();
  const jan4 = Date.UTC(year, 0, 4);
  const week1 = jan4 - new Date(jan4).getUTCDay() * 86_400_000;
  return { year, week: Math.round((sunday - week1) / (7 * 86_400_000)) + 1 };
}

/** Las últimas 6 semanas (la fuente corrige hacia atrás y publica con una semana de demora); cruzar el año funciona (probado). */
export function alertUrl(geocode: string, disease: Disease, now: Date): string {
  const from = epiWeek(new Date(now.getTime() - 42 * 86_400_000));
  const to = epiWeek(now);
  const q = new URLSearchParams({ geocode, disease, format: 'json', ew_start: String(from.week), ew_end: String(to.week), ey_start: String(from.year), ey_end: String(to.year) });
  return `${INFODENGUE_API}?${q}`;
}

/** La fila de la semana más nueva, o null si no hay datos (zika en muchos municipios). */
export function latestLevel(rows: AlertRow[]): { level: DiseaseLevel; version: string } | null {
  let best: AlertRow | null = null;
  for (const r of rows) if (typeof r.SE === 'number' && (!best || r.SE > best.SE!)) best = r;
  if (!best) return null;
  const nivel = Number(best.nivel);
  if (![1, 2, 3, 4].includes(nivel)) return null;
  const weekStart = typeof best.data_iniSE === 'number' ? new Date(best.data_iniSE).toISOString().slice(0, 10) : typeof best.data_iniSE === 'string' ? best.data_iniSE.slice(0, 10) : '';
  return {
    level: { nivel: nivel as DiseaseLevel['nivel'], se: best.SE!, weekStart, casosEst: Math.round(best.casos_est ?? 0), inc100k: Math.round((best.p_inc100k ?? 0) * 10) / 10 },
    version: best.versao_modelo ?? '',
  };
}

async function fetchRows(fetchImpl: typeof fetch, url: string): Promise<AlertRow[]> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(30_000), headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as unknown;
  // Un pedido mal formado devuelve 200 con {"error_message": ...}.
  if (!Array.isArray(data)) throw new Error(`respuesta inesperada: ${JSON.stringify(data).slice(0, 120)}`);
  return data as AlertRow[];
}

/**
 * La clave de la corrida vigente, según el municipio testigo («dengue:2026-12-01:202647|chikungunya:…|zika:…»), y el domingo de la
 * última semana de cada enfermedad (null si el testigo no tiene datos de esa enfermedad, como zika en Porto Alegre).
 */
export async function sentinel(
  fetchImpl: typeof fetch,
  now: Date,
  sleep: (ms: number) => Promise<void>,
  pauseMs: number,
): Promise<{ key: string; weekStart: Record<Disease, string | null> }> {
  const parts: string[] = [];
  const weekStart = {} as Record<Disease, string | null>;
  for (const d of DISEASES) {
    if (parts.length) await sleep(pauseMs);
    const latest = latestLevel(await fetchRows(fetchImpl, alertUrl(SENTINEL, d, now)));
    parts.push(`${d}:${latest?.version ?? ''}:${latest?.level.se ?? ''}`);
    weekStart[d] = latest?.level.weekStart || null;
  }
  return { key: parts.join('|'), weekStart };
}

interface MosqlimatePage {
  items?: AlertRow[];
  pagination?: { total_pages?: number };
  error?: unknown;
}

/** Todos los municipios de un estado para una enfermedad y una semana (por páginas de 300), por código IBGE. */
export async function fetchMosqlimateUf(
  fetchImpl: typeof fetch,
  apiKey: string,
  disease: Disease,
  uf: string,
  weekStart: string,
  sleep: (ms: number) => Promise<void>,
  pauseMs: number,
): Promise<Map<string, AlertRow>> {
  const out = new Map<string, AlertRow>();
  for (let page = 1, pages = 1; page <= pages && page <= 20; page++) {
    if (page > 1) await sleep(pauseMs);
    const q = new URLSearchParams({ disease, uf, start: weekStart, end: weekStart, per_page: '300', page: String(page) });
    const res = await fetchImpl(`${MOSQLIMATE_API}?${q}`, { signal: AbortSignal.timeout(60_000), headers: { ...UA, 'X-UID-Key': apiKey } });
    if (!res.ok) throw new Error(`Mosqlimate ${uf} ${disease}: HTTP ${res.status}`);
    const body = (await res.json()) as MosqlimatePage;
    if (!Array.isArray(body.items) || body.error) throw new Error(`Mosqlimate ${uf} ${disease}: respuesta inesperada`);
    pages = body.pagination?.total_pages ?? 1;
    for (const r of body.items) if (r.municipio_geocodigo) out.set(String(r.municipio_geocodigo), r);
  }
  return out;
}

export interface RefreshOptions {
  fetchImpl?: typeof fetch;
  now?: Date;
  sleep?: (ms: number) => Promise<void>;
  /** Pausa entre pedidos, para no cargar a la fuente (1 s: ~65 min para los 1.270 municipios y las 3 enfermedades). */
  pauseMs?: number;
  sedes?: Sede[];
  /** Fallas sueltas permitidas antes de cortar la corrida (se guarda el avance y la próxima sigue). */
  maxErrors?: number;
  /** Clave de Mosqlimate: con ella, la corrida completa se pide por estado. */
  mosqlimateKey?: string | null;
}

/**
 * Consulta el testigo y, si hay una corrida nueva del modelo, baja todos los municipios (o sigue la corrida cortada). Devuelve si
 * publicó un estado nuevo.
 */
export async function refreshInfoDengue(db: Db, o: RefreshOptions = {}): Promise<{ changed: boolean; state: VectorState | null }> {
  const fetchImpl = o.fetchImpl ?? fetch;
  const now = o.now ?? new Date();
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const pauseMs = o.pauseMs ?? 1000;
  const sedes = o.sedes ?? loadSedes();
  const maxErrors = o.maxErrors ?? 30;

  const { key, weekStart } = await sentinel(fetchImpl, now, sleep, pauseMs);
  const published = infoDengueState(db);
  if (published?.key === key) return { changed: false, state: published };

  const saved = getSetting(db, RUN_KEY);
  let run = saved ? (JSON.parse(saved) as Run) : null;
  if (!run || run.key !== key) run = { key, startedAt: now.toISOString(), results: {} };
  const save = () => setSetting(db, RUN_KEY, JSON.stringify(run));

  let errors = 0;
  let sinceSave = 0;
  // Por estado con Mosqlimate, si hay clave: la semana es la del testigo (zika, si el testigo no tiene, la del dengue). Un municipio que
  // no viene en la respuesta de su estado queda sin dato (null); un estado que falla se pide después de a un municipio.
  if (o.mosqlimateKey) {
    const ufs = [...new Set(sedes.map((s) => s.uf))];
    for (const d of DISEASES) {
      const week = weekStart[d] ?? weekStart.dengue;
      if (!week) continue;
      for (const uf of ufs) {
        const own = sedes.filter((s) => s.uf === uf);
        if (own.every((s) => run.results[s.c]?.[d] !== undefined)) continue;
        await sleep(pauseMs);
        try {
          const rows = await fetchMosqlimateUf(fetchImpl, o.mosqlimateKey, d, uf, week, sleep, pauseMs);
          for (const s of own) {
            const row = rows.get(s.c);
            run.results[s.c] = { ...run.results[s.c], [d]: row ? (latestLevel([row])?.level ?? null) : null };
          }
          save();
        } catch {
          errors++;
        }
      }
    }
  }
  for (const d of DISEASES) {
    for (const s of sedes) {
      if (run.results[s.c]?.[d] !== undefined) continue;
      await sleep(pauseMs);
      try {
        const latest = latestLevel(await fetchRows(fetchImpl, alertUrl(s.c, d, now)));
        run.results[s.c] = { ...run.results[s.c], [d]: latest?.level ?? null };
      } catch (err) {
        if (++errors > maxErrors) {
          save();
          throw new Error(`InfoDengue: ${errors} fallas; avance guardado (${String(err)})`);
        }
        continue;
      }
      if (++sinceSave >= 50) {
        save();
        sinceSave = 0;
      }
    }
  }
  // Los que fallaron sueltos quedan sin dato en esta corrida: se guardan para el próximo intento con la misma clave.
  const missing = sedes.some((s) => DISEASES.some((d) => run.results[s.c]?.[d] === undefined));
  if (missing) {
    save();
    throw new Error(`InfoDengue: corrida incompleta (${errors} fallas); se reintenta en el próximo ciclo`);
  }

  const points: VectorPoint[] = [];
  for (const s of sedes) {
    const levels: VectorPoint['levels'] = {};
    for (const d of DISEASES) {
      const l = run.results[s.c]?.[d];
      if (l) levels[d] = l;
    }
    if (Object.values(levels).some((l) => l.nivel >= 2)) points.push({ code: s.c, municipio: s.n, uf: s.uf, lat: s.lat, lon: s.lon, levels });
  }
  const state: VectorState = { source: INFODENGUE_API, viewer: INFODENGUE_VIEWER, fetchedAt: now.toISOString(), key, total: sedes.length, points };
  setSetting(db, KEY, JSON.stringify(state));
  setSetting(db, RUN_KEY, '');
  return { changed: true, state };
}

export function infoDengueState(db: Db): VectorState | null {
  const raw = getSetting(db, KEY);
  return raw ? (JSON.parse(raw) as VectorState) : null;
}
