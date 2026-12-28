import type { AlertIndexRow } from '@/core/db/db';
import type { IsoDay, MedicalProfile, PetHealth } from '@/core/model/types';
import { addDays, addMonths, daysBetween } from '@/modules/inventory/domain/dates';

/**
 * Vencimientos de los cuidados de una mascota: la próxima fecha es la que cargó la persona o, si no, la sugerida a partir de la última
 * (antirrábica y vacuna de la especie, una vez por año; desparasitación interna, cada 3 meses en un adulto; pipeta, una por mes). Lo
 * sugerido es orientativo: el veterinario puede indicar otra cosa y por eso la fecha se edita.
 */
export const PET_CARE = [
  { key: 'rabies', last: 'lastRabiesVaccine', next: 'nextRabiesVaccine', months: 12 },
  { key: 'species', last: 'lastSpeciesVaccine', next: 'nextSpeciesVaccine', months: 12 },
  { key: 'deworming', last: 'lastDeworming', next: 'nextDeworming', months: 3 },
  { key: 'flea', last: 'lastFleaTreatment', next: 'nextFleaTreatment', months: 1 },
] as const;
export type PetCareItem = (typeof PET_CARE)[number];
export type PetCareKey = PetCareItem['key'];

/** Con cuántos días de anticipación se avisa. */
export const PET_CARE_LEAD_DAYS = 14;

/** Fecha sugerida (la última más el intervalo), o `null` si no hay última. */
export function suggestedDue(pet: PetHealth, item: PetCareItem): IsoDay | null {
  const last = pet[item.last];
  return last ? addMonths(last, item.months) : null;
}

/** Próxima fecha: la cargada a mano, si es posterior a la última; si no, la sugerida. */
export function careDue(pet: PetHealth, item: PetCareItem): IsoDay | null {
  const next = pet[item.next];
  const last = pet[item.last];
  // Una fecha cargada a mano antes de la última aplicación quedó vieja (se aplicó de nuevo): vale la sugerida.
  if (next && (!last || next > last)) return next;
  return suggestedDue(pet, item);
}

export type CareStatus = 'overdue' | 'soon' | 'ok';
export function careStatus(due: IsoDay, today: IsoDay): CareStatus {
  const left = daysBetween(today, due);
  return left < 0 ? 'overdue' : left <= PET_CARE_LEAD_DAYS ? 'soon' : 'ok';
}

export interface PetCareDue {
  profile: MedicalProfile;
  item: PetCareItem;
  dueDate: IsoDay;
  /** Negativo si ya venció. */
  daysLeft: number;
}

/** Los cuidados de todas las mascotas que vencen en los próximos 14 días o ya vencieron, lo más urgente primero. */
export function petCareDue(profiles: Iterable<MedicalProfile>, today: IsoDay): PetCareDue[] {
  const rows: PetCareDue[] = [];
  for (const profile of profiles) {
    if (profile.kind !== 'pet' || !profile.pet || profile.deletedAt || profile.pet.deceased) continue;
    for (const item of PET_CARE) {
      const dueDate = careDue(profile.pet, item);
      if (!dueDate) continue;
      const daysLeft = daysBetween(today, dueDate);
      if (daysLeft <= PET_CARE_LEAD_DAYS) rows.push({ profile, item, dueDate, daysLeft });
    }
  }
  return rows.sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Filas del índice de notificaciones: cada próxima fecha cargada o sugerida, con aviso desde 14 días antes. */
export function petCareAlertRows(profiles: Iterable<MedicalProfile>, label: (profile: MedicalProfile, item: PetCareItem) => string): AlertIndexRow[] {
  const rows: AlertIndexRow[] = [];
  for (const profile of profiles) {
    if (profile.kind !== 'pet' || !profile.pet || profile.deletedAt || profile.pet.deceased) continue;
    for (const item of PET_CARE) {
      const dueDate = careDue(profile.pet, item);
      if (dueDate) rows.push({ lotId: `pet:${profile.id}:${item.key}`, itemName: label(profile, item).slice(0, 200), kind: 'expiry', dueDate, notifyFrom: addDays(dueDate, -PET_CARE_LEAD_DAYS) });
    }
  }
  return rows;
}

/** «Antirrábica de Mora»: el nombre del cuidado va en minúscula en el medio de una frase; al principio, con mayúscula. */
export const capitalized = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
