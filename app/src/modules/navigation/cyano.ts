import { distanceMeters } from '@/core/geo/geo';

/**
 * Cianobacterias: el cianosemáforo de la Provincia de Buenos Aires que lee el servidor propio (`GET /api/cyano`, ver
 * server/src/cyano/pba.ts). Es un dato de salud: el color y el texto de cada punto se muestran tal cual los publica el organismo, como
 * aviso informativo (no oficial), con la fecha del dato. Naranja y rojo llevan bandera sanitaria (no meterse al agua).
 */
export type CyanoLevel = 'VERDE' | 'AMARILLO' | 'NARANJA' | 'ROJO' | 'SIN DATOS';

export interface CyanoPoint {
  municipio: string;
  punto: string;
  lat: number;
  lon: number;
  level: CyanoLevel;
  text: string;
  /** Fecha del dato (AAAA-MM-DD) leída del texto, si la trae. */
  date: string | null;
}

export interface CyanoState {
  source: string;
  viewer: string;
  fetchedAt: string;
  modifiedAt: string | null;
  points: CyanoPoint[];
}

/** Hasta dónde se buscan puntos alrededor del lugar elegido. */
export const CYANO_RADIUS_KM = 30;
/** Más viejo que esto, se avisa que el dato puede no estar al día (el organismo publica más o menos una vez por semana). */
export const CYANO_STALE_DAYS = 7;

/** Naranja y rojo: bandera sanitaria. */
export const isAlert = (l: CyanoLevel) => l === 'NARANJA' || l === 'ROJO';

const RANK: Record<CyanoLevel, number> = { ROJO: 4, NARANJA: 3, AMARILLO: 2, VERDE: 1, 'SIN DATOS': 0 };

export async function fetchCyano(server: string): Promise<CyanoState | null> {
  const res = await fetch(`${server.replace(/\/+$/, '')}/api/cyano`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`servidor ${res.status}`);
  const data = (await res.json()) as { pba?: CyanoState | null };
  if (data.pba && !Array.isArray(data.pba.points)) throw new Error('respuesta inesperada');
  return data.pba ?? null;
}

export interface NearCyano {
  point: CyanoPoint;
  km: number;
}

/** Los puntos a menos de `maxKm` del lugar: primero los de más riesgo, después los más cercanos. */
export function nearbyCyano(points: CyanoPoint[], lat: number, lon: number, maxKm = CYANO_RADIUS_KM, count = 8): NearCyano[] {
  return points
    .map((point) => ({ point, km: distanceMeters({ lat, lon }, point) / 1000 }))
    .filter((n) => n.km <= maxKm)
    .sort((a, b) => RANK[b.point.level] - RANK[a.point.level] || a.km - b.km)
    .slice(0, count);
}

/** La fecha del dato más nuevo (la del texto o, si no la trae, la del archivo). */
export function cyanoDataDate(state: CyanoState): string | null {
  const dates = state.points.map((p) => p.date).filter((d): d is string => !!d);
  if (dates.length) return dates.sort().at(-1)!;
  return state.modifiedAt ? state.modifiedAt.slice(0, 10) : null;
}

/** ¿El dato tiene más de `CYANO_STALE_DAYS` días? */
export function cyanoStale(state: CyanoState, now = Date.now()): boolean {
  const d = cyanoDataDate(state);
  if (!d) return true;
  return now - Date.parse(`${d}T12:00:00-03:00`) > CYANO_STALE_DAYS * 86_400_000;
}

const STORE = 'vikarg.cyano.pba.last';
export function loadSavedCyano(): CyanoState | null {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as CyanoState) : null;
  } catch {
    return null;
  }
}
export function saveCyano(s: CyanoState): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    /* sin almacenamiento: se ve igual con conexión */
  }
}
