import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { combineProfiles } from '@/core/backup/mergeProfiles';
import { newEntity } from '@/core/model/entity';
import type { Medication, MedicalProfile } from '@/core/model/types';
import { emptyInsurance, normalizeProfile } from '@/modules/firstAid/medicalStore';
import { allergiesText, medLine } from '@/modules/firstAid/medText';
import { mergeShare, type LocalData, type MergeDecisions } from './merge';
import { decodeShare, encodeShare, ShareError, shareVersionFor, type SharePayload } from './package';

/**
 * Fichas de personas con Medicando (docs/ARQUITECTURA.md §8.3, versión 2 del .vikshare): horas exactas, días de la semana, «hasta»
 * y «no tiene alergias / enfermedades». Datos inventados.
 */
const t = ((k: string, o?: Record<string, unknown>) => (o?.date ? `${k} ${o.date}` : k)) as unknown as TFunction;
const profile = (fields: Partial<MedicalProfile>): MedicalProfile =>
  normalizeProfile({
    ...newEntity<MedicalProfile>({ kind: 'person', name: '', birthDate: null, bloodType: '', allergies: '', conditions: '', medications: [], emergencyContact: '', doctor: '', notes: '', pet: null, insurance: emptyInsurance() }),
    ...fields,
  });
const payload = (fields: Partial<SharePayload>): SharePayload => ({ createdAt: '2026-12-28T00:00:00Z', from: 'Ana', profiles: [], contacts: [], documents: [], attachments: [], blobs: {}, ...fields });
const empty: LocalData = {
  profiles: [],
  contacts: [],
  documents: [],
  attachments: [],
  inventory: { categories: [], locations: [], items: [], lots: [], stockMins: [] },
  waypoints: [],
  routes: [],
  tracks: [],
  garden: { beds: [], plantings: [] },
};
const none = (): MergeDecisions => ({ separate: new Set(), useTheirs: new Set(), onlyMine: new Set() });
const med = (fields: Partial<Medication>): Medication => ({ name: 'Enalapril', dose: '10 mg', schedule: '', everyHours: null, firstTime: null, ...fields });
const versionOf = (bytes: Uint8Array) => (JSON.parse(new TextDecoder().decode(bytes)) as { version: number }).version;

const enalapril = med({ times: ['08:00', '13:00', '21:00'], until: '2027-01-10' });
const vitD = med({ name: 'Vitamina D', dose: '1 gota', times: ['09:00'], days: [1, 4] });

describe('.vikshare versión 2: remedios con horas exactas, días y «hasta»', () => {
  it('ida y vuelta: los campos nuevos llegan enteros, y el archivo dice versión 2', async () => {
    const rosa = profile({ name: 'Rosa', noAllergies: true, noConditions: true, medications: [enalapril, vitD] });
    const bytes = await encodeShare(payload({ profiles: [rosa] }), 'clave-del-envio', 1000);
    expect(versionOf(bytes)).toBe(2);
    const back = (await decodeShare(bytes, 'clave-del-envio')).profiles[0]!;
    expect(back.medications).toEqual([enalapril, vitD]);
    expect(back).toMatchObject({ noAllergies: true, noConditions: true });
    const got = mergeShare(empty, payload({ profiles: [back] }), none()).writes.profiles[0]!;
    expect(got.medications).toEqual([enalapril, vitD]);
    expect(got).toMatchObject({ noAllergies: true, noConditions: true });
  });

  it('se escribe 1 si ningún remedio usa horas exactas, días ni «hasta» (aunque lleve «no tiene»); 2 si alguno, también de mascota', async () => {
    const old = profile({ name: 'Rosa', noAllergies: true, medications: [med({ everyHours: 8, firstTime: '08:00' })] });
    const v1 = await encodeShare(payload({ profiles: [old] }), 'clave-del-envio', 1000);
    expect(versionOf(v1)).toBe(1);
    // Un archivo versión 1 se sigue leyendo igual.
    expect((await decodeShare(v1, 'clave-del-envio')).profiles[0]!.medications).toEqual(old.medications);
    expect(shareVersionFor({ profiles: [profile({ medications: [med({ until: '2027-01-10', everyHours: 24 })] })] })).toBe(2);
    const pet = profile({ kind: 'pet', name: 'Mora', medications: [med({ name: 'Gotas', everyHours: 48, times: ['08:00', '20:00'] })] });
    expect(shareVersionFor({ profiles: [old, pet] })).toBe(2);
    expect(shareVersionFor({ profiles: [profile({ medications: [med({ times: [] })] })] })).toBe(1);
  });

  it('una versión más nueva que 2 no se abre: pide actualizar', async () => {
    const bytes = await encodeShare(payload({ profiles: [profile({ name: 'Rosa', medications: [vitD] })] }), 'clave-del-envio', 1000);
    const file = JSON.parse(new TextDecoder().decode(bytes));
    await expect(decodeShare(new TextEncoder().encode(JSON.stringify({ ...file, version: 3 })), 'clave-del-envio')).rejects.toEqual(new ShareError('newer-version'));
  });

  it('se muestra: horas, días de la semana y «hasta»; uno vencido es «terminado», no se borra', () => {
    expect(medLine(enalapril, t)).toMatch(/^Enalapril 10 mg · 8:00 · 13:00 · 21:00 · medical\.medUntilOn \S+$/);
    expect(medLine(vitD, t)).toMatch(/^Vitamina D 1 gota · \S+ \S+ \S+: 9:00$/);
    expect(medLine(med({ times: ['09:00'], days: [0, 1, 2, 3, 4, 5, 6] }), t)).toBe('Enalapril 10 mg · 9:00');
  });
});

