import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MedicalProfile, WeightEntry } from '@/core/model/types';

const profiles = new Map<string, MedicalProfile>();
const weights = new Map<string, WeightEntry>();
const medical = { loaded: false, profiles, load: vi.fn(async () => void (medical.loaded = true)), saveProfile: vi.fn(async (p: MedicalProfile) => void profiles.set(p.id, p)) };
const training = { loaded: true, weights, load: vi.fn(), saveWeight: vi.fn(async (w: WeightEntry) => (weights.set(w.id, w), w)) };
vi.mock('@/modules/firstAid/medicalStore', () => ({
  useMedical: { getState: () => medical },
  emptyProfile: () => ({ id: 'nuevo', kind: 'person', name: '', relationship: '', birthDate: null, isMe: false }),
}));
vi.mock('./store', () => ({ useTraining: { getState: () => training } }));
vi.mock('@/core/settings/settings', () => ({ useSettings: { getState: () => ({ settings: { heightCm: 176 } }) } }));
vi.mock('@/core/i18n/i18n', () => ({ i18n: { t: () => 'Yo' } }));
const { noteWorkoutWeight, saveMyHeight, saveMyWeight } = await import('./myProfile');

beforeEach(() => {
  profiles.clear();
  weights.clear();
  medical.loaded = false;
});

describe('peso y altura a la ficha propia', () => {
  it('sin ficha propia crea una genérica «Yo» (con la altura de los ajustes) y le pone el peso, esperando a que carguen las fichas', async () => {
    await saveMyWeight(91.5, '2026-12-09', 443);
    expect(medical.load).toHaveBeenCalled();
    const me = [...profiles.values()].find((p) => p.isMe)!;
    expect(me).toMatchObject({ name: 'Yo', relationship: 'Yo', weightKg: 91.5, heightCm: 176 });
    expect([...weights.values()][0]).toMatchObject({ day: '2026-12-09', kg: 91.5, impedance: 443 });
  });

  it('una pesada vieja va al historial pero no cambia la ficha', async () => {
    profiles.set('a', { id: 'a', isMe: true, weightKg: 90 } as MedicalProfile);
    weights.set('w', { id: 'w', day: '2026-12-08', kg: 90 } as WeightEntry);
    await saveMyWeight(95, '2026-12-01');
    expect(profiles.get('a')!.weightKg).toBe(90);
    expect(weights.size).toBe(2);
  });

  it('el peso de una actividad nueva actualiza la ficha solo si cambió; la altura va a la ficha', async () => {
    profiles.set('a', { id: 'a', isMe: true, weightKg: 90 } as MedicalProfile);
    await noteWorkoutWeight(90, '2026-12-09');
    expect(weights.size).toBe(0);
    await noteWorkoutWeight(88, '2026-12-09');
    expect(profiles.get('a')!.weightKg).toBe(88);
    await saveMyHeight(177);
    expect(profiles.get('a')!.heightCm).toBe(177);
  });
});
