import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { toB64 } from '@/core/backup/backup';
import { newEntity } from '@/core/model/entity';
import type { Attachment, EmergencyContact, MedicalProfile, PersonalDocument, PetCareKey } from '@/core/model/types';
import { emptyPetHealth, emptyProfile, normalizeProfile } from '@/modules/firstAid/medicalStore';
import { isCurrentRecord, petCareAlertRows, petCareDue } from '@/modules/firstAid/petCare';
import { mergeShare, type LocalData } from './merge';
import { exportMedication, fromPetsFile, isPetsFile, PETS_LIMITS, PetsFileError, toPetsFile, type FileRecord, type PetsFile } from './petsFile';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PDF = new TextEncoder().encode('%PDF-1.4 estudio');
const NOW = '2026-12-27T15:00:00.000Z';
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
const none = () => ({ separate: new Set<string>(), useTheirs: new Set<string>() });
const enc = (f: unknown) => new TextEncoder().encode(JSON.stringify(f));

/** Una mascota con todos los datos que viajan. */
function mora() {
  const vet: EmergencyContact = { ...newEntity<EmergencyContact>({ kind: 'vet', name: 'Dra. Ferreyra', phone: '11 5555-0000', phone2: '', address: '', lat: null, lon: null, notes: '', source: null }) };
  const p: MedicalProfile = normalizeProfile({
    ...emptyProfile(),
    kind: 'pet',
    name: 'Mora',
    birthDate: '2022-03',
    sex: 'f',
    bloodType: 'DEA 1 negative',
    allergies: 'Penicilina',
    conditions: 'Epilepsia',
    notes: 'Le teme a la tormenta',
    weightKg: 12.4,
    doctors: [{ contactId: vet.id, role: 'Cabecera', name: vet.name, phone: vet.phone }],
    medications: [
      { name: 'Fenobarbital', dose: '1/4 de pastilla', schedule: 'con comida', everyHours: 12, firstTime: '08:00', from: '2026-12-01', until: null },
      { name: 'Pipeta extra', dose: '', schedule: '', everyHours: 168, firstTime: null },
      { name: 'Calmante', dose: '', schedule: '', everyHours: 0, firstTime: null },
      { name: 'Antibiótico', dose: '', schedule: '', everyHours: 48, firstTime: '09:00', until: '2026-11-10', from: '2026-11-01' },
      { name: 'Gotas', dose: '', schedule: '', everyHours: null, firstTime: null, times: ['08:00', '14:00'] },
    ],
    pet: {
      ...emptyPetHealth(),
      breed: 'Mestiza',
      neutered: true,
      microchip: true,
      microchipNumber: '981000000000001',
      weightDate: '2026-12-01',
      weights: [{ date: '2026-06-01', kg: 11.8 }],
      lastRabiesVaccine: '2026-03-10',
      nextRabiesVaccine: '2027-03-01',
      lastDeworming: '2026-10-01',
      dewormingProduct: 'Drontal',
      lastFleaTreatment: '2026-12-01',
      fleaProduct: 'Bravecto',
      history: [
        { id: 'h1', kind: 'vaccine', care: 'rabies', title: 'Antirrábica', date: '2025-03-12', note: '' },
        { id: 'h2', kind: 'visit', title: 'Control anual', date: '2026-05-02', note: 'todo bien', place: 'Veterinaria Sur', time: '10:30' },
      ],
    },
  });
  const doc: PersonalDocument = { ...newEntity<PersonalDocument>({ title: 'Análisis de sangre', notes: '', tags: [], expiryDate: null, category: 'medical', profileId: p.id, studyDate: '2026-11-02' }) };
  const xray: PersonalDocument = { ...newEntity<PersonalDocument>({ title: 'Placas', notes: '', tags: [], expiryDate: null, category: 'medical', profileId: p.id, studyDate: '2026-10-01' }) };
  const att = (ownerType: Attachment['ownerType'], ownerId: string, mime: string, order = 0) => newEntity<Attachment>({ ownerType, ownerId, mime, width: 1, height: 1, order, sizeBytes: 8 });
  const attachments = [att('medicalProfile', p.id, 'image/jpeg'), att('document', doc.id, 'application/pdf'), att('document', xray.id, 'image/jpeg', 0), att('document', xray.id, 'image/jpeg', 1)];
  const blobs = new Map(attachments.map((a) => [a.id, a.mime === 'application/pdf' ? PDF : JPEG]));
  return { p, vet, docs: [doc, xray], attachments, blobs };
}

