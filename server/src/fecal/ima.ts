import { getSetting, setSetting, type Db } from '../db.ts';
import { fecalLevel, UA, type FecalPoint, type FecalState } from './types.ts';

/**
 * Balneabilidad de Santa Catarina (Brasil): el IMA (Instituto do Meio Ambiente de SC) publica todos los viernes, todo el año, si cada
 * uno de ~260 puntos de playa es PRÓPRIO o IMPRÓPRIO para el baño según la CONAMA 274/2000 (E. coli en 5 semanas). Su propio mapa lee
 * `/relatorio/mapa`, cuya primera línea es un JSON con todos los puntos, con coordenadas y condición: una sola consulta. El mapa no
 * trae la fecha: se toma la del último informe semanal enlazado en la página principal (`/relatorio/downloadPDF/AAAA-MM-DD`).
 * Sin licencia declarada: se usa con el crédito (política del proyecto). Muestras: ~/vikarg-fishing-work/cianobacterias/muestras3/.
 */

export const IMA_BASE = 'https://balneabilidade.ima.sc.gov.br';
export const IMA_MAP = `${IMA_BASE}/relatorio/mapa`;
const KEY = 'fecal:ima';

interface ImaRow {
  MUNICIPIO?: string;
  BALNEARIO?: string;
  PONTO_NOME?: string;
  LOCALIZACAO?: string;
  LATITUDE?: string | number;
  LONGITUDE?: string | number;
  CONDICAO?: string;
}

/** Los puntos del JSON del mapa (la primera línea de la respuesta). */
export function parseImaMap(body: string, date: string | null): FecalPoint[] {
  const line = body.split('\n', 1)[0]!.trim();
  const start = line.indexOf('[');
  const end = line.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error('el mapa no trae el JSON de los puntos');
  const rows = JSON.parse(line.slice(start, end + 1)) as ImaRow[];
  const out: FecalPoint[] = [];
  for (const r of rows) {
    const lat = Number(r.LATITUDE);
    const lon = Number(r.LONGITUDE);
    const level = fecalLevel(r.CONDICAO ?? '');
    if (!level || !Number.isFinite(lat) || !Number.isFinite(lon) || lat > -20 || lat < -32 || lon > -45 || lon < -55) continue;
    const loc = (r.LOCALIZACAO ?? '').trim();
    out.push({
      municipio: (r.MUNICIPIO ?? '').trim(),
      punto: [r.BALNEARIO, r.PONTO_NOME].map((s) => (s ?? '').trim()).filter(Boolean).join(', '),
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
      level,
      text: `${(r.CONDICAO ?? '').trim()}${loc ? `. ${loc}` : ''}`,
      date,
    });
  }
  return out;
}

/** La fecha del informe más nuevo enlazado en la página principal, o null. */
export function imaReportDate(html: string): string | null {
  const dates = [...html.matchAll(/downloadPDF\/(\d{4}-\d{2}-\d{2})/g)].map((m) => m[1]!);
  return dates.length ? dates.sort().at(-1)! : null;
}

export async function refreshImaFecal(db: Db, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<FecalState> {
  let date: string | null = null;
  try {
    const home = await fetchImpl(`${IMA_BASE}/`, { signal: AbortSignal.timeout(30_000), headers: UA });
    if (home.ok) date = imaReportDate(await home.text());
  } catch {
    /* sin fecha: la app lo trata como dato sin fecha */
  }
  const res = await fetchImpl(IMA_MAP, { signal: AbortSignal.timeout(60_000), headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const points = parseImaMap(await res.text(), date);
  if (points.length < 50) throw new Error(`mapa con ${points.length} puntos`);
  const state: FecalState = { source: IMA_MAP, viewer: `${IMA_BASE}/`, fetchedAt: now.toISOString(), points };
  setSetting(db, KEY, JSON.stringify(state));
  return state;
}

export function imaFecalState(db: Db): FecalState | null {
  const raw = getSetting(db, KEY);
  return raw ? (JSON.parse(raw) as FecalState) : null;
}
