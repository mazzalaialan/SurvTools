import { useState } from 'react';
import { useZonePlace } from '@/modules/garden/status';
import { NEAR_ZONE_M, zoneNear, type FishData } from './fishing';

const KEY = 'vikarg.fishing.zone';
/** Valor del selector para ver todas las zonas juntas. */
export const ALL = 'all';
// La elección a mano dura mientras la app está abierta (sessionStorage): al volver a abrirla manda el lugar, no lo de la vez anterior
// (pedido del dueño, 2026-12-05). La que se guardaba antes en localStorage se borra.
try {
  localStorage.removeItem(KEY);
} catch {
  /* sin almacenamiento */
}
const read = () => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/**
 * Zona de pesca: la elegida a mano en esta sesión o, si no, la del lugar —el waypoint de «tu lugar» o la última ubicación, como la
 * Huerta y Meteorología— cuando hay un tramo a menos de NEAR_ZONE_M. Lejos de todo tramo, o sin lugar: todas las zonas.
 */
export function useFishZone(data: FishData): { zone: string | null; picked: string | null; auto: string | null; manual: boolean; setZone: (z: string | null) => void } {
  const place = useZonePlace(false);
  const [chosen, setChosen] = useState<string | null>(read);
  const zones = data.zones ?? [];
  const auto = place ? zoneNear(data, [place.lon, place.lat], NEAR_ZONE_M) : null;
  const valid = (z: string | null) => (z && (z === ALL || zones.some((x) => x.id === z)) ? z : null);
  const manual = !!valid(chosen);
  const picked = valid(chosen) ?? valid(auto) ?? (zones.length ? ALL : null);
  // «Todas»: sin filtro de zona (null para las búsquedas).
  const zone = picked === ALL ? null : picked;
  const setZone = (z: string | null) => {
    try {
      if (z) sessionStorage.setItem(KEY, z);
      else sessionStorage.removeItem(KEY);
    } catch {
      /* sin almacenamiento: vale para esta pantalla */
    }
    setChosen(z);
  };
  return { zone, picked, auto, manual, setZone };
}