describe('mezclar remedios: nunca se descarta uno distinto sin avisar', () => {
  it('igual: no se hace nada; con otra dosis u horario: se pregunta mostrando los dos, y por defecto queda el de acá', () => {
    const mine = profile({ name: 'Rosa', medications: [med({ everyHours: 24, firstTime: '08:00' })] });
    const same = { ...mine, medications: [med({ dose: '10 MG ', everyHours: 24, firstTime: '08:00' })] };
    const r1 = mergeShare({ ...empty, profiles: [mine] }, payload({ profiles: [same] }), none());
    expect(r1.matches[0]!.conflicts).toEqual([]);
    expect(r1.writes.profiles).toHaveLength(0);

    const other = { ...mine, medications: [enalapril] };
    const r2 = mergeShare({ ...empty, profiles: [mine] }, payload({ profiles: [other] }), none());
    const c = r2.matches[0]!.conflicts[0]!;
    expect(c).toMatchObject({ field: 'medication', meds: { mine: mine.medications[0], theirs: enalapril } });
    expect(r2.writes.profiles[0]?.medications ?? mine.medications).toEqual(mine.medications);
    const r3 = mergeShare({ ...empty, profiles: [mine] }, payload({ profiles: [other] }), { ...none(), useTheirs: new Set([c.key]) });
    expect(r3.writes.profiles[0]!.medications).toEqual([enalapril]);
  });

  it('dos con el mismo nombre en el archivo (mañana y noche, distinta dosis) no pierden ninguno', () => {
    const morning = med({ dose: '10 mg', times: ['08:00'] });
    const night = med({ dose: '5 mg', times: ['21:00'] });
    const incoming = profile({ name: 'Rosa', medications: [morning, night] });
    expect(mergeShare(empty, payload({ profiles: [incoming] }), none()).writes.profiles[0]!.medications).toEqual([morning, night]);
    // Acá ya está el de la mañana: el de la noche se suma, sin preguntar ni descartar.
    const mine = { ...incoming, medications: [morning] };
    const r = mergeShare({ ...empty, profiles: [mine] }, payload({ profiles: [incoming] }), none());
    expect(r.matches[0]!.conflicts).toEqual([]);
    expect(r.writes.profiles[0]!.medications).toEqual([morning, night]);
    // Recibirlo de nuevo no cambia nada.
    expect(mergeShare({ ...empty, profiles: [r.writes.profiles[0]!] }, payload({ profiles: [incoming] }), none()).writes.profiles).toHaveLength(0);
  });

  it('al sumar un backup (no hay preguntas): si difieren quedan los dos; los iguales, uno', () => {
    const a = profile({ name: 'Rosa', medications: [med({ everyHours: 24, firstTime: '08:00' }), vitD], updatedAt: '2026-12-01T00:00:00Z' });
    const b = { ...a, medications: [enalapril, { ...vitD }], updatedAt: '2026-12-02T00:00:00Z' };
    expect(combineProfiles(a, b, a.id, '2026-12-28T00:00:00Z').medications).toEqual([enalapril, vitD, a.medications[0]]);
  });
});

