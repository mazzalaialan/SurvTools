import { getSetting, setSetting, type Db } from '../db.ts';
import { UA, type FecalPoint, type FecalState } from './types.ts';

/**
 * Bandera sanitaria de las playas de Montevideo: el mapa de estado de playas de la Intendencia
 * (https://montevideo.gub.uy/estado-de-playas-de-montevideo, iframe https://pci.montevideo.gub.uy/playas/) lee `api/casillas`, un
 * GeoJSON con cada puesto de guardavidas (~32), su playa y la bandera sanitaria (`healthFlag`, con su causa: «Lluvias», «Se superan
 * valores límites para enterococos Decreto 226/25»…, y cuándo vence). Es la decisión de la Intendencia (Decreto 226/25, enterococos
 * desde la Resolución 1136/26), así que no se recalcula con el CSV de muestras. Se agrupa por playa: si algún puesto tiene la bandera,
 * la playa va como no apta con el texto largo de la causa. Es un servicio interno del portal, sin contrato: si cambia, falla la lectura
 * y queda lo último guardado (con su vencimiento, la app deja de mostrarlo). Licencia: el portal dice «licenciados bajo Creative
 * Commons» sin decir cuál, así que se usa como CC BY, con crédito. Muestras: ~/vikarg-fishing-work/cianobacterias/muestras3/.
 */

export const MVD_FLAGS = 'https://pci.montevideo.gub.uy/playas/api/casillas';
export const MVD_FLAGS_VIEWER = 'https://montevideo.gub.uy/estado-de-playas-de-montevideo';
const KEY = 'fecal:montevideo';

interface Casilla {
  geometry?: { coordinates?: number[] };
  properties?: {
    beach?: string;
    beachName?: string;
    beachLocation?: number[];
    healthFlag?: string | boolean;
    healthFlagCauseDesc?: string;
    healthFlagCauseLongDesc?: string;
    healthFlagExpiration?: string;
  };
}

/** La fecha de Montevideo (UTC−3) de un instante ISO. */
const mvdDate = (iso: string) => new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(0, 10);

export function parseMvdFlags(json: unknown, now = new Date()): FecalPoint[] {
  const features = (json as { features?: Casilla[] }).features;
  if (!Array.isArray(features)) throw new Error('respuesta sin features');
  const beaches = new Map<string, Casilla[]>();
  for (const f of features) {
    const id = f.properties?.beach?.trim();
    if (!id) continue;
    beaches.set(id, [...(beaches.get(id) ?? []), f]);
  }
  const out: FecalPoint[] = [];
  for (const list of beaches.values()) {
    const p0 = list[0]!.properties!;
    const [lon, lat] = p0.beachLocation ?? list[0]!.geometry?.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const flagged = list.filter((c) => String(c.properties?.healthFlag) === 'true');
    const expiries = list.map((c) => c.properties?.healthFlagExpiration).filter((e): e is string => !!e && Number.isFinite(Date.parse(e)));
    const validUntil = expiries.length ? new Date(Math.max(...expiries.map(Date.parse))).toISOString() : undefined;
    const causes = [...new Set(flagged.map((c) => (c.properties?.healthFlagCauseLongDesc || c.properties?.healthFlagCauseDesc || '').trim()).filter(Boolean))];
    out.push({
      municipio: 'Montevideo',
      punto: (p0.beachName ?? p0.beach ?? '').trim(),
      lat: Math.round(lat! * 1e5) / 1e5,
      lon: Math.round(lon! * 1e5) / 1e5,
      level: flagged.length ? 'IMPROPIA' : 'PROPIA',
      text: flagged.length ? `Bandera sanitaria. ${causes.join(' ') || 'Sin causa informada.'}` : 'Sin bandera sanitaria.',
      date: validUntil ? mvdDate(validUntil) : mvdDate(now.toISOString()),
      ...(validUntil ? { validUntil } : {}),
    });
  }
  return out;
}

export async function refreshMvdFecal(db: Db, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<FecalState> {
  const res = await fetchImpl(MVD_FLAGS, { signal: AbortSignal.timeout(30_000), headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const points = parseMvdFlags(await res.json(), now);
  if (points.length < 5) throw new Error(`${points.length} playas`);
  const state: FecalState = { source: MVD_FLAGS, viewer: MVD_FLAGS_VIEWER, fetchedAt: now.toISOString(), points };
  setSetting(db, KEY, JSON.stringify(state));
  return state;
}

export function mvdFecalState(db: Db): FecalState | null {
  const raw = getSetting(db, KEY);
  return raw ? (JSON.parse(raw) as FecalState) : null;
}
