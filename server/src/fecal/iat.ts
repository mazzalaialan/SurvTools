import { getSetting, setSetting, type Db } from '../db.ts';
import { fecalLevel, UA, type FecalPoint, type FecalState } from './types.ts';

/**
 * Balneabilidad de Paraná (Brasil): el IAT (Instituto Água e Terra) publica en temporada (de mediados de diciembre a febrero) un
 * boletín semanal de ~76 puntos del litoral y del lago de Itaipú (Costa Oeste), Próprio o Impróprio según la CONAMA 274/2000. Su capa
 * ArcGIS pública «Balneabilidade Atual» trae cada punto con coordenadas, `situacao_atual` y la condición de cada boletín de la
 * temporada (`b1`…`b11`, con su fecha en `b1_data`…, que a veces viene vacía). La fecha del dato es la del último boletín con
 * condición; si ese boletín no trae fecha, queda sin fecha y la app no lo muestra como dato al día (así la temporada pasada no aparece
 * como actual). Sin licencia declarada (`licenseInfo` vacío): se usa con el crédito. A verificar el 18/12/2026, cuando empieza la
 * temporada 2026-27, que esta capa se renueve. El 2026-12-03 el IAT la mudó de `Geoprocessamento/balneabilidade` a
 * `Boletins_Balneabilidade` (mismos campos y puntos; la encontramos en su app «Balneabilidade» del portal). Muestras: ~/vikarg-fishing-work/cianobacterias/muestras3/.
 */

export const IAT_LAYER = 'https://geopr.iat.pr.gov.br/server/rest/services/Boletins_Balneabilidade/FeatureServer/0';
export const IAT_QUERY = `${IAT_LAYER}/query?where=1%3D1&outFields=*&outSR=4326&f=geojson`;
export const IAT_VIEWER = 'https://www.iat.pr.gov.br/Pagina/Balneabilidade';
const KEY = 'fecal:iat';

type Props = Record<string, unknown>;

/** La fecha (AAAA-MM-DD, hora de Brasil) del último boletín con condición, o null si ese boletín no la trae. */
export function iatBulletinDate(p: Props): string | null {
  for (let i = 11; i >= 1; i--) {
    if (!fecalLevel(String(p[`b${i}`] ?? ''))) continue;
    const ms = Number(p[`b${i}_data`]);
    if (p[`b${i}_data`] == null || !Number.isFinite(ms) || ms <= 0) return null;
    return new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);
  }
  return null;
}

export function parseIatGeojson(json: unknown): FecalPoint[] {
  const features = (json as { features?: { geometry?: { coordinates?: number[] }; properties?: Props }[] }).features;
  if (!Array.isArray(features)) throw new Error('respuesta sin features');
  const out: FecalPoint[] = [];
  for (const f of features) {
    const p = f.properties ?? {};
    const [lon, lat] = f.geometry?.coordinates ?? [Number(p.longitude), Number(p.latitude)];
    const situ = String(p.situacao_atual ?? '').trim();
    const level = fecalLevel(situ);
    if (!level || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const local = String(p.local ?? '').trim();
    out.push({
      municipio: String(p.municipio ?? '').trim(),
      punto: [p.praia_rio, local].map((s) => String(s ?? '').trim()).filter(Boolean).join(', '),
      lat: Math.round(lat! * 1e5) / 1e5,
      lon: Math.round(lon! * 1e5) / 1e5,
      level,
      text: situ,
      date: iatBulletinDate(p),
    });
  }
  return out;
}

export async function refreshIatFecal(db: Db, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<FecalState> {
  const res = await fetchImpl(IAT_QUERY, { signal: AbortSignal.timeout(60_000), headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const points = parseIatGeojson(await res.json());
  if (points.length < 20) throw new Error(`capa con ${points.length} puntos`);
  const state: FecalState = { source: IAT_LAYER, viewer: IAT_VIEWER, fetchedAt: now.toISOString(), points };
  setSetting(db, KEY, JSON.stringify(state));
  return state;
}

export function iatFecalState(db: Db): FecalState | null {
  const raw = getSetting(db, KEY);
  return raw ? (JSON.parse(raw) as FecalState) : null;
}
