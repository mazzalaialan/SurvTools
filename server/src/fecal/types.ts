/**
 * Bacterias fecales en playas (balneabilidad): tipos comunes a las fuentes (ima.ts, iat.ts, montevideo.ts). Cada organismo dice si
 * una playa es apta o no para bañarse según su norma (CONAMA 274/2000 en Brasil, Decreto 226/25 en Uruguay); acá se guarda esa
 * conclusión tal cual, sin recalcularla. Es un dato de salud: la app lo muestra como aviso «informativo» con el texto del organismo y
 * la fecha del dato. Investigación y muestras: ~/vikarg-fishing-work/cianobacterias/README-3-fecales.md (2026-12-03).
 */

/** Apta o no apta, como lo decide el organismo. Las fuentes no dan pasos intermedios. */
export type FecalLevel = 'PROPIA' | 'IMPROPIA';

export interface FecalPoint {
  municipio: string;
  /** Playa y punto de muestreo. */
  punto: string;
  lat: number;
  lon: number;
  level: FecalLevel;
  /** El texto del organismo, tal cual («IMPRÓPRIO», «Se recomienda no bañarse en las 24hs posteriores a lluvias.»). */
  text: string;
  /** Fecha del dato (AAAA-MM-DD): la del boletín o la de la bandera; null si la fuente no la da. */
  date: string | null;
  /** Hasta cuándo vale (ISO), si la fuente lo dice (la bandera sanitaria de Montevideo vence sola). */
  validUntil?: string;
}

export interface FecalState {
  source: string;
  viewer: string;
  /** Cuándo se leyó por última vez con éxito (ISO). */
  fetchedAt: string;
  points: FecalPoint[];
}

export const UA = { 'user-agent': 'VikArg-server/1.0' };

/** «PRÓPRIO», «Própria», «IMPRÓPRIO»… → apta o no; null si no es ninguna de las dos («Sem Informação»). */
export function fecalLevel(text: string): FecalLevel | null {
  const t = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase();
  if (/^IMPROPRI[AO]$/.test(t)) return 'IMPROPIA';
  if (/^PROPRI[AO]$/.test(t)) return 'PROPIA';
  return null;
}
