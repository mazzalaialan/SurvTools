import { describe, expect, it } from 'vitest';
import type { MedicalProfile } from '@/core/model/types';
import { emptyProfile } from '@/modules/firstAid/medicalStore';
import { combineProfiles, joinText, mergeProfiles, sameProfile } from './mergeProfiles';

const p = (over: Partial<MedicalProfile>): MedicalProfile => ({ ...emptyProfile(), ...over });
const NOW = '2026-12-09T20:00:00.000Z';

describe('fichas médicas al sumar un backup', () => {
  it('la misma persona: por id, por «Yo» o por tipo y nombre (sin tildes), salvo fechas de nacimiento distintas', () => {
    const a = p({ name: 'Ana María' });
    expect(sameProfile(a, { ...a })).toBe(true);
    expect(sameProfile(p({ name: 'Alan', isMe: true }), p({ name: 'Yo', isMe: true }))).toBe(true);
    expect(sameProfile(a, p({ name: 'ana maria' }))).toBe(true);
    expect(sameProfile(p({ name: 'Ana', birthDate: '1990-01-01' }), p({ name: 'Ana', birthDate: '2015-05-05' }))).toBe(false);
    expect(sameProfile(p({ name: 'Ana' }), p({ name: 'Ana', kind: 'pet' }))).toBe(false);
  });

  it('completa lo vacío con la otra, junta los textos médicos y suma las listas sin repetir', () => {
    const aca = p({
      name: 'Alan',
      isMe: true,
      bloodType: '0+',
      allergies: 'Penicilina',
      heightCm: 178,
      medications: [{ name: 'Losartán', dose: '50 mg', schedule: '' }],
      insurance: { name: 'OSDE', plan: '', memberNumber: '', emergencyPhone: '' },
      updatedAt: '2026-12-08T00:00:00.000Z',
    });
    const backup = p({
      name: 'Alan M.',
      isMe: true,
      birthDate: '1985-04-02',
      allergies: 'Abejas',
      weightKg: 80,
      medications: [{ name: 'losartan', dose: '25 mg', schedule: '' }, { name: 'Aspirina', dose: '100 mg', schedule: '' }],
      insurance: { name: 'OSDE', plan: '310', memberNumber: '123', emergencyPhone: '' },
      updatedAt: '2026-12-05T00:00:00.000Z',
    });
    const c = combineProfiles(aca, backup, aca.id, NOW);
    expect(c.id).toBe(aca.id);
    expect(c.name).toBe('Alan'); // el de la más nueva
    expect(c.bloodType).toBe('0+');
    expect(c.birthDate).toBe('1985-04-02');
    expect(c.heightCm).toBe(178);
    expect(c.weightKg).toBe(80);
    expect(c.allergies).toBe('Penicilina\nAbejas');
    // Mismo nombre y otra dosis: acá no se pregunta, así que quedan los dos (desde 0.195).
    expect(c.medications.map((m) => `${m.name} ${m.dose}`)).toEqual(['Losartán 50 mg', 'losartan 25 mg', 'Aspirina 100 mg']);
    expect(c.insurance).toMatchObject({ name: 'OSDE', plan: '310', memberNumber: '123' });
    expect(c.updatedAt).toBe(NOW);
    expect(c.isMe).toBe(true);
  });

  it('un texto que ya contiene al otro no se repite', () => {
    expect(joinText('Penicilina y abejas', 'abejas')).toBe('Penicilina y abejas');
    expect(joinText('', 'Asma')).toBe('Asma');
  });

  it('junta las que coinciden, agrega las nuevas y no reescribe si no cambia nada', () => {
    const toby = p({ kind: 'pet', name: 'Toby', updatedAt: '2026-12-01T00:00:00.000Z' });
    const yo = p({ name: 'Alan', isMe: true, bloodType: '0+', updatedAt: '2026-12-01T00:00:00.000Z' });
    const r = mergeProfiles(
      [toby, yo],
      [
        p({ kind: 'pet', name: 'TOBY', notes: 'Le teme a la pirotecnia' }),
        p({ name: 'Alan', isMe: true, updatedAt: '2026-11-01T00:00:00.000Z' }),
        p({ name: 'Lucía' }),
      ],
      NOW,
    );
    expect(r.added).toBe(1);
    expect(r.updated).toBe(1);
    expect(r.writes.find((w) => w.id === toby.id)?.notes).toBe('Le teme a la pirotecnia');
    expect(r.writes.some((w) => w.id === yo.id)).toBe(false); // el backup no traía nada nuevo de «Yo»
    expect(r.writes.find((w) => w.name === 'Lucía')).toBeDefined();
  });
});

describe('médicos y contactos en texto (fichas viejas)', () => {
  it('si un lado los tiene solo en texto, pasan a la lista sin perderse, un renglón por médico o contacto', () => {
    const aca = p({ name: 'Alan', isMe: true, doctors: [{ contactId: 'c1', role: 'Clínico', name: 'Dra. Paz', phone: '11 4444-5555' }], updatedAt: '2026-12-08T00:00:00.000Z' });
    const viejo = { ...p({ name: 'Alan', isMe: true, updatedAt: '2026-12-01T00:00:00.000Z' }), doctors: undefined, emergencyContacts: undefined, doctor: 'Dr. Gómez 11 5555-1234\nDra. Ruiz', emergencyContact: 'Karen (pareja) 11 6675-6524' };
    const out = combineProfiles(aca, viejo, aca.id, NOW);
    expect(out.doctors!.map((d) => d.name)).toEqual(['Dra. Paz', 'Dr. Gómez', 'Dra. Ruiz']);
    expect(out.doctors![1]!.phone).toBe('11 5555-1234');
    expect(out.emergencyContacts).toEqual([{ profileId: null, text: 'Karen (pareja) 11 6675-6524' }]);
  });
});

describe('mascotas al sumar un backup', () => {
  it('historiales y pesos se suman sin repetir; de dos «últimas» queda la más nueva y la otra va al historial; «2022» = «2022-03-14»', async () => {
    const { emptyPetHealth } = await import('@/modules/firstAid/medicalStore');
    const rec = (id: string, date: string) => ({ id, kind: 'visit' as const, title: 'Control', date, note: '' });
    const aca = p({ kind: 'pet', name: 'Mora', birthDate: '2022', updatedAt: '2026-12-08T00:00:00.000Z', pet: { ...emptyPetHealth(), lastRabiesVaccine: '2026-03-01', history: [rec('a', '2026-01-10')], weights: [{ date: '2026-01-10', kg: 11 }] } });
    const viejo = p({ kind: 'pet', name: 'Mora', birthDate: '2022-03-14', updatedAt: '2026-11-01T00:00:00.000Z', pet: { ...emptyPetHealth(), lastRabiesVaccine: '2025-03-01', history: [rec('a', '2026-01-10'), rec('b', '2025-08-01')], weights: [{ date: '2025-08-01', kg: 10 }] } });
    expect(sameProfile(aca, viejo)).toBe(true);
    const out = combineProfiles(aca, viejo, aca.id, NOW);
    expect(out.birthDate).toBe('2022-03-14');
    expect(out.pet!.lastRabiesVaccine).toBe('2026-03-01');
    expect(out.pet!.history!.map((h) => h.date)).toEqual(['2026-01-10', '2025-08-01', '2025-03-01']);
    expect(out.pet!.weights).toEqual([{ date: '2026-01-10', kg: 11 }, { date: '2025-08-01', kg: 10 }]);
  });
});
