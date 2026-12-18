import { distanceMeters } from '@/core/geo/geo';
import type { Country, FirstAidEnv } from '@/core/settings/settings';
import { loadCountryData } from '@/modules/emergency/country';
import type { EmergencyData } from '@/modules/emergency/data';
import type { PlaceFinder } from '@/modules/emergency/places';

/**
 * ¿Ciudad o zona agreste? Se estima sin conexión con lo incluido en la app: el
 * hospital o guardia (todo el país), cuartel de bomberos (en muchos pueblos
 * tienen la ambulancia) o localidad urbana más cercanos. No cuentan los
 * caseríos ni las postas y centros de salud chicos: muchos no tienen médico
 * todos los días ni ambulancia. Si lo más cercano está a más de una hora en
 * auto, la ayuda tarda: zona agreste.
 */

/** Más de esto hasta la ayuda más cercana: zona agreste. */
export const WILD_MINUTES = 60;
/** Los caminos no van en línea recta: ~30 % más de recorrido. */
const ROAD_FACTOR = 1.3;
const AVERAGE_KMH = 60;
/** Parte de una ciudad (aglomerado) o con población conocida (tools/places-data). */
const URBAN_RANK = 3000;

/**
 * Establecimientos con guardia o internación, por tipo o nombre: los de Argentina (IGN y Provincia de Buenos Aires), Brasil (pronto-socorro,
 * UPA, unidade mista del CNES) y Perú (centro de salud con internación). La «policlínica» no cuenta (en Uruguay y Brasil es atención
 * primaria, sin guardia): por eso `\bclínica`.
 */
const EMERGENCY_CARE =
  /hospital|u\.?\s?p\.?\s?a\b|emerg[eê]ncia|urg[eê]ncia|sanat[oó]rio|\bcl[ií]nica|pronto.?socorro|pronto.?atendimento|unidade mista|internaci[oó]n\b/i;
/** Chile: SAPU (atención primaria de urgencia), SAR (de alta resolución) y SUR (rural), en mayúsculas para no confundir «Sur». */
const CL_URGENCY = /\b(SAPU|SAR|SUR)\b/;
export const isEmergencyCare = (p: { name: string; type?: string }) => EMERGENCY_CARE.test(`${p.type ?? ''} ${p.name}`) || CL_URGENCY.test(p.name);

export interface HelpEstimate {
  kind: 'health' | 'fire' | 'town';
  name: string;
  km: number;
  /** En auto, estimado. */
  minutes: number;
  env: FirstAidEnv;
}

export function minutesByCar(straightKm: number): number {
  return Math.round(((straightKm * ROAD_FACTOR) / AVERAGE_KMH) * 60);
}

export function nearestHelp(lat: number, lon: number, data: EmergencyData, places: PlaceFinder): HelpEstimate | null {
  const here = { lat, lon };
  const candidates: { kind: HelpEstimate['kind']; name: string; lat: number; lon: number }[] = [
    ...data.health.filter(isEmergencyCare).map((p) => ({ kind: 'health' as const, name: p.name, lat: p.lat, lon: p.lon })),
    ...data.fire.map((p) => ({ kind: 'fire' as const, name: p.name, lat: p.lat, lon: p.lon })),
  ];
  // Solo localidades urbanas: un caserío de pocas casas no tiene ambulancia ni hospital.
  const town = places.nearestTown(lat, lon, URBAN_RANK);
  if (town) candidates.push({ kind: 'town', name: town.label, lat: town.lat, lon: town.lon });
  let best: HelpEstimate | null = null;
  for (const c of candidates) {
    const km = distanceMeters(here, c) / 1000;
    if (!best || km < best.km) {
      const minutes = minutesByCar(km);
      best = { kind: c.kind, name: c.name, km, minutes, env: minutes > WILD_MINUTES ? 'wild' : 'city' };
    }
  }
  return best;
}

/** Con los datos del país (Argentina incluidos; Chile y Uruguay, su paquete). Lanza si no hay paquete ni conexión. */
export async function estimateHelp(lat: number, lon: number, country: Country): Promise<HelpEstimate | null> {
  const { emergency, places } = await loadCountryData(country);
  return nearestHelp(lat, lon, emergency, places);
}