async function exportOf(m: ReturnType<typeof mora>, includeStudies = true): Promise<PetsFile> {
  return toPetsFile({
    pets: [m.p],
    contacts: new Map([[m.vet.id, m.vet]]),
    documents: m.docs,
    attachments: m.attachments,
    blob: async (id) => m.blobs.get(id),
    includeStudies,
    today: '2026-12-27',
    careTitle: (k) => ({ rabies: 'Antirrábica', species: 'Séxtuple', deworming: 'Desparasitación', flea: 'Antipulgas' })[k],
    freqText: (h) => `Cada ${h} h`,
    now: new Date(NOW),
  });
}

describe('archivo de mascotas: exportar', () => {
  it('sale con el formato acordado: especie, sangre en español, records sin repetir, medicación en times/everyDays y estudios', async () => {
    const f = await exportOf(mora());
    expect(f).toMatchObject({ format: 'mascotas', version: 1, app: 'vikarg', exportedAt: NOW });
    const pet = f.pets[0]!;
    expect(pet).toMatchObject({ name: 'Mora', species: 'dog', breed: 'Mestiza', sex: 'female', birth: '2022-03', neutered: true, chip: { has: true, number: '981000000000001' }, blood: 'DEA 1 negativo' });
    expect(pet.vets).toEqual([{ role: 'Cabecera', name: 'Dra. Ferreyra', phone: '11 5555-0000' }]);
    expect(pet.weights).toEqual([{ date: '2026-12-01', kg: 12.4 }, { date: '2026-06-01', kg: 11.8 }]);
    const rec = (date: string) => pet.records!.find((r) => r.date === date);
    expect(rec('2026-03-10')).toMatchObject({ kind: 'vaccine', care: 'rabies', done: true });
    expect(rec('2027-03-01')).toMatchObject({ care: 'rabies', done: false });
    expect(rec('2027-03-01')!.suggested).toBeUndefined();
    expect(rec('2026-10-01')).toMatchObject({ kind: 'deworming', care: 'deworming', title: 'Drontal', done: true });
    // Próxima desparasitación: la calculó la app (3 meses), nadie la cargó.
    expect(rec('2027-01-01')).toMatchObject({ care: 'deworming', done: false, suggested: true });
    expect(rec('2026-05-02')).toMatchObject({ id: 'h2', kind: 'visit', title: 'Control anual', place: 'Veterinaria Sur', time: '10:30', note: 'todo bien' });
    expect(pet.records!.filter((r) => r.date === '2026-03-10')).toHaveLength(1);
    const med = (n: string) => pet.medications!.find((m) => m.name === n)!;
    expect(med('Fenobarbital')).toMatchObject({ times: ['08:00', '20:00'], everyDays: 1, from: '2026-12-01', note: 'con comida' });
    expect(med('Pipeta extra')).toMatchObject({ times: [], everyDays: 7 });
    expect(med('Calmante')).toMatchObject({ asNeeded: true });
    expect(med('Antibiótico')).toMatchObject({ times: ['09:00'], everyDays: 2, until: '2026-11-10' });
    expect(med('Gotas')).toMatchObject({ times: ['08:00', '14:00'], everyDays: 1 });
    expect(pet.photo).toEqual({ mime: 'image/jpeg', data: toB64(JPEG) });
    expect(pet.studies!.map((s) => [s.name, s.date, s.mime])).toEqual([
      ['Análisis de sangre', '2026-11-02', 'application/pdf'],
      ['Placas (1 de 2)', '2026-10-01', 'image/jpeg'],
      ['Placas (2 de 2)', '2026-10-01', 'image/jpeg'],
    ]);
    expect((await exportOf(mora(), false)).pets[0]!.studies).toBeUndefined();
  });

  it('una frecuencia que el formato no tiene queda escrita en la nota', () => {
    expect(exportMedication({ name: 'X', dose: '', schedule: '', everyHours: 8, firstTime: null }, (h) => `Cada ${h} h`)).toMatchObject({ times: [], everyDays: 1, note: 'Cada 8 h' });
    expect(exportMedication({ name: 'X', dose: '', schedule: 'en ayunas', everyHours: 36, firstTime: '08:00' }, (h) => `Cada ${h} h`).note).toBe('en ayunas · Cada 36 h');
  });
});

