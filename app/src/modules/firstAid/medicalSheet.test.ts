import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import type { Doctor, MedicalProfile } from '@/core/model/types';
import { emptyPetHealth, emptyProfile } from './medicalStore';
import { medicalSheet } from './medicalSheet';

// Devuelve la clave (y el nombre, si hay): alcanza para ver qué sale y en qué orden.
const t = ((k: string, o?: { name?: string; count?: number }) => (o?.name ? `${k}:${o.name}` : o?.count !== undefined ? `${k}:${o.count}` : k)) as unknown as TFunction;
const ctx = { t, language: 'es', today: '2026-12-22', profiles: new Map(), liveDoctor: (d: Doctor) => d };

describe('medicalSheet', () => {
  it('mascota: alergias aparte, datos, cuidados con la próxima fecha y veterinario; sin secciones vacías', () => {
    const mora: MedicalProfile = {
      ...emptyProfile(),
      kind: 'pet',
      name: 'Mora',
      allergies: 'Penicilina',
      bloodType: 'DEA 1 positivo',
      weightKg: 18.4,
      sex: 'f',
      doctors: [{ contactId: null, role: 'Guardia', name: 'Dra. Ferreyra', phone: '11 5555-0000' }],
      pet: { ...emptyPetHealth(), breed: 'Mestiza', microchip: true, microchipNumber: '0320001', weightDate: '2026-12-20', lastDeworming: '2026-08-01', dewormingProduct: 'Comprimido' },
    };
    const s = medicalSheet(mora, ctx);
    expect(s.title).toBe('medical.pdf.titlePet:Mora');
    expect(s.alert).toBe('Penicilina');
    expect(s.sections.map((x) => x.title)).toEqual(['medical.pdf.data', 'medical.pet.healthTitle', 'medical.pet.doctors.title']);
    const data = Object.fromEntries(s.sections[0]!.rows.map((r) => [r.label, r.value]));
    expect(data).toMatchObject({ 'medical.pet.breed': 'Mestiza', 'medical.bloodType': 'DEA 1 positivo', 'medical.weightKg': '18,4 kg (20/12/2026)', 'medical.sex': 'medical.pet.female', 'medical.pet.microchip': 'medical.pet.yes · 0320001' });
    expect(s.sections[1]!.rows).toEqual([{ label: 'medical.pet.lastDeworming', value: '1/8/2026 · Comprimido · medical.pet.next: 1/11/2026' }]);
    expect(s.sections[2]!.rows[0]!.value).toBe('Guardia: Dra. Ferreyra · 11 5555-0000');
  });

  it('persona: obra social y medicación, sin datos de mascota', () => {
    const ana: MedicalProfile = {
      ...emptyProfile(),
      name: 'Ana',
      birthDate: '1990-05-20',
      medications: [{ name: 'Levotiroxina', dose: '50 mcg', schedule: '', everyHours: null, firstTime: null }],
      insurance: { name: 'OSDE', plan: '310', memberNumber: '', emergencyPhone: '', phones: [] },
    };
    const s = medicalSheet(ana, ctx);
    expect(s.alert).toBe('');
    expect(s.sections.map((x) => x.title)).toEqual(['medical.pdf.data', 'medical.medications', 'medical.insurance.title']);
    expect(s.sections[0]!.rows).toEqual([{ label: 'medical.birthDate', value: '20/5/1990 · medical.age:36' }]);
  });
});

describe('medicalSheet: datos del archivo de mascotas', () => {
  it('nacimiento aproximado, fallecida, historial, pesos y la medicación terminada aparte', () => {
    const mora: MedicalProfile = {
      ...emptyProfile(),
      kind: 'pet',
      name: 'Mora',
      birthDate: '2022-03',
      medications: [
        { name: 'Fenobarbital', dose: '', schedule: '', times: ['08:00', '14:00'], from: '2026-12-01' },
        { name: 'Antibiótico', dose: '', schedule: '', until: '2026-11-10' },
      ],
      pet: { ...emptyPetHealth(), deceased: { date: null }, history: [{ id: 'h', kind: 'visit', title: 'Control', date: '2026-05-02', note: 'bien' }], weights: [{ date: '2026-05-02', kg: 11.5 }] },
    };
    const s = medicalSheet(mora, ctx);
    const by = Object.fromEntries(s.sections.map((x) => [x.title, x.rows]));
    expect(by['medical.pdf.data']).toEqual(expect.arrayContaining([{ label: 'medical.birthDate', value: '3/2022 · medical.ageApprox:4' }, { label: 'medical.pet.deceased', value: 'medical.pet.yes' }]));
    expect(by['medical.medications']).toEqual([{ label: '', value: 'Fenobarbital · 08:00 · 14:00 · medical.medFrom 1/12/2026' }]);
    expect(by['medical.medFinished']).toEqual([{ label: '', value: 'Antibiótico · medical.medUntil 10/11/2026' }]);
    expect(by['medical.pet.history.title']).toEqual([{ label: '2/5/2026', value: 'Control · bien' }]);
    expect(by['medical.pet.weights.title']).toEqual([{ label: '2/5/2026', value: '11,5 kg' }]);
  });
});