describe('«no tiene alergias / enfermedades»', () => {
  it('se completa solo si acá no hay texto ni marca', () => {
    const incoming = profile({ name: 'Rosa', noAllergies: true, noConditions: true });
    const blank = { ...incoming, noAllergies: undefined, noConditions: undefined };
    expect(mergeShare({ ...empty, profiles: [blank] }, payload({ profiles: [incoming] }), none()).writes.profiles[0]).toMatchObject({ noAllergies: true, noConditions: true });
    const withText = { ...blank, allergies: 'Penicilina' };
    const r = mergeShare({ ...empty, profiles: [withText] }, payload({ profiles: [incoming] }), none()).writes.profiles[0]!;
    expect(r.allergies).toBe('Penicilina');
    expect(r.noAllergies).toBeUndefined();
  });

  it('acá dice «no tiene» y llega una alergia: se pregunta; por defecto la alergia; nunca los dos juntos', () => {
    const mine = profile({ name: 'Rosa', noAllergies: true });
    const incoming = { ...mine, noAllergies: undefined, allergies: 'Penicilina' };
    const r = mergeShare({ ...empty, profiles: [mine] }, payload({ profiles: [incoming] }), none());
    const c = r.matches[0]!.conflicts[0]!;
    expect(c).toMatchObject({ field: 'allergies', none: true, theirs: 'Penicilina' });
    const saved = r.writes.profiles[0]!;
    expect([saved.allergies, saved.noAllergies]).toEqual(['Penicilina', undefined]);
    expect(allergiesText(saved, t)).toBe('Penicilina');
    const kept = mergeShare({ ...empty, profiles: [mine] }, payload({ profiles: [incoming] }), { ...none(), onlyMine: new Set([c.key]) }).writes.profiles[0] ?? mine;
    expect([kept.allergies, kept.noAllergies]).toEqual(['', true]);
  });

  it('al sumar un backup, «no tiene» y una alergia: queda la alergia', () => {
    const a = profile({ name: 'Rosa', noAllergies: true, updatedAt: '2026-12-02T00:00:00Z' });
    const b = { ...a, noAllergies: undefined, allergies: 'Penicilina', updatedAt: '2026-12-01T00:00:00Z' };
    const c = combineProfiles(a, b, a.id, '2026-12-28T00:00:00Z');
    expect([c.allergies, c.noAllergies]).toEqual(['Penicilina', undefined]);
  });
});

// El archivo como lo escribe Medicando: fichas con médicos y cobertura dentro (contactId en null), contactos de emergencia en texto
// (profileId en null) y sin contactos, documentos ni fotos. La e2e lo recibe (e2e/medicando-file.spec.ts).
const FIXTURE = new URL('../../../e2e/fixtures/medicando-ficha.vikshare', import.meta.url);
const FIXTURE_PASSWORD = 'clave-de-prueba';
function medicandoPayload(): SharePayload {
  const rosa = {
    id: '0194f0a2-7c1e-7000-8000-00000000a001',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    deletedAt: null,
    kind: 'person',
    name: 'Rosa Ejemplo',
    birthDate: '1950-05-10',
    bloodType: 'A+',
    allergies: '',
    noAllergies: true,
    conditions: 'Hipertensión',
    notes: '',
    phone: '11 5555-0300',
    medications: [enalapril, vitD, med({ name: 'Paracetamol', dose: '500 mg', everyHours: 0 })],
    doctors: [{ contactId: null, role: 'Cardióloga', name: 'Dra. Ejemplo', phone: '11 5555-0100' }],
    insurance: { contactId: null, name: 'Cobertura Inventada', plan: 'Plan 1', memberNumber: '12345', emergencyPhone: '0800 555 0000', phones: [{ label: 'Emergencias', number: '0800 555 0000' }] },
    emergencyContacts: [{ profileId: null, text: 'Juan (hijo) 11 5555-0200' }],
  } as unknown as MedicalProfile;
  return { createdAt: '2026-12-20T10:00:00.000Z', from: 'Medicando', profiles: [rosa], contacts: [], documents: [], attachments: [], blobs: {} };
}

describe('archivo escrito por Medicando', () => {
  it('se recibe entero: médicos y cobertura dentro de la ficha, contactos en texto, lo que falta con su valor por defecto', async () => {
    if (process.env.WRITE_FIXTURE || !existsSync(FIXTURE)) writeFileSync(FIXTURE, await encodeShare(medicandoPayload(), FIXTURE_PASSWORD, 1000));
    const bytes = new Uint8Array(readFileSync(FIXTURE));
    expect(versionOf(bytes)).toBe(2);
    const got = await decodeShare(bytes, FIXTURE_PASSWORD);
    const r = mergeShare(empty, got, none());
    const p = r.writes.profiles[0]!;
    expect(p).toMatchObject({ name: 'Rosa Ejemplo', kind: 'person', pet: null, relationship: '', noAllergies: true, conditions: 'Hipertensión', inContacts: true });
    expect(p.medications).toEqual(medicandoPayload().profiles[0]!.medications);
    expect(p.doctors).toEqual([{ contactId: null, role: 'Cardióloga', name: 'Dra. Ejemplo', phone: '11 5555-0100' }]);
    expect(p.insurance).toMatchObject({ contactId: null, name: 'Cobertura Inventada' });
    expect(p.emergencyContacts).toEqual([{ profileId: null, text: 'Juan (hijo) 11 5555-0200' }]);
    expect(r.writes.contacts).toEqual([]);
  });
});
