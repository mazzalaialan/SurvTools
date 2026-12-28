import type { AlertIndexRow } from '@/core/db/db';
import type { TFunction } from 'i18next';
import { v7 as uuidv7 } from 'uuid';
import type { IsoDay, MedicalProfile, PetCareKind, PetCareRecord, PetHealth } from '@/core/model/types';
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

/** Tipo de registro del historial para cada cuidado de los avisos. */
export const careKind = (key: PetCareKey): PetCareKind => (key === 'rabies' || key === 'species' ? 'vaccine' : 'deworming');

/** Producto del cuidado (desparasitación y antipulgas), si hay. */
export const careProduct = (pet: PetHealth, key: PetCareKey): string => (key === 'deworming' ? (pet.dewormingProduct ?? '') : key === 'flea' ? (pet.fleaProduct ?? '') : '').trim();

/**
 * Al guardar: si se cargó una «última» más nueva, la anterior pasa al historial (con su producto); si cambió el peso otro día, el peso
 * anterior pasa a la lista de pesos. Nada se pierde y no se repite lo que ya está.
 */
export function keepPrevious(before: MedicalProfile, after: MedicalProfile, title: (item: PetCareItem) => string): MedicalProfile {
  if (!before.pet || !after.pet) return after;
  const history: PetCareRecord[] = [...(after.pet.history ?? [])];
  for (const item of PET_CARE) {
    const old = before.pet[item.last];
    const now = after.pet[item.last];
    if (!old || !now || now <= old || history.some((h) => h.care === item.key && h.date === old)) continue;
    history.push({ id: uuidv7(), kind: careKind(item.key), care: item.key, title: careProduct(before.pet, item.key) || title(item), date: old, note: '' });
  }
  const weights = [...(after.pet.weights ?? [])];
  const oldDate = before.pet.weightDate;
  if (before.weightKg && oldDate && after.pet.weightDate !== oldDate && !weights.some((w) => w.date === oldDate)) weights.push({ date: oldDate, kg: before.weightKg });
  return { ...after, pet: { ...after.pet, history: sortHistory(history), weights: weights.sort((a, b) => b.date.localeCompare(a.date)) } };
}

/**
 * ¿Es el registro de la «última» o la «próxima» de su cuidado? (Desde 0.195 quedan en el historial con su título, nota, lugar y hora;
 * en pantalla y en el PDF se muestran junto a su cuidado, no dos veces.)
 */
export function isCurrentRecord(pet: PetHealth, h: PetCareRecord): boolean {
  const item = h.care ? PET_CARE.find((i) => i.key === h.care) : undefined;
  if (!item) return false;
  return h.done === false ? pet[item.next] === h.date : pet[item.last] === h.date;
}

/** «Antirrábica», o el tipo si no tiene título. */
export const recordTitle = (h: PetCareRecord, t: TFunction) => h.title || t(h.care ? `medical.pet.care.${h.care}` : `medical.pet.history.kinds.${h.kind}`);

/** Lo que no dice la fila del cuidado: el título si no es el del cuidado ni el producto, la hora, el lugar y la nota. */
export function recordDetail(h: PetCareRecord, t: TFunction, product?: string): string {
  const same = (a: string, b?: string) => !!b && normTitle(a) === normTitle(b);
  const title = h.title && !same(h.title, h.care ? t(`medical.pet.care.${h.care}`) : '') && !same(h.title, product) ? h.title : '';
  return [title, h.time?.replace(/^0(?=\d:)/, ''), h.place, h.note].filter(Boolean).join(' · ');
}

/** Lo más nuevo primero. */
export const sortHistory = (h: PetCareRecord[]) => [...h].sort((a, b) => b.date.localeCompare(a.date));

const normTitle = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** ¿El mismo registro? Igual id; si no, misma fecha y mismo cuidado (o mismo tipo y título, si no hay cuidado). */
export function sameRecord(a: PetCareRecord, b: PetCareRecord): boolean {
  if (a.id === b.id) return true;
  if (a.date !== b.date) return false;
  if (a.care || b.care) return a.care === b.care;
  return a.kind === b.kind && normTitle(a.title) === normTitle(b.title);
}

/** Suma historiales y pesos de dos fichas de la misma mascota: queda lo de `base` y se agrega lo que falte de `other`. */
export function mergePetLists(base: PetHealth, other: PetHealth): Pick<PetHealth, 'history' | 'weights'> {
  const history = [...(base.history ?? [])];
  for (const r of other.history ?? []) if (!history.some((h) => sameRecord(h, r))) history.push(r);
  const weights = [...(base.weights ?? [])];
  for (const w of other.weights ?? []) if (!weights.some((x) => x.date === w.date)) weights.push(w);
  return { history: sortHistory(history), weights: weights.sort((a, b) => b.date.localeCompare(a.date)) };
}
