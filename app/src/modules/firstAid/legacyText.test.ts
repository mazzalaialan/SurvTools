import { describe, expect, it } from 'vitest';
import type { MedicalProfile } from '@/core/model/types';
import { emptyProfile, normalizeProfile } from './medicalStore';

describe('médico y contacto en texto de una ficha vieja', () => {
  it('cada renglón pasa como un médico o un contacto aparte (no quedan pegados en un campo de una línea)', () => {
    const old = { ...emptyProfile(), doctors: undefined, emergencyContacts: undefined, doctor: 'Dr. Gómez 11 5555-1234\n\nOSDE 0810-555-6733', emergencyContact: 'Juan (hermano)\nMaría 11 4444-1111' } as MedicalProfile;
    const n = normalizeProfile(old);
    expect(n.doctors).toEqual([
      { role: '', name: 'Dr. Gómez', phone: '11 5555-1234' },
      { role: '', name: 'OSDE', phone: '0810-555-6733' },
    ]);
    expect(n.emergencyContacts).toEqual([
      { profileId: null, text: 'Juan (hermano)' },
      { profileId: null, text: 'María 11 4444-1111' },
    ]);
  });

  it('si la ficha ya tiene las listas, el texto es solo respaldo y no se toca', () => {
    const p = { ...emptyProfile(), doctors: [], emergencyContacts: [], doctor: 'Dr. Gómez', emergencyContact: 'Juan' };
    const n = normalizeProfile(p);
    expect(n.doctors).toEqual([]);
    expect(n.emergencyContacts).toEqual([]);
  });
});
