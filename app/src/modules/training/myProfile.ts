import { i18n } from '@/core/i18n/i18n';
import { newEntity } from '@/core/model/entity';
import type { MedicalProfile, WeightEntry } from '@/core/model/types';
import { useSettings } from '@/core/settings/settings';
import { emptyProfile, useMedical } from '@/modules/firstAid/medicalStore';
import { useTraining } from './store';
import { sortedWeights } from './weight';

/**
 * El peso y la altura que se cargan en Entrenamiento (a mano, con la balanza o al registrar una actividad) van a la ficha médica propia
 * («Yo»), que es de donde los toma toda la app (pedido del dueño, 2026-12-09). Si no hay ficha propia, se crea una genérica («Yo», sin
 * más datos) para completarla después. Todo lee los almacenes en el momento (getState) y espera a que la ficha esté cargada: al abrir la
 * app desde el aviso de la balanza la pesada se guardaba antes de que cargaran las fichas y la ficha médica quedaba con el peso viejo.
 */

async function loadedMedical() {
  const m = useMedical.getState();
  if (!m.loaded) await m.load();
  return useMedical.getState();
}

/** La ficha propia; si no hay, crea la genérica. */
export async function ensureMe(): Promise<MedicalProfile> {
  const m = await loadedMedical();
  const me = [...m.profiles.values()].find((p) => p.isMe);
  if (me) return me;
  const yo = i18n.t('medical.relationshipMe');
  const profile: MedicalProfile = { ...emptyProfile(), name: yo, relationship: yo, isMe: true, heightCm: useSettings.getState().settings.heightCm ?? null };
  await m.saveProfile(profile);
  return [...useMedical.getState().profiles.values()].find((p) => p.isMe) ?? profile;
}

/** Una pesada al historial; si es la más reciente, también a la ficha propia. */
export async function saveMyWeight(kg: number, day: string, impedance: number | null = null): Promise<void> {
  const tr = useTraining.getState();
  if (!tr.loaded) await tr.load();
  const before = sortedWeights(useTraining.getState().weights.values()).at(-1);
  await useTraining.getState().saveWeight(newEntity<WeightEntry>(impedance === null ? { day, kg } : { day, kg, impedance }));
  // La ficha médica toma el peso más reciente (no el de un registro viejo cargado después).
  if (before && day < before.day) return;
  const me = await ensureMe();
  if (me.weightKg !== kg) await useMedical.getState().saveProfile({ ...me, weightKg: kg });
}

/** El peso con el que se registró una actividad: si es distinto del de la ficha, la ficha se actualiza (y queda en el historial de hoy). */
export async function noteWorkoutWeight(kg: number | null, day: string): Promise<void> {
  if (!kg || kg < 20 || kg > 300) return;
  const me = await ensureMe();
  if (me.weightKg === kg) return;
  await saveMyWeight(kg, day);
}

export async function saveMyHeight(cm: number): Promise<void> {
  const me = await ensureMe();
  await useMedical.getState().saveProfile({ ...me, heightCm: cm });
}
