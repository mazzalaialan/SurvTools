import { createTidePredictor } from '@neaps/tide-predictor';
import { distanceMeters } from '@/core/geo/geo';
import { loadDataFile } from '@/modules/emergency/dataFile';

/**
 * Mareas sin conexión: la altura se calcula en el teléfono con constantes armónicas (tools/tide-data → `data/tides.json`,
 * TICON-4, CC BY 4.0) y el cálculo de @neaps/tide-predictor (MIT). Es la marea astronómica: no incluye viento, presión ni crecidas
 * (en el Río de la Plata y en el Delta pesan mucho). Uruguay y Bolivia no tienen estación.
 */
export interface TideStation {
  id: string;
  /** Nombre en el idioma del lugar (el que se muestra si no hay uno para el idioma de la app). */
  name: string;
  /** El nombre en otro idioma, solo donde cambia («Isla de Pascua» → «Easter Island»). */
  names?: { es?: string; en?: string; pt?: string };
  country: string;
  lat: number;
  lon: number;
  timezone: string;
  source: string;
  license: string;
  issues: string[];
  /** Niveles de referencia en metros sobre el cero del mareógrafo. */
  datums: { MSL?: number; LAT?: number; HAT?: number };
  /** [nombre, amplitud (m), fase (° UTC)] */
  constituents: [string, number, number][];
}

export interface TidesData {
  generatedAt: string;
  source: string;
  stations: TideStation[];
}

export function loadTides(): Promise<TidesData> {
  return loadDataFile<TidesData>('tides.json');
}

/** Hasta dónde se considera cercana una estación: más lejos, la marea del lugar puede ser muy distinta. */
export const NEAR_KM = 100;

/**
 * ¿La marea de acá depende mucho del viento y del caudal? Pasa en el Río de la Plata y el Delta del Paraná: la estación «Buenos Aires»
 * o un lugar dentro de ese estuario. Con vientos del sudeste (sudestada) el agua sube más de un metro sobre lo calculado y con
 * viento del oeste o norte baja; las crecidas del Paraná y del Uruguay también suman.
 */
export function isEstuary(station: Pick<TideStation, 'name'>, lat: number, lon: number): boolean {
  return station.name === 'Buenos Aires' || (lat <= -32.5 && lat >= -36.5 && lon >= -61 && lon <= -54.5);
}

export interface NearStation {
  station: TideStation;
  km: number;
}

/** Las estaciones más cercanas a un punto, de menor a mayor distancia. */
export function nearestStations(stations: TideStation[], lat: number, lon: number, count = 3): NearStation[] {
  return stations
    .map((station) => ({ station, km: distanceMeters({ lat, lon }, station) / 1000 }))
    .sort((a, b) => a.km - b.km)
    .slice(0, count);
}

/** El nombre de la estación en el idioma de la app («es», «en», «pt», o con región: «pt-BR»). */
export function tideName(s: Pick<TideStation, 'name' | 'names'>, lang: string): string {
  const l = lang.slice(0, 2) as 'es' | 'en' | 'pt';
  return s.names?.[l] ?? s.name;
}

const predictor = (s: TideStation) => createTidePredictor(s.constituents.map(([name, amplitude, phase]) => ({ name, amplitude, phase })));

export interface TideExtreme {
  time: Date;
  /** Metros sobre (+) o bajo (−) el nivel medio del mar de la estación. */
  level: number;
  high: boolean;
}

/**
 * Pleamares y bajamares entre dos instantes. Donde la marea es chica y deformada por el agua baja (Rio de Janeiro, Rio Grande), el
 * predictor a veces da dos pleamares o dos bajamares seguidas (una ondulación); como en las tablas, de dos iguales seguidas queda la más
 * marcada (la pleamar más alta, la bajamar más baja), así siempre se alternan.
 */
export function tideExtremes(s: TideStation, start: Date, end: Date): TideExtreme[] {
  const out: TideExtreme[] = [];
  for (const e of predictor(s).getExtremesPrediction({ start, end })) {
    const x = { time: e.time, level: e.level, high: e.high };
    const prev = out[out.length - 1];
    if (prev && prev.high === x.high) {
      if (x.high ? x.level > prev.level : x.level < prev.level) out[out.length - 1] = x;
    } else out.push(x);
  }
  return out;
}

/** Altura cada `minutes` minutos entre dos instantes (para el gráfico). */
export function tideCurve(s: TideStation, start: Date, end: Date, minutes = 20): { time: Date; level: number }[] {
  return predictor(s)
    .getTimelinePrediction({ start, end, timeFidelity: minutes * 60 })
    .map((p) => ({ time: p.time, level: p.level }));
}

/** La altura en un instante. */
export function tideLevelAt(s: TideStation, time: Date): number {
  return predictor(s).getWaterLevelAtTime({ time }).level;
}
