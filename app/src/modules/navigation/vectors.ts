import { useEffect, useState } from 'react';
import { useSettings } from '@/core/settings/settings';
import { sourceEnabled } from './sources';

/**
 * Enfermedades por mosquitos que lee el servidor propio (`GET /api/vectors`, server/src/vectors/): hoy, InfoDengue (Fiocruz/FGV), con
 * el nivel de alerta semanal de dengue, chikungunya y zika por municipio del sur de Brasil y Mato Grosso do Sul, de 1 (verde) a 4
 * (rojo). El servidor manda solo los municipios con alguna enfermedad en nivel 2 o más; el verde no se dibuja. Se muestra como aviso
 * informativo (no oficial) con la semana del dato. Sin aviso push.
 */
export type Disease = 'dengue' | 'chikungunya' | 'zika';
export const DISEASES: Disease[] = ['dengue', 'chikungunya', 'zika'];

export interface DiseaseLevel {
  nivel: 1 | 2 | 3 | 4;
  /** Semana epidemiológica, AAAASS. */
  se: number;
  /** Domingo en que empieza la semana (AAAA-MM-DD). */
  weekStart: string;
  casosEst: number;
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
  fetchedAt: string;
  total: number;
  points: VectorPoint[];
}

export interface VectorSet {
  infodengue: VectorState | null;
}

export async function fetchVectors(server: string): Promise<VectorSet> {
  const res = await fetch(`${server.replace(/\/+$/, '')}/api/vectors`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`servidor ${res.status}`);
  const data = (await res.json()) as Partial<VectorSet>;
  if (data.infodengue && !Array.isArray(data.infodengue.points)) throw new Error('respuesta inesperada');
  return { infodengue: data.infodengue ?? null };
}

/**
 * En el mapa, solo semanas que empezaron hace hasta 28 días: InfoDengue publica con una semana de demora y corrige hacia atrás, así
 * que la última semana suele tener entre 8 y 14 días. Más viejo, el servidor dejó de actualizarse y el dato ya no sirve.
 */
export const VECTOR_MAP_MAX_DAYS = 28;

export interface VectorMapPoint extends VectorPoint {
  /** El nivel más alto entre las enfermedades vigentes (2 a 4): el color del mosquito. */
  top: 2 | 3 | 4;
}

/** Los municipios para el mapa: las enfermedades con dato vigente y, de ellas, el nivel más alto, si es 2 o más. */
export function vectorMapPoints(set: VectorSet | null, now = Date.now(), commercial?: boolean): VectorMapPoint[] {
  if (!set?.infodengue || !sourceEnabled('infodengue', commercial)) return [];
  const out: VectorMapPoint[] = [];
  for (const p of set.infodengue.points) {
    const levels: VectorPoint['levels'] = {};
    for (const d of DISEASES) {
      const l = p.levels[d];
      if (l && (now - Date.parse(`${l.weekStart}T12:00:00-03:00`)) / 86_400_000 <= VECTOR_MAP_MAX_DAYS) levels[d] = l;
    }
    const top = Math.max(0, ...Object.values(levels).map((l) => l.nivel));
    if (top >= 2) out.push({ ...p, levels, top: top as 2 | 3 | 4 });
  }
  return out;
}

const STORE = 'vikarg.vectors.last';
export function loadSavedVectors(): VectorSet | null {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as VectorSet) : null;
  } catch {
    return null;
  }
}
function saveVectors(s: VectorSet): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    /* sin almacenamiento: se ve igual con conexión */
  }
}

/** Lo guardado al instante y, si `enabled`, hay servidor y conexión, lo que trae el servidor (y lo guarda). */
export function useVectors(enabled: boolean): { data: VectorSet | null; state: 'idle' | 'loading' | 'ok' | 'error' } {
  const server = useSettings((s) => s.settings.serverUrl)?.trim() || null;
  const [data, setData] = useState<VectorSet | null>(() => loadSavedVectors());
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  useEffect(() => {
    if (!enabled || !server) return;
    if (!navigator.onLine) {
      setState('error');
      return;
    }
    let cancelled = false;
    setState('loading');
    fetchVectors(server).then(
      (s) => {
        if (cancelled) return;
        if (s.infodengue) {
          saveVectors(s);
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
