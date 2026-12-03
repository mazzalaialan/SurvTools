import { getSetting, setSetting, type Db } from '../db.ts';
import { parseCsv, type CyanoLevel, type CyanoPoint, type CyanoState } from './pba.ts';

/**
 * Cianobacterias en las playas de Montevideo: el monitoreo de calidad de agua de la Intendencia de Montevideo (Unidad Calidad de
 * Agua), datos abiertos en su CKAN (`monitoreo-de-agua-de-playas`, licencia `dag-uy`, Licencia de Datos Abiertos de Uruguay: uso
 * con atribución). El CSV trae, por muestra, la detección visual de cianobacterias: «Ausencia» (estadío 0), «Presencia» (floración
 * incipiente, estadío 1) o «Espuma» (floración desarrollada, estadío 2), según sus metadatos. Se toma la muestra más nueva de cada
 * punto. El CSV no trae coordenadas: van en `POINTS`, ubicadas con OpenStreetMap (© colaboradores de OpenStreetMap, ODbL) el
 * 2026-12-02; las que no están en OSM, aproximadas a mano (`approx`).
 *
 * Para que la app los muestre junto al cianosemáforo de la PBA, el estadío se traduce a un color equivalente (decisión de VikArg,
 * no del organismo): 0 → VERDE, 1 → AMARILLO, 2 → ROJO (con espuma la Intendencia pone bandera sanitaria: no bañarse). El texto
 * muestra siempre el valor original. Se muestrea una vez por semana en temporada (noviembre a abril); fuera de ella casi no hay datos
 * y la app avisa que el dato es viejo. Investigación y muestras: ~/vikarg-fishing-work/cianobacterias/ (2026-12-02).
 */

export const MVD_PACKAGE = 'https://ckan.montevideo.gub.uy/api/3/action/package_show?id=monitoreo-de-agua-de-playas';
/** El CSV conocido, por si el CKAN no contesta. */
export const MVD_CSV =
  'https://ckan-data.montevideo.gub.uy/dataset/b51c24fd-ee40-4eec-a84c-0c4f064859b0/resource/b143b5d2-5721-4efd-8ac5-9edb6e1ae3ac/download/datos_de_calidad_de_agua_en_playas.csv';
export const MVD_VIEWER = 'https://montevideo.gub.uy/estado-de-playas-de-montevideo';
const KEY = 'cyano:montevideo';

/** Los puntos de muestreo (código del CSV) con su ubicación. */
export const POINTS: Record<string, { lat: number; lon: number; approx?: true }> = {
  PE: { lat: -34.8325, lon: -56.4265, approx: true },
  LC: { lat: -34.85842, lon: -56.37627 },
  PB: { lat: -34.87024, lon: -56.34052 },
  Z: { lat: -34.87415, lon: -56.33618 },
  PC: { lat: -34.88758, lon: -56.33125 },
  PY: { lat: -34.89454, lon: -56.30274 },
  SC: { lat: -34.89451, lon: -56.29047 },
  PN: { lat: -34.8930, lon: -56.2700, approx: true },
  PA: { lat: -34.89618, lon: -56.25178 },
  RAM: { lat: -34.91671, lon: -56.17075 },
  BR: { lat: -34.9230, lon: -56.1590, approx: true },
  'POC-B': { lat: -34.9150, lon: -56.1515 },
  POC: { lat: -34.9115, lon: -56.1385 },
  PPB: { lat: -34.89413, lon: -56.12301 },
  BUC: { lat: -34.90002, lon: -56.1192 },
  MAL: { lat: -34.89783, lon: -56.10486 },
  H: { lat: -34.89605, lon: -56.09181 },
  ING: { lat: -34.89586, lon: -56.08514 },
  VDE: { lat: -34.89839, lon: -56.07509 },
  MTA: { lat: -34.89917, lon: -56.06865 },
  CAR: { lat: -34.88676, lon: -56.04042 },
  MIR: { lat: -34.8840, lon: -56.0300, approx: true },
};

