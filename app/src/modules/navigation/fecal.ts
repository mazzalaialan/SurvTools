import { useEffect, useState } from 'react';
import { useSettings } from '@/core/settings/settings';
import { sourceEnabled } from './sources';

/**
 * Bacterias fecales en playas (balneabilidad) que lee el servidor propio (`GET /api/fecal`, server/src/fecal/): IMA Santa Catarina,
 * IAT Paraná y la bandera sanitaria de las playas de Montevideo. Cada organismo dice si la playa es apta o no según su norma (CONAMA
 * 274/2000, Decreto 226/25 de Uruguay); se muestra esa conclusión con su texto tal cual, como aviso informativo (no oficial) y con la
 * fecha del dato. No hay aviso push: cambian cada semana, o en el día con la lluvia.
 */
export type FecalLevel = 'PROPIA' | 'IMPROPIA';

export interface FecalPoint {
  municipio: string;
  punto: string;
  lat: number;
  lon: number;
  level: FecalLevel;
  text: string;
  date: string | null;
  /** Hasta cuándo vale (la bandera de Montevideo vence sola). */
  validUntil?: string;
}

export interface FecalState {
  source: string;
  viewer: string;
  fetchedAt: string;
  points: FecalPoint[];
}

export type FecalSource = 'ima' | 'iat' | 'montevideo';
export type FecalSet = Partial<Record<FecalSource, FecalState | null>>;
export interface SourcedFecalPoint extends FecalPoint {
  src: FecalSource;
}

const SOURCE_ID = { ima: 'ima-sc-balneabilidade', iat: 'iat-pr-balneabilidade', montevideo: 'mvd-bandera-sanitaria' } as const;
export const FECAL_SOURCES = Object.keys(SOURCE_ID) as FecalSource[];

export async function fetchFecal(server: string): Promise<FecalSet> {
  const res = await fetch(`${server.replace(/\/+$/, '')}/api/fecal`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`servidor ${res.status}`);
  const data = (await res.json()) as FecalSet;
  for (const k of FECAL_SOURCES) if (data[k] && !Array.isArray(data[k]!.points)) throw new Error('respuesta inesperada');
  return Object.fromEntries(FECAL_SOURCES.map((k) => [k, data[k] ?? null]));
}

/** Los puntos de todas las fuentes prendidas, con su fuente. */
export function fecalPoints(set: FecalSet | null, commercial?: boolean): SourcedFecalPoint[] {
  if (!set) return [];
  return FECAL_SOURCES.flatMap((src) => (sourceEnabled(SOURCE_ID[src], commercial) ? (set[src]?.points ?? []).map((p) => ({ ...p, src })) : []));
}

/** Como las cianobacterias: en el mapa, solo datos de hasta 14 días (las fuentes de Brasil publican una vez por semana). */
export const FECAL_MAP_MAX_DAYS = 14;

/**
 * Los puntos para el mapa de alertas: con fecha de hasta `FECAL_MAP_MAX_DAYS` días y, si la fuente dice hasta cuándo vale (la
 * bandera de Montevideo), sin vencer. Sin fecha no se muestra (la capa del IAT trae la temporada pasada sin fecha del último boletín).
 */
export function fecalMapPoints(points: SourcedFecalPoint[], now = Date.now()): SourcedFecalPoint[] {
  return points.filter((p) => {
    if (!p.date) return false;
    if (p.validUntil && Date.parse(p.validUntil) < now) return false;
    return (now - Date.parse(`${p.date}T12:00:00-03:00`)) / 86_400_000 <= FECAL_MAP_MAX_DAYS;
  });
}

const STORE = 'vikarg.fecal.last';
export function loadSavedFecal(): FecalSet | null {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as FecalSet) : null;
  } catch {
    return null;
  }
}
function saveFecal(s: FecalSet): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    /* sin almacenamiento: se ve igual con conexión */
  }
}

/** Lo guardado al instante y, si `enabled`, hay servidor y conexión, lo que trae el servidor (y lo guarda). */
export function useFecal(enabled: boolean): { data: FecalSet | null; state: 'idle' | 'loading' | 'ok' | 'error' } {
  const server = useSettings((s) => s.settings.serverUrl)?.trim() || null;
  const [data, setData] = useState<FecalSet | null>(() => loadSavedFecal());
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  useEffect(() => {
    if (!enabled || !server) return;
    if (!navigator.onLine) {
      setState('error');
      return;
    }
    let cancelled = false;
    setState('loading');
    fetchFecal(server).then(
      (s) => {
        if (cancelled) return;
        if (FECAL_SOURCES.some((k) => s[k])) {
          saveFecal(s);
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
  return { data, state };
}