describe('archivo de mascotas: importar', () => {
  it('ida y vuelta: exportar e importar en una bóveda vacía da la misma ficha', async () => {
    const m = mora();
    const bytes = enc(await exportOf(m));
    expect(isPetsFile(bytes)).toBe(true);
    const { payload, notes } = fromPetsFile(bytes, NOW);
    expect(notes).toEqual([]);
    const r = mergeShare(empty, payload, none());
    expect(r.newProfiles).toHaveLength(1);
    const got = r.writes.profiles[0]!;
    const want = m.p;
    expect(got).toMatchObject({ name: want.name, birthDate: want.birthDate, sex: want.sex, bloodType: 'DEA 1 negativo', allergies: want.allergies, conditions: want.conditions, notes: want.notes, weightKg: 12.4 });
    const { history, weights, ...rest } = want.pet!;
    expect(got.pet).toMatchObject({ ...rest, exchangeId: want.id });
    expect(got.pet!.weights).toEqual(weights);
    // La «última» y la «próxima» quedan también en el historial (con su detalle); sin ellas, el historial es el mismo.
    expect(got.pet!.history!.filter((h) => !isCurrentRecord(got.pet!, h)).map((h) => [h.date, h.kind, h.care ?? null, h.title])).toEqual(history!.map((h) => [h.date, h.kind, h.care ?? null, h.title]).sort((a, b) => String(b[0]).localeCompare(String(a[0]))));
    expect(got.medications.map((x) => [x.name, x.everyHours, x.firstTime ?? null, x.times ?? null, x.from ?? null, x.until ?? null])).toEqual(
      want.medications.map((x) => [x.name, x.everyHours, x.firstTime ?? null, x.times ?? null, x.from ?? null, x.until ?? null]),
    );
    expect(got.doctors!.map((d) => [d.role, d.name, d.phone])).toEqual([['Cabecera', 'Dra. Ferreyra', '11 5555-0000']]);
    expect(r.writes.contacts.map((c) => c.kind)).toEqual(['vet']);
    // Los estudios: el de varias fotos vuelve a ser un documento.
    expect(r.writes.documents.map((d) => [d.title, d.studyDate, d.category, d.profileId === got.id])).toEqual([
      ['Análisis de sangre', '2026-11-02', 'medical', true],
      ['Placas', '2026-10-01', 'medical', true],
    ]);
    expect(r.writes.attachments.map((a) => a.attachment.mime).sort()).toEqual(['application/pdf', 'image/jpeg', 'image/jpeg', 'image/jpeg']);
  });

  it('importar dos veces no duplica nada; la mascota de acá se reconoce por exchangeId aunque cambie el nombre', async () => {
    const bytes = enc(await exportOf(mora()));
    const first = mergeShare(empty, fromPetsFile(bytes, NOW).payload, none());
    const local: LocalData = { ...empty, profiles: first.writes.profiles, contacts: first.writes.contacts, documents: first.writes.documents, attachments: first.writes.attachments.map((a) => a.attachment) };
    const again = mergeShare(local, fromPetsFile(bytes, NOW).payload, none());
    expect(again.newProfiles).toHaveLength(0);
    expect(again.writes.profiles).toHaveLength(0);
    expect(again.writes.documents).toHaveLength(0);
    expect(again.writes.contacts).toHaveLength(0);
    // Lo importado, exportado de nuevo e importado otra vez: tampoco duplica (los estudios de varias fotos, tampoco).
    const m2 = { ...mora(), p: local.profiles[0]!, docs: local.documents, attachments: local.attachments };
    const reexport = await toPetsFile({ pets: [m2.p], contacts: new Map(local.contacts.map((c) => [c.id, c])), documents: m2.docs, attachments: m2.attachments, blob: async () => JPEG, includeStudies: true, today: '2026-12-27', careTitle: () => 'X', freqText: () => '' });
    expect(mergeShare(local, fromPetsFile(enc(reexport), NOW).payload, none()).writes.documents).toHaveLength(0);
    const renamed = { ...local, profiles: [{ ...local.profiles[0]!, name: 'Morita' }] };
    expect(mergeShare(renamed, fromPetsFile(bytes, NOW).payload, none()).matches[0]!.sameRecord).toBe(true);
  });

  it('la misma mascota cargada a mano: se junta, guarda el exchangeId y no se pierde ninguna alergia', () => {
    const mine = normalizeProfile({ ...emptyProfile(), kind: 'pet', name: 'Mora', birthDate: '2022-03-14', allergies: 'Pollo', pet: { ...emptyPetHealth() } });
    const file = { format: 'mascotas', version: 1, app: 'mascoteando', exportedAt: NOW, pets: [{ id: 'masc-1', name: 'mora', species: 'dog', birth: '2022', allergies: 'Penicilina' }] };
    const r = mergeShare({ ...empty, profiles: [mine] }, fromPetsFile(enc(file), NOW).payload, none());
    expect(r.newProfiles).toHaveLength(0);
    const got = r.writes.profiles[0]!;
    expect(got.id).toBe(mine.id);
    expect(got.pet!.exchangeId).toBe('masc-1');
    expect(got.birthDate).toBe('2022-03-14');
    expect(got.allergies).toBe('Pollo\nPenicilina');
    expect(r.matches[0]!.conflicts.map((c) => c.field)).toEqual(['allergies']);
    // Si se elige solo la propia, queda la propia.
    expect(mergeShare({ ...empty, profiles: [mine] }, fromPetsFile(enc(file), NOW).payload, { ...none(), onlyMine: new Set(['masc-1:allergies']) }).writes.profiles[0]!.allergies).toBe('Pollo');
  });

  it('fallecida sin avisos; especies de la otra app; sangre desconocida a las notas; «care» ausente queda en el historial', () => {
    const file = {
      format: 'mascotas',
      version: 1,
      app: 'mascoteando',
      exportedAt: NOW,
      futuro: 'se ignora',
      pets: [
        {
          id: 'a',
          name: 'Tambor',
          species: 'rabbit',
          blood: 'raro',
          deceased: { date: null },
          records: [
            { kind: 'vaccine', care: 'rabies', title: 'Antirrábica', date: '2020-01-01', done: true },
            { kind: 'vaccine', title: 'Mixomatosis', date: '2026-02-01', done: true },
            { kind: 'deworming', care: 'flea', title: 'Pipeta', date: '2027-01-15', done: false, suggested: true },
          ],
        },
      ],
    };
    const { payload } = fromPetsFile(enc(file), NOW);
    const p = payload.profiles[0]!;
    expect(p.pet).toMatchObject({ species: 'other', speciesOther: 'Conejo', deceased: { date: null }, lastRabiesVaccine: '2020-01-01' });
    expect(p.bloodType).toBe('');
    expect(p.notes).toBe('Grupo sanguíneo: raro');
    expect(p.pet!.history!.filter((h) => !isCurrentRecord(p.pet!, h)).map((h) => h.title)).toEqual(['Mixomatosis']);
    expect(p.pet!.fleaProduct).toBeFalsy();
    expect(petCareDue([p], '2026-12-27')).toEqual([]);
    expect(petCareAlertRows([p], () => '')).toEqual([]);
  });

  it('una fallecida sale sin próximas; un peso sin fecha sale con el día de la ficha; un remedio sin nombre se avisa bien', async () => {
    const m = mora();
    m.p.pet = { ...m.p.pet!, deceased: { date: '2026-12-20' }, weightDate: null, weights: [] };
    m.p.updatedAt = '2026-08-03T10:00:00.000Z';
    m.p.medications = [];
    const pet = (await exportOf(m, false)).pets[0]!;
    expect(pet.records!.filter((r) => !r.done).map((r) => r.title)).toEqual([]);
    expect(pet.weights).toEqual([{ date: '2026-08-03', kg: 12.4 }]);
    const { notes } = fromPetsFile(enc({ format: 'mascotas', version: 1, app: 'x', exportedAt: NOW, pets: [{ id: 'x', name: 'Mora', species: 'dog', medications: [{ name: '', times: [] }] }] }), NOW);
    expect(notes).toEqual([{ kind: 'skipped', pet: 'Mora', what: 'medications', reason: 'no-name' }]);
  });

  it('medicación: cada 48 h, semanal, si hace falta, horarios desparejos, parejos y una frecuencia que no existe', () => {
    const meds = [
      { name: 'A', times: ['09:00'], everyDays: 2 },
      { name: 'B', times: [], everyDays: 7 },
      { name: 'C', times: ['08:00'], asNeeded: true },
      { name: 'D', times: ['14:00', '08:00'], everyDays: 1 },
      { name: 'E', times: ['20:00', '08:00'], everyDays: 1 },
      { name: 'F', times: ['08:00'], everyDays: 3, note: 'con comida' },
      { name: 'G', times: [], everyDays: 1, note: 'Cada 8 h' },
    ];
    const { payload, notes } = fromPetsFile(enc({ format: 'mascotas', version: 1, app: 'mascoteando', exportedAt: NOW, pets: [{ id: 'x', name: 'Mora', species: 'dog', medications: meds }] }), NOW);
    const by = Object.fromEntries(payload.profiles[0]!.medications.map((m) => [m.name, m]));
    expect(by.A).toMatchObject({ everyHours: 48, firstTime: '09:00' });
    expect(by.B).toMatchObject({ everyHours: 168, firstTime: null });
    expect(by.C).toMatchObject({ everyHours: 0 });
    expect(by.D).toMatchObject({ everyHours: null, times: ['08:00', '14:00'] });
    expect(by.E).toMatchObject({ everyHours: 12, firstTime: '20:00' });
    expect(by.F).toMatchObject({ everyHours: null, times: ['08:00'], schedule: 'con comida · Cada 3 días' });
    expect(by.G).toMatchObject({ everyHours: 8 });
    expect(notes).toEqual([{ kind: 'frequency', pet: 'Mora', medication: 'F' }]);
  });

  it('estudio en PDF reconocido por el contenido, no por «mime»; lo que no es foto ni PDF queda afuera y se avisa', () => {
    const studies = [
      { name: 'Ecografía', date: '2026-11-02', mime: 'image/jpeg', data: toB64(PDF) },
      { name: 'Virus', mime: 'application/pdf', data: toB64(new TextEncoder().encode('MZ ejecutable')) },
    ];
    const { payload, notes } = fromPetsFile(enc({ format: 'mascotas', version: 1, app: 'x', exportedAt: NOW, pets: [{ id: 'x', name: 'Mora', species: 'dog', studies, photo: { mime: 'image/png', data: toB64(PDF) } }] }), NOW);
    expect(payload.documents.map((d) => d.title)).toEqual(['Ecografía']);
    expect(payload.attachments.map((a) => a.mime)).toEqual(['application/pdf']);
    expect(notes).toEqual([
      { kind: 'skipped', pet: 'Mora', what: 'photo', reason: 'not-an-image' },
      { kind: 'skipped', pet: 'Mora', what: 'study:Virus', reason: 'not-an-image-or-pdf' },
    ]);
  });

  it('archivo roto, de otra cosa, de versión mayor o demasiado grande: no se importa', () => {
    const code = (b: Uint8Array) => {
      try {
        fromPetsFile(b, NOW);
        return 'ok';
      } catch (e) {
        return e instanceof PetsFileError ? e.code : 'other';
      }
    };
    expect(code(new TextEncoder().encode('{"format":"mascotas", roto'))).toBe('invalid-file');
    expect(code(enc({ format: 'otra-cosa', version: 1, pets: [] }))).toBe('invalid-file');
    expect(code(enc({ format: 'mascotas', version: 2, pets: [] }))).toBe('newer-version');
    expect(code(new Uint8Array(PETS_LIMITS.fileBytes + 1))).toBe('too-big');
    expect(isPetsFile(new TextEncoder().encode('{"format":"vikshare"}'))).toBe(false);
    // "format" después de las fotos (otro orden de claves): igual se reconoce; un texto que lo nombra, no.
    expect(isPetsFile(enc({ pets: [{ id: 'x', name: 'Mora', species: 'dog', notes: 'x'.repeat(10_000) }], version: 1, format: 'mascotas' }))).toBe(true);
    expect(isPetsFile(enc({ format: 'vikshare', data: '{"format":"mascotas"}' }))).toBe(false);
  });

  it('datos inválidos o demasiado largos: quedan afuera y se dice, sin recortar ni dejar la mascota a medias', () => {
    const pets = [
      { id: 'x', name: 'Mora', species: 'dog', allergies: 'a'.repeat(PETS_LIMITS.text + 1), birth: '2022-13', weights: [{ date: '2026-02-30', kg: 3 }, { date: '2026-01-01', kg: -1 }] },
      { name: '', species: 'dog' },
      'no es una mascota',
    ];
    const { payload, notes } = fromPetsFile(enc({ format: 'mascotas', version: 1, app: 'x', exportedAt: NOW, pets }), NOW);
    expect(payload.profiles.map((p) => [p.name, p.allergies, p.birthDate, p.weightKg ?? null])).toEqual([['Mora', '', null, null]]);
    expect(notes).toEqual([
      { kind: 'skipped', pet: 'Mora', what: 'birth', reason: 'invalid-date' },
      { kind: 'skipped', pet: 'Mora', what: 'allergies', reason: `longer-than:${PETS_LIMITS.text}` },
      { kind: 'skipped', pet: 'Mora', what: 'weight', reason: 'invalid' },
      { kind: 'skipped', pet: 'Mora', what: 'weight', reason: 'invalid' },
      { kind: 'skipped-pet', index: 1, reason: 'no-name' },
      { kind: 'skipped-pet', index: 2, reason: 'not-an-object' },
    ]);
  });

  it('una ficha de mascota de antes (sin los datos nuevos) sigue andando: avisos, exportar y mezclar', async () => {
    const old = { ...emptyProfile(), kind: 'pet', name: 'Firulais', pet: { species: 'dog', speciesOther: '', lastRabiesVaccine: '2025-01-01', lastSpeciesVaccine: null, lastDeworming: null, neutered: null, lastFleaTreatment: null } } as MedicalProfile;
    expect(petCareDue([normalizeProfile(old)], '2026-12-27')).toHaveLength(1);
    const f = await toPetsFile({ pets: [old], contacts: new Map(), documents: [], attachments: [], blob: async () => undefined, includeStudies: true, today: '2026-12-27', careTitle: () => 'Antirrábica', freqText: () => '' });
    expect(f.pets[0]).toMatchObject({ id: old.id, name: 'Firulais', species: 'dog' });
    const r = mergeShare({ ...empty, profiles: [old] }, fromPetsFile(enc(f), NOW).payload, none());
    expect(r.newProfiles).toHaveLength(0);
  });
});