const STAGE: Record<string, { level: CyanoLevel; text: string }> = {
  AUSENCIA: { level: 'VERDE', text: 'Ausencia de floraciones (estadío 0)' },
  PRESENCIA: { level: 'AMARILLO', text: 'Presencia: floración incipiente (estadío 1)' },
  ESPUMA: { level: 'ROJO', text: 'Espuma: floración desarrollada (estadío 2)' },
};

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .trim();

/** La muestra más nueva de cada punto conocido, con el estadío de cianobacterias. */
export function parseMontevideoCsv(text: string): CyanoPoint[] {
  const rows = parseCsv(text);
  const head = rows.shift()?.map((h) => h.trim().toLowerCase()) ?? [];
  const col = (n: string) => head.indexOf(n);
  const iF = col('fecha_muestra');
  const iC = col('desc_abreviada_punto');
  const iL = col('desc_lugar_muestreo');
  const iY = col('cianobacterias');
  if ([iF, iC, iL, iY].some((i) => i < 0)) throw new Error('el CSV cambió de columnas');
  const latest = new Map<string, string[]>();
  for (const r of rows) {
    const code = (r[iC] ?? '').trim();
    const date = (r[iF] ?? '').trim();
    if (!POINTS[code] || !/^\d{4}-\d{2}-\d{2}/.test(date) || !STAGE[norm(r[iY] ?? '')]) continue;
    const prev = latest.get(code);
    if (!prev || prev[iF]! < date) latest.set(code, r);
  }
  return [...latest.entries()].map(([code, r]) => {
    const p = POINTS[code]!;
    const stage = STAGE[norm(r[iY]!)]!;
    return {
      municipio: 'Montevideo',
      punto: (r[iL] ?? code).trim(),
      lat: p.lat,
      lon: p.lon,
      level: stage.level,
      text: `${r[iF]!.slice(0, 10).split('-').reverse().join('/')}. ${stage.text}. Detección visual.`,
      date: r[iF]!.slice(0, 10),
      ...(p.approx ? { approx: true } : {}),
    };
  });
}

/** La dirección del CSV según el CKAN (si cambia de recurso, se sigue); si el CKAN falla, la conocida. */
async function csvUrl(fetchImpl: typeof fetch): Promise<string> {
  try {
    const res = await fetchImpl(MVD_PACKAGE, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'VikArg-server/1.0' } });
    if (!res.ok) return MVD_CSV;
    const pkg = (await res.json()) as { result?: { resources?: { url?: string; format?: string; name?: string }[] } };
    const csv = pkg.result?.resources?.find((r) => /csv/i.test(r.format ?? '') && /calidad|playa/i.test(`${r.name} ${r.url}`));
    return csv?.url ?? MVD_CSV;
  } catch {
    return MVD_CSV;
  }
}

/** Lee el CSV y guarda los puntos. Si falla, queda lo último leído. */
export async function refreshMontevideoCyano(db: Db, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<CyanoState> {
  const url = await csvUrl(fetchImpl);
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(60_000), headers: { 'user-agent': 'VikArg-server/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const points = parseMontevideoCsv(await res.text());
  if (points.length < 10) throw new Error(`CSV con ${points.length} puntos`);
  const lm = res.headers.get('last-modified');
  const modifiedAt = lm && Number.isFinite(Date.parse(lm)) ? new Date(lm).toISOString() : null;
  const state: CyanoState = { source: url, viewer: MVD_VIEWER, fetchedAt: now.toISOString(), modifiedAt, points };
  setSetting(db, KEY, JSON.stringify(state));
  return state;
}

export function montevideoCyanoState(db: Db): CyanoState | null {
  const raw = getSetting(db, KEY);
  return raw ? (JSON.parse(raw) as CyanoState) : null;
}
