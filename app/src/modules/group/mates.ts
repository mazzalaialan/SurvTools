import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { FeatureCollection } from 'geojson';
import { TRACK_PALETTE } from '@/modules/maps/trackSelect';
import { groupDb, useGroupVersion } from './active';
import { memberLabels, type PositionRow } from './session';
import { TravelMode } from './wire';

/**
 * Compañeros en el mapa (celular a celular, etapa 3; diseño en docs/investigaciones/celular-a-celular.md §5): la última posición de
 * cada uno, con su color, sus iniciales, cuánto hace y el rastro corto. Todo sale de la base local: anda sin conexión.
 */
export interface Mate extends PositionRow {
  label: string;
  color: string;
}

/** Después de esto el punto queda gris: puede estar en otro lado. */
export const STALE_S = 30 * 60;
/** El tren o el subte vale si el último transit es de hace menos de esto (sale con cada posición: cada 30 s en un vehículo, cada 3 min si no). */
const RAIL_S = 7 * 60;
/** Radio de la Tierra × 2π / 512 px (teselas de 512): metros por píxel en el ecuador con zoom 0. */
const M_PER_PX_Z0 = 40_075_016.686 / 512;

/** El mismo color para cada teléfono, siempre (sale de su identificador). */
export function mateColor(origin: string): string {
  let h = 0;
  for (const ch of origin) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TRACK_PALETTE[h % TRACK_PALETTE.length]!;
}

export function initials(name: string): string {
  const words = name.replace(/\(.*\)/, '').trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2)).toUpperCase();
}

/** «ahora», «hace 4 min», «hace 2 h». */
export function ageText(t: TFunction, seconds: number): string {
  const min = Math.max(0, Math.floor(seconds / 60));
  return min < 1 ? t('group.mate.now') : min < 60 ? t('group.mate.minutes', { count: min }) : t('group.mate.hours', { count: Math.floor(min / 60) });
}

/** Desde esto se muestra «está aquí desde hace…»: antes es una parada cualquiera. */
export const HERE_MIN_S = 15 * 60;

/** «Alan está aquí desde hace 7 horas»; null si se está moviendo o lleva menos de 15 min en el lugar. */
export function hereText(t: TFunction, m: Pick<Mate, 'label' | 'since' | 'time'>, now: number, place?: string): string | null {
  const name = m.label;
  // Quieto no manda (solo una cada 20 min): mientras el punto no esté gris, sigue ahí hasta ahora.
  const s = m.since === undefined ? 0 : (now - m.time <= STALE_S ? now : m.time) - m.since;
  // En uno de mis waypoints: «Alan está en Casa», y desde cuándo si ya pasaron 15 min.
  const key = place ? 'group.mate.at' : 'group.mate.here';
  if (s < HERE_MIN_S) return place ? t('group.mate.atPlace', { name, place }) : null;
  return s < 3600 ? t(`${key}Minutes`, { name, place, count: Math.floor(s / 60) }) : s < 86_400 ? t(`${key}Hours`, { name, place, count: Math.floor(s / 3600) }) : t(`${key}Days`, { name, place, count: Math.floor(s / 86_400) });
}

/** El nombre del waypoint propio en el que está (el actual, si se renombró); undefined si no está en ninguno. */
export function placeName(m: Pick<Mate, 'placeId' | 'placeName'>, waypoints: Map<string, { name: string }>): string | undefined {
  return m.placeId ? (waypoints.get(m.placeId)?.name ?? m.placeName) : undefined;
}

/** Cómo se mueve: tren o subte si la posición dice «vehículo» y el transit sigue llegando; si no, lo de la posición (0: a pie o no se sabe). */
export function mateMode(m: Pick<Mate, 'mode' | 'rail' | 'railAt'>, now: number): TravelMode {
  return m.mode === TravelMode.vehicle && m.rail && now - (m.railAt ?? 0) < RAIL_S ? m.rail : (m.mode ?? TravelMode.onFoot);
}

/** Puntos (con el círculo de precisión) y rastros para la capa del mapa. */
export function matesGeo(mates: Mate[], now: number, t: TFunction, places: Map<string, { name: string }> = new Map()): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      ...mates
        .filter((m) => m.trail.length > 1)
        .map((m) => ({ type: 'Feature' as const, properties: { color: m.color }, geometry: { type: 'LineString' as const, coordinates: m.trail } })),
      ...mates.map((m) => ({
        type: 'Feature' as const,
        properties: {
          origin: m.origin,
          color: m.color,
          stale: now - m.time > STALE_S,
          initials: initials(m.label),
          // Auto, avión, barco, tren o subte (0: a pie o no se sabe): el mapa dibuja el ícono en vez de las iniciales.
          mode: mateMode(m, now),
          label: [m.label, placeName(m, places), ageText(t, now - m.time)].filter(Boolean).join(' · '),
          // Precisión en píxeles con zoom 0; el mapa la escala con el zoom.
          acc0: m.accuracy / (M_PER_PX_Z0 * Math.cos((m.lat * Math.PI) / 180)),
        },
        geometry: { type: 'Point' as const, coordinates: [m.lon, m.lat] },
      })),
    ],
  };
}

/** Los compañeros con posición; se vuelve a leer con cada mensaje y una vez por minuto (para el «hace N min»). */
export function useMates(): { mates: Mate[]; now: number } {
  const { t } = useTranslation();
  const version = useGroupVersion();
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [mates, setMates] = useState<Mate[]>([]);
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let live = true;
    void Promise.all([groupDb.positions.toArray(), groupDb.members.toArray()]).then(([positions, members]) => {
      const labels = memberLabels(members);
      if (live) setMates(positions.map((p) => ({ ...p, label: labels.get(p.origin) ?? t('group.someone'), color: mateColor(p.origin) })));
    });
    return () => {
      live = false;
    };
  }, [version, t]);
  return { mates, now };
}