describe('archivo de ejemplo (docs/ejemplos/mascotas-ejemplo.json, lo usa también Mascoteando en sus pruebas)', () => {
  it('se importa entero, sin nada afuera', async () => {
    const { readFileSync } = await import('node:fs');
    const bytes = new Uint8Array(readFileSync(new URL('../../../../docs/ejemplos/mascotas-ejemplo.json', import.meta.url)));
    const { payload, notes } = fromPetsFile(bytes, NOW);
    expect(notes).toEqual([]);
    expect(payload.from).toBe('VikArg');
    const [mora, tambor, pirata] = payload.profiles;
    expect(mora!.pet).toMatchObject({ lastRabiesVaccine: '2026-03-10', lastDeworming: '2026-10-01', dewormingProduct: 'Drontal', nextDeworming: '2027-01-10', fleaProduct: 'Bravecto' });
    expect(mora!.medications.map((m) => [m.name, m.everyHours, m.firstTime ?? null, m.times ?? null])).toEqual([
      ['Fenobarbital', 12, '08:00', null],
      ['Gotas para los ojos', null, null, ['08:00', '14:00']],
      ['Antibiótico', 48, '09:00', null],
      ['Pipeta de refuerzo', 168, null, null],
      ['Calmante', 0, null, null],
    ]);
    expect(payload.documents.map((d) => d.title)).toEqual(['Análisis de sangre', 'Placas']);
    expect(tambor!.pet).toMatchObject({ species: 'other', speciesOther: 'Conejo', deceased: { date: '2026-08-15' } });
    expect(pirata!.pet).toMatchObject({ speciesOther: 'Hurón', deceased: { date: null } });
    expect(pirata!.notes).toBe('Grupo sanguíneo: no se sabe');
  });
});

