import { describe, expect, it } from 'vitest';
import type { MedicalProfile } from '@/core/model/types';
import { emptyPetHealth, emptyProfile } from './medicalStore';
import { capitalized, careDue, careStatus, PET_CARE, petCareAlertRows, petCareDue } from './petCare';

const [rabies, , deworming, flea] = PET_CARE;

describe('petCare', () => {
  it('sugiere la próxima fecha a partir de la última y respeta la cargada a mano', () => {
    const pet = { ...emptyPetHealth(), lastRabiesVaccine: '2025-12-30', lastDeworming: '2026-12-02', lastFleaTreatment: '2026-12-10' };
    expect(careDue(pet, rabies)).toBe('2026-12-30');
    expect(careDue(pet, deworming)).toBe('2027-03-02');
    expect(careDue(pet, flea)).toBe('2027-01-10');
    expect(careDue({ ...pet, nextDeworming: '2027-06-01' }, deworming)).toBe('2027-06-01');
    // La fecha a mano quedó vieja: se volvió a desparasitar después.
    expect(careDue({ ...pet, nextDeworming: '2026-11-01' }, deworming)).toBe('2027-03-02');
    expect(careDue(emptyPetHealth(), rabies)).toBeNull();
  });

  it('estado: vencida, por vencer (14 días) o al día', () => {
    expect(careStatus('2026-12-21', '2026-12-22')).toBe('overdue');
    expect(careStatus('2027-01-05', '2026-12-22')).toBe('soon');
    expect(careStatus('2027-01-06', '2026-12-22')).toBe('ok');
  });

  it('junta lo que vence de todas las mascotas, sin las personas', () => {
    const mora: MedicalProfile = { ...emptyProfile(), kind: 'pet', name: 'Mora', pet: { ...emptyPetHealth(), lastRabiesVaccine: '2025-12-30', lastDeworming: '2026-08-01' } };
    const persona: MedicalProfile = { ...emptyProfile(), name: 'Ana' };
    const due = petCareDue([mora, persona], '2026-12-22');
    expect(due.map((d) => [d.item.key, d.daysLeft])).toEqual([['deworming', -51], ['rabies', 8]]);
  });

  it('filas de notificación: cada fecha, con aviso 14 días antes', () => {
    const mora: MedicalProfile = { ...emptyProfile(), kind: 'pet', name: 'Mora', pet: { ...emptyPetHealth(), lastRabiesVaccine: '2025-12-30' } };
    const rows = petCareAlertRows([mora], (p, item) => capitalized(`${item.key} de ${p.name}`));
    expect(rows).toEqual([{ lotId: `pet:${mora.id}:rabies`, itemName: 'Rabies de Mora', kind: 'expiry', dueDate: '2026-12-30', notifyFrom: '2026-12-16' }]);
  });
});

describe('mascota fallecida', () => {
  it('no da avisos de cuidados', async () => {
    const { petCareDue, petCareAlertRows } = await import('./petCare');
    const p = {
      id: 'x', kind: 'pet', name: 'Mora', deletedAt: null,
      pet: { species: 'dog', speciesOther: '', lastRabiesVaccine: '2020-01-01', lastSpeciesVaccine: null, lastDeworming: null, neutered: null, lastFleaTreatment: null, deceased: { date: null } },
    } as unknown as import('@/core/model/types').MedicalProfile;
    expect(petCareDue([p], '2026-12-27')).toEqual([]);
    expect(petCareAlertRows([p], () => '')).toEqual([]);
    const alive = { ...p, pet: { ...p.pet!, deceased: null } };
    expect(petCareDue([alive], '2026-12-27')).toHaveLength(1);
  });
});

describe('historial al guardar', () => {
  it('la «última» anterior y el peso de otro día pasan al historial, sin repetir', async () => {
    const { keepPrevious } = await import('./petCare');
    const before = { ...emptyProfile(), kind: 'pet' as const, weightKg: 10, pet: { ...emptyPetHealth(), lastDeworming: '2026-06-01', dewormingProduct: 'Drontal', weightDate: '2026-06-01' } };
    const after = { ...before, weightKg: 12, pet: { ...before.pet, lastDeworming: '2026-09-01', dewormingProduct: 'Total Full', weightDate: '2026-09-01' } };
    const saved = keepPrevious(before, after, () => 'Desparasitación');
    expect(saved.pet!.history).toMatchObject([{ kind: 'deworming', care: 'deworming', title: 'Drontal', date: '2026-06-01' }]);
    expect(saved.pet!.weights).toEqual([{ date: '2026-06-01', kg: 10 }]);
    expect(keepPrevious(before, saved, () => '').pet!.history).toHaveLength(1);
    // Corregir el peso el mismo día no deja el valor equivocado en la lista.
    expect(keepPrevious(before, { ...before, weightKg: 11 }, () => '').pet!.weights).toEqual([]);
  });
});
