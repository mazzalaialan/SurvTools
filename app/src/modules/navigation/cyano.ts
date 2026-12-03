import { useEffect, useState } from 'react';
import { distanceMeters } from '@/core/geo/geo';
import { useSettings } from '@/core/settings/settings';
import { sourceEnabled } from './sources';

/**
 * Cianobacterias que lee el servidor propio (`GET /api/cyano`): el cianosemáforo de la Provincia de Buenos Aires
 * (server/src/cyano/pba.ts) y las playas de Montevideo (server/src/cyano/montevideo.ts; su estadío 0, 1 o 2 llega ya traducido a
 * verde, amarillo o rojo, con el texto original). Es un dato de salud: el texto de cada punto es el del organismo, como aviso
 * informativo (no oficial), con la fecha del dato. Naranja y rojo llevan bandera sanitaria (no meterse al agua).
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
  /** Ubicación aproximada (playas de Montevideo que no están en OpenStreetMap). */
  approx?: boolean;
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
/** Amarillo: riesgo bajo, precaución (sin bandera sanitaria); también se avisa (pedido del dueño, 2026-12-02). */
export const isCaution = (l: CyanoLevel) => l === 'AMARILLO';

const RANK: Record<CyanoLevel, number> = { ROJO: 4, NARANJA: 3, AMARILLO: 2, VERDE: 1, 'SIN DATOS': 0 };

/** De qué fuente es cada punto. */
export type CyanoSource = 'pba' | 'montevideo' | 'aic' | 'uruguay';
/** Lo último de cada fuente (un servidor viejo trae solo `pba`). */
export type CyanoSet = Partial<Record<CyanoSource, CyanoState | null>>;
export interface SourcedCyanoPoint extends CyanoPoint {
  src: CyanoSource;
}

const SOURCE_ID = { pba: 'pba-ciano', montevideo: 'mvd-playas', aic: 'aic-ciano', uruguay: 'uy-ambiente-ciano' } as const;
const SOURCES = Object.keys(SOURCE_ID) as CyanoSource[];
export const CYANO_SOURCES: readonly CyanoSource[] = SOURCES;

export async function fetchCyano(server: string): Promise<CyanoSet> {
  const res = await fetch(`${server.replace(/\/+$/, '')}/api/cyano`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`servidor ${res.status}`);
  const data = (await res.json()) as CyanoSet;
  for (const k of SOURCES) if (data[k] && !Array.isArray(data[k]!.points)) throw new Error('respuesta inesperada');
  return Object.fromEntries(SOURCES.map((k) => [k, data[k] ?? null]));
}

/** Los puntos de todas las fuentes prendidas (en una copia paga se puede apagar cada una), con su fuente. */
export function cyanoPoints(set: CyanoSet | null, commercial?: boolean): SourcedCyanoPoint[] {
  if (!set) return [];
  return SOURCES.flatMap((src) => (sourceEnabled(SOURCE_ID[src], commercial) ? (set[src]?.points ?? []).map((p) => ({ ...p, src })) : []));
}

export interface NearCyano {
  point: CyanoPoint;
  km: number;
}

/** Los puntos a menos de `maxKm` del lugar: primero los de más riesgo, después los más cercanos. */
export function nearbyCyano<P extends CyanoPoint>(points: P[], lat: number, lon: number, maxKm = CYANO_RADIUS_KM, count = 8): { point: P; km: number }[] {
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

const ageDays = (iso: string, now: number) => (now - Date.parse(`${iso}T12:00:00-03:00`)) / 86_400_000;

/** ¿El dato tiene más de `CYANO_STALE_DAYS` días? */
export function cyanoStale(state: CyanoState, now = Date.now()): boolean {
  const d = cyanoDataDate(state);
  if (!d) return true;
  return ageDays(d, now) > CYANO_STALE_DAYS;
}

/**
 * En el mapa de alertas se dibujan los puntos amarillos, naranjas y rojos cuyo dato tenga hasta este tiempo: más viejo
 * (fuera de temporada, o una fuente que dejó de publicar) no se muestra como alerta en el mapa; en Navegación se ve igual, con el aviso
 * de dato viejo. Es el doble del aviso de «dato viejo» porque las dos fuentes publican una vez por semana.
 */
export const CYANO_MAP_MAX_DAYS = 14;

/** Los puntos para el mapa de alertas: amarillo, naranja y rojo (sin verde ni «sin datos»), con el dato al día. */
export function cyanoMapAlerts(points: SourcedCyanoPoint[], now = Date.now()): SourcedCyanoPoint[] {
  return points.filter((p) => (isAlert(p.level) || isCaution(p.level)) && !!p.date && ageDays(p.date, now) <= CYANO_MAP_MAX_DAYS);
}

const STORE = 'vikarg.cyano.last';
/** Antes de Montevideo se guardaba solo el cianosemáforo de la PBA. */
const OLD_STORE = 'vikarg.cyano.pba.last';
export function loadSavedCyano(): CyanoSet | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) return JSON.parse(raw) as CyanoSet;
    const old = localStorage.getItem(OLD_STORE);
    return old ? { pba: JSON.parse(old) as CyanoState } : null;
  } catch {
    return null;
  }
}
export function saveCyano(s: CyanoSet): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
    localStorage.removeItem(OLD_STORE);
  } catch {
    /* sin almacenamiento: se ve igual con conexión */
  }
}

/** Una consulta compartida por la tarjeta de Navegación y el mapa de alertas (las dos pueden estar montadas a la vez). */
let inflight: { server: string; at: number; p: Promise<CyanoSet> } | null = null;
function fetchShared(server: string): Promise<CyanoSet> {
  if (inflight && inflight.server === server && Date.now() - inflight.at < 10 * 60_000) return inflight.p;
  const p = fetchCyano(server);
  inflight = { server, at: Date.now(), p };
  p.catch(() => {
    if (inflight?.p === p) inflight = null;
  });
  return p;
}

/**
 * Lo último de cianobacterias: lo guardado en el teléfono al instante y, si `enabled`, hay servidor propio y conexión, lo que trae el
 * servidor (y lo guarda). `state` dice si se está bajando o si falló (sin conexión: `error`, con lo guardado a la vista).
 */
export function useCyano(enabled: boolean): { data: CyanoSet | null; state: 'idle' | 'loading' | 'ok' | 'error'; server: string | null } {
  const server = useSettings((s) => s.settings.serverUrl)?.trim() || null;
  const [data, setData] = useState<CyanoSet | null>(() => loadSavedCyano());
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  useEffect(() => {
    if (!enabled || !server) return;
    if (!navigator.onLine) {
      setState('error');
      return;
    }
    let cancelled = false;
    setState('loading');
    fetchShared(server).then(
      (s) => {
        if (cancelled) return;
        if (SOURCES.some((k) => s[k])) {
          saveCyano(s);
          setData(s);
        }
        setState('ok');
      },
      () => !cancelled && setState('error'),
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, server]);
  return { data, state, server };
}