describe('ida y vuelta archivo → VikArg → archivo: ningún cuidado pierde título, nota, lugar, hora ni id', () => {
  const careTitle = (k: string) => ({ rabies: 'Antirrábica', species: 'Vacuna de la especie', deworming: 'Desparasitación', flea: 'Antipulgas' })[k]!;
  // Las próximas que la otra app calculó y nadie confirmó (`suggested`) no se guardan: acá la app calcula la suya.
  const keep = (r: FileRecord) => !(r.done === false && r.suggested);
  const fields = (r: FileRecord) => ({ id: r.id, kind: r.kind, care: r.care, title: r.title, date: r.date, done: r.done, note: r.note, place: r.place, time: r.time });
  const examples: [string, URL | string][] = [
    ['el de VikArg', new URL('../../../../docs/ejemplos/mascotas-ejemplo.json', import.meta.url)],
    ['el de Mascoteando (~/Mascoteando/docs, solo lectura)', `${process.env.HOME}/Mascoteando/docs/ejemplo-mascotas.json`],
  ];
  for (const [label, path] of examples) {
    it.skipIf(!existsSync(path))(label, async () => {
      const bytes = new Uint8Array(readFileSync(path));
      const input = JSON.parse(new TextDecoder().decode(bytes)) as PetsFile;
      const r = mergeShare(empty, fromPetsFile(bytes, NOW).payload, none());
      const back = await toPetsFile({
        pets: r.writes.profiles,
        contacts: new Map(r.writes.contacts.map((c) => [c.id, c])),
        documents: [],
        attachments: [],
        blob: async () => undefined,
        includeStudies: false,
        today: '2026-12-27',
        careTitle: careTitle as (k: PetCareKey) => string,
        freqText: (h) => `Cada ${h} h`,
      });
      for (const pet of input.pets) {
        const out = back.pets.find((p) => p.id === pet.id)!;
        const want = (pet.records ?? []).filter(keep).map((x) => fields(x));
        const got = (out.records ?? []).map((x) => fields(x));
        for (const w of want) {
          const match = got.find((g) => g.date === w.date && (g.care ?? null) === (w.care ?? null) && g.done === (w.done !== false) && (w.care || g.title === w.title));
          expect(match, `${pet.name}: ${w.date} ${w.care ?? w.title}`).toBeDefined();
          for (const k of ['title', 'note', 'place', 'time', 'kind'] as const) expect(match![k] || undefined, `${pet.name} ${w.date} ${k}`).toBe(w[k] || undefined);
          if (w.id) expect(match!.id).toBe(w.id);
        }
        // Y ninguno sale dos veces.
        expect(new Set(got.map((g) => `${g.date}|${g.care ?? g.title}|${g.done}`)).size).toBe(got.length);
      }
    });
  }
});
