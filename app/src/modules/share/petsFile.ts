import { v7 as uuidv7 } from 'uuid';
import { fromB64, toB64 } from '@/core/backup/backup';
import { MAX_PDF_BYTES, sniffMime, type KnownMime } from '@/core/files/sniff';
import { newEntity } from '@/core/model/entity';
import type { Attachment, Doctor, EmergencyContact, Medication, MedicalProfile, PersonalDocument, PetCareKey, PetCareKind, PetCareRecord, PetHealth, PetWeight } from '@/core/model/types';
import { careDue, careKind, careProduct, PET_CARE, sameRecord, sortHistory, suggestedDue } from '@/modules/firstAid/petCare';
import { emptyPetHealth, emptyProfile, medTimes } from '@/modules/firstAid/medicalStore';
import type { SharePayload } from './package';

/**
 * Archivo de mascotas («mascotas», versión 1): la ficha médica de las mascotas y sus estudios, para pasarlas entre VikArg y
 * Mascoteando. JSON en UTF-8, sin contraseña. Formato completo en docs/ARQUITECTURA.md («Archivo de mascotas»); un cambio del
 * formato se acuerda con la otra app. Importar convierte el archivo en un SharePayload y sigue el camino de Compartir (mezcla,
 * resumen, conflictos): nunca borra ni pisa sin preguntar.
 */
export const PETS_FORMAT = 'mascotas';
export const PETS_VERSION = 1;

/** Topes: el archivo viene de afuera. Lo que se pasa queda afuera y se dice. */
export const PETS_LIMITS = { fileBytes: 50 * 1024 * 1024, pets: 100, records: 2000, weights: 2000, medications: 200, vets: 20, studies: 200, text: 5000, name: 200, photoBytes: 10 * 1024 * 1024, studyBytes: MAX_PDF_BYTES } as const;

export type FileSpecies = 'dog' | 'cat' | 'rabbit' | 'guinea_pig' | 'hamster' | 'bird' | 'other';
type FileCare = PetCareKey;

export interface PetsFile {
  format: typeof PETS_FORMAT;
  version: number;
  app: string;
  exportedAt: string;
  pets: FilePet[];
}
export interface FilePet {
  id: string;
  name: string;
  species: FileSpecies;
  speciesOther?: string;
  breed?: string;
  sex?: 'female' | 'male';
  birth?: string;
  neutered?: boolean;
  chip?: { has: boolean; number?: string };
  blood?: string;
  allergies?: string;
  conditions?: string;
  notes?: string;
  deceased?: { date: string | null };
  vets?: { role?: string; name?: string; phone?: string }[];
  weights?: PetWeight[];
  records?: FileRecord[];
  medications?: FileMedication[];
  photo?: { mime: string; data: string };
  studies?: { id?: string; name: string; date?: string | null; mime: string; data: string }[];
}
export interface FileRecord {
  id?: string;
  kind: PetCareKind;
  care?: FileCare;
  title: string;
  date: string;
  done: boolean;
  suggested?: boolean;
  time?: string;
  place?: string;
  note?: string;
}
export interface FileMedication {
  id?: string;
  name: string;
  dose?: string;
  note?: string;
  from?: string | null;
  until?: string | null;
  times: string[];
  everyDays?: number;
  asNeeded?: boolean;
}

export class PetsFileError extends Error {
  constructor(public readonly code: 'invalid-file' | 'newer-version' | 'too-big') {
    super(code);
  }
}

/** Lo que no entró, para decirlo en el resumen (nunca se recorta en silencio). */
export type PetsNote =
  | { kind: 'skipped-pet'; index: number; reason: string }
  | { kind: 'skipped'; pet: string; what: string; reason: string }
  | { kind: 'frequency'; pet: string; medication: string };

/** Nombres en español de las especies que acá van como «otra» (el formato los trae por su código). */
const SPECIES_NAMES: Record<Exclude<FileSpecies, 'dog' | 'cat' | 'other'>, { es: string; match: string[] }> = {
  rabbit: { es: 'Conejo', match: ['conejo', 'coneja', 'rabbit', 'coelho'] },
  guinea_pig: { es: 'Cobayo', match: ['cobayo', 'cobaya', 'cuis', 'guinea pig', 'porquinho-da-india', 'porquinho da india', 'cobaia'] },
  hamster: { es: 'Hámster', match: ['hamster'] },
  bird: { es: 'Ave', match: ['ave', 'pajaro', 'bird', 'passaro'] },
};
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Grupos sanguíneos conocidos: en el archivo, siempre en español. */
const BLOOD: Record<'dog' | 'cat', { file: string; match: string[] }[]> = {
  dog: [
    { file: 'DEA 1 positivo', match: ['dea 1 positivo', 'dea 1 positive', 'dea 1+', 'dea1+'] },
    { file: 'DEA 1 negativo', match: ['dea 1 negativo', 'dea 1 negative', 'dea 1-', 'dea1-'] },
  ],
  cat: [
    { file: 'A', match: ['a'] },
    { file: 'B', match: ['b'] },
    { file: 'AB', match: ['ab'] },
  ],
};
const bloodFor = (species: string, value: string) => (species === 'dog' || species === 'cat' ? BLOOD[species].find((b) => b.match.includes(fold(value)))?.file : undefined);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (s: unknown): s is string => typeof s === 'string' && DAY.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
const isBirth = (s: unknown): s is string => typeof s === 'string' && (isDay(s) || /^\d{4}$/.test(s) || (/^\d{4}-(0[1-9]|1[0-2])$/.test(s)));
const isTime = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const str = (v: unknown): v is string => typeof v === 'string';

// ---------------------------------------------------------------- exportar

export interface PetsExportInput {
  pets: MedicalProfile[];
  contacts: Map<string, EmergencyContact>;
  documents: PersonalDocument[];
  attachments: Attachment[];
  blob: (id: string) => Promise<Uint8Array | undefined>;
  includeStudies: boolean;
  today: string;
  /** Título de un cuidado de los avisos («Antirrábica»), en el idioma de la app. */
  careTitle: (key: PetCareKey) => string;
  /** «Cada 8 h», para dejar escrita una frecuencia que el formato no tiene. */
  freqText: (everyHours: number) => string;
  now?: Date;
}

export async function toPetsFile(input: PetsExportInput): Promise<PetsFile> {
  const pets: FilePet[] = [];
  for (const p of input.pets) {
    if (p.kind !== 'pet' || p.deletedAt) continue;
    const pet = p.pet ?? emptyPetHealth();
    const out: FilePet = { id: pet.exchangeId || p.id, name: p.name, ...exportSpecies(pet) };
    if (pet.breed) out.breed = pet.breed;
    if (p.sex) out.sex = p.sex === 'f' ? 'female' : 'male';
    if (p.birthDate) out.birth = p.birthDate;
    if (pet.neutered != null) out.neutered = pet.neutered;
    if (pet.microchip != null) out.chip = pet.microchip ? { has: true, ...(pet.microchipNumber ? { number: pet.microchipNumber } : {}) } : { has: false };
    // Grupo: los conocidos en español; otro texto, a las notas, para no perderlo.
    let notes = p.notes;
    if (p.bloodType.trim()) {
      const known = bloodFor(pet.species, p.bloodType);
      if (known) out.blood = known;
      else notes = [notes, `Grupo sanguíneo: ${p.bloodType.trim()}`].filter((x) => x.trim()).join('\n');
    }
    if (p.allergies) out.allergies = p.allergies;
    if (p.conditions) out.conditions = p.conditions;
    if (notes) out.notes = notes;
    if (pet.deceased) out.deceased = { date: pet.deceased.date };
    const vets = (p.doctors ?? [])
      .map((d) => {
        const live = d.contactId ? input.contacts.get(d.contactId) : undefined;
        return { role: d.role, name: live?.name ?? d.name, phone: live?.phone ?? d.phone };
      })
      .filter((v) => v.name || v.phone);
    if (vets.length) out.vets = vets;
    const weights = [...(pet.weights ?? [])];
    // Un peso cargado antes de que existiera su fecha sale con el día en que se guardó la ficha (el formato pide fecha).
    const weightDate = pet.weightDate ?? p.updatedAt.slice(0, 10);
    if (p.weightKg && !weights.some((w) => w.date === weightDate)) weights.push({ date: weightDate, kg: p.weightKg });
    if (weights.length) out.weights = weights.sort((a, b) => b.date.localeCompare(a.date));
    const records = exportRecords(pet, input);
    if (records.length) out.records = records;
    const meds = p.medications.filter((m) => m.name.trim()).map((m) => exportMedication(m, input.freqText));
    if (meds.length) out.medications = meds;
    const photo = input.attachments.find((a) => a.ownerType === 'medicalProfile' && a.ownerId === p.id && !a.deletedAt);
    if (photo) {
      const bytes = await input.blob(photo.id);
      const mime = bytes && sniffMime(bytes);
      if (bytes && mime) out.photo = { mime, data: toB64(bytes) };
    }
    if (input.includeStudies) {
      const studies: NonNullable<FilePet['studies']> = [];
      for (const d of input.documents) {
        if (d.deletedAt || d.category !== 'medical' || d.profileId !== p.id) continue;
        const pages = input.attachments.filter((a) => a.ownerType === 'document' && a.ownerId === d.id && !a.deletedAt).sort((a, b) => a.order - b.order);
        for (const [i, a] of pages.entries()) {
          const bytes = await input.blob(a.id);
          const mime = bytes && sniffMime(bytes);
          if (!bytes || !mime) continue;
          // Un documento con varias fotos sale como un estudio por foto: «Análisis (1 de 3)».
          // La primera parte lleva el id del documento: al volver, el documento se reconoce y no se duplica.
          studies.push({ id: i > 0 ? a.id : d.id, name: pages.length > 1 ? `${d.title} (${i + 1} de ${pages.length})` : d.title, date: d.studyDate ?? null, mime, data: toB64(bytes) });
        }
      }
      if (studies.length) out.studies = studies;
    }
    pets.push(out);
  }
  return { format: PETS_FORMAT, version: PETS_VERSION, app: 'vikarg', exportedAt: (input.now ?? new Date()).toISOString(), pets };
}

function exportSpecies(pet: PetHealth): Pick<FilePet, 'species' | 'speciesOther'> {
  if (pet.species !== 'other') return { species: pet.species };
  const typed = fold(pet.speciesOther);
  for (const [code, s] of Object.entries(SPECIES_NAMES)) if (s.match.includes(typed)) return { species: code as FileSpecies };
  return { species: 'other', speciesOther: pet.speciesOther };
}

/** last*, next* y el historial, como registros sin repetir. Una próxima calculada por la app sale con `suggested`. */
function exportRecords(pet: PetHealth, input: PetsExportInput): FileRecord[] {
  const out: FileRecord[] = [];
  const add = (r: FileRecord) => {
    const asRecord: PetCareRecord = { id: r.id ?? '', kind: r.kind, care: r.care, title: r.title, date: r.date, note: r.note ?? '', done: r.done };
    if (!out.some((x) => x.done === r.done && sameRecord({ id: x.id ?? '-', kind: x.kind, care: x.care, title: x.title, date: x.date, note: '' }, asRecord))) out.push(r);
  };
  // Primero el historial (con su id, título, nota, lugar y hora); después last* y next*, si no están ya ahí.
  for (const h of sortHistory(pet.history ?? [])) {
    add({
      id: h.id,
      kind: h.kind,
      ...(h.care ? { care: h.care } : {}),
      title: h.title,
      date: h.date,
      done: h.done !== false,
      ...(h.suggested ? { suggested: true } : {}),
      ...(h.time ? { time: h.time } : {}),
      ...(h.place ? { place: h.place } : {}),
      ...(h.note ? { note: h.note } : {}),
    });
  }
  for (const item of PET_CARE) {
    const last = pet[item.last];
    const title = careProduct(pet, item.key) || input.careTitle(item.key);
    if (last) add({ kind: careKind(item.key), care: item.key, title, date: last, done: true });
    // Una fallecida no tiene próximas: la otra app no debe avisar nada.
    const due = pet.deceased ? null : careDue(pet, item);
    if (due) add({ kind: careKind(item.key), care: item.key, title: input.careTitle(item.key), date: due, done: false, ...(due === suggestedDue(pet, item) && due !== pet[item.next] ? { suggested: true } : {}) });
  }
  return out;
}

/** everyHours + firstTime (o los horarios libres) → times + everyDays; lo que no entra en el formato queda escrito en la nota. */
export function exportMedication(m: Medication, freqText: (h: number) => string): FileMedication {
  const out: FileMedication = { ...(m.id ? { id: m.id } : {}), name: m.name, times: [] };
  if (m.dose) out.dose = m.dose;
  let note = m.schedule;
  const h = m.everyHours;
  if (h === 0) out.asNeeded = true;
  else if (h) {
    if (h % 24 === 0) out.everyDays = h / 24;
    else if (24 % h === 0) out.everyDays = 1;
    out.times = m.times?.length ? m.times : medTimes(h, m.firstTime);
    // Varias tomas por día sin hora de la primera: el formato no tiene «cada 8 h» sin horarios.
    if (h < 24 && !out.times.length) note = [note, freqText(h)].filter(Boolean).join(' · ');
    if (out.everyDays === undefined) note = [note, freqText(h)].filter(Boolean).join(' · ');
  } else if (m.times?.length) {
    out.times = m.times;
    out.everyDays = 1;
  }
  if (note) out.note = note;
  if (m.from) out.from = m.from;
  if (m.until) out.until = m.until;
  return out;
}

export const petsFileName = (date = new Date()) => `mascotas-${date.toISOString().slice(0, 10)}.json`;

// ---------------------------------------------------------------- importar

export interface PetsImport {
  payload: SharePayload;
  notes: PetsNote[];
}

/**
 * ¿Es un archivo de mascotas? Se reconoce por "format", no por el nombre, y en todo el archivo: JSON no fija el orden de las
 * claves y "format" puede venir después de las fotos. Dentro de un texto las comillas van escapadas (\"format\"), así que solo
 * coincide una clave de verdad; un .vikshare no la tiene.
 */
export function isPetsFile(bytes: Uint8Array): boolean {
  // Uno más grande que el tope se reconoce por el principio, para decir «demasiado grande» y no «dañado».
  const text = new TextDecoder().decode(bytes.length > PETS_LIMITS.fileBytes ? bytes.subarray(0, 4096) : bytes);
  return /^\s*\{/.test(text) && /"format"\s*:\s*"mascotas"/.test(text);
}

export function fromPetsFile(bytes: Uint8Array, now = new Date().toISOString()): PetsImport {
  if (bytes.length > PETS_LIMITS.fileBytes) throw new PetsFileError('too-big');
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new PetsFileError('invalid-file');
  }
  if (!raw || typeof raw !== 'object' || (raw as { format?: unknown }).format !== PETS_FORMAT) throw new PetsFileError('invalid-file');
  const file = raw as Partial<PetsFile>;
  if (typeof file.version !== 'number' || !Number.isInteger(file.version) || file.version < 1) throw new PetsFileError('invalid-file');
  if (file.version > PETS_VERSION) throw new PetsFileError('newer-version');
  if (!Array.isArray(file.pets)) throw new PetsFileError('invalid-file');

  const notes: PetsNote[] = [];
  const appName = file.app === 'mascoteando' ? 'Mascoteando' : file.app === 'vikarg' ? 'VikArg' : null;
  const payload: SharePayload = { createdAt: str(file.exportedAt) ? file.exportedAt : now, from: appName, profiles: [], contacts: [], documents: [], attachments: [], blobs: {} };
  const seen = new Set<string>();
  file.pets.forEach((x, index) => {
    if (index >= PETS_LIMITS.pets) {
      if (index === PETS_LIMITS.pets) notes.push({ kind: 'skipped-pet', index, reason: `more-than:${PETS_LIMITS.pets}` });
      return;
    }
    const reason = importPet(x, payload, notes, now, seen);
    if (reason) notes.push({ kind: 'skipped-pet', index, reason });
  });
  return { payload, notes };
}

/** Agrega una mascota al payload; devuelve el motivo si no se puede leer (sin dejarla a medias). */
function importPet(x: unknown, payload: SharePayload, notes: PetsNote[], now: string, seen: Set<string>): string | null {
  if (!x || typeof x !== 'object') return 'not-an-object';
  const f = x as Record<string, unknown>;
  const name = str(f.name) ? f.name.trim() : '';
  if (!name) return 'no-name';
  if (name.length > PETS_LIMITS.name) return 'name-too-long';
  const skip = (what: string, why: string) => notes.push({ kind: 'skipped', pet: name, what, reason: why });
  // Un texto largo no se recorta: queda afuera y se avisa.
  const text = (key: string, max: number = PETS_LIMITS.text): string => {
    const v = f[key];
    if (v === undefined || v === null) return '';
    if (!str(v)) return (skip(key, 'not-text'), '');
    if (v.length > max) return (skip(key, `longer-than:${max}`), '');
    return v.trim();
  };
  // Id con el que viaja: el del archivo si sirve (y no se repite), si no uno nuevo.
  let id = str(f.id) && f.id.length <= 100 && /^[\w.:-]+$/.test(f.id) ? f.id : uuidv7();
  if (seen.has(id)) id = uuidv7();
  seen.add(id);

  const pet: PetHealth = { ...emptyPetHealth(), exchangeId: id };
  const species = f.species;
  if (species === 'dog' || species === 'cat') pet.species = species;
  else if (str(species) && species in SPECIES_NAMES) {
    pet.species = 'other';
    pet.speciesOther = SPECIES_NAMES[species as keyof typeof SPECIES_NAMES].es;
  } else {
    pet.species = 'other';
    pet.speciesOther = text('speciesOther', PETS_LIMITS.name);
    if (species !== 'other') skip('species', 'unknown');
  }
  pet.breed = text('breed', PETS_LIMITS.name);
  if (typeof f.neutered === 'boolean') pet.neutered = f.neutered;
  if (f.chip && typeof f.chip === 'object') {
    const c = f.chip as Record<string, unknown>;
    if (typeof c.has === 'boolean') pet.microchip = c.has;
    if (str(c.number) && c.number.length <= 64) pet.microchipNumber = c.number.trim();
    else if (c.number !== undefined) skip('chip.number', 'invalid');
  }
  if (f.deceased && typeof f.deceased === 'object') {
    const d = (f.deceased as { date?: unknown }).date;
    pet.deceased = { date: isDay(d) ? d : null };
    if (d != null && !isDay(d)) skip('deceased.date', 'invalid-date');
  }

  const profile: MedicalProfile = { ...emptyProfile(), id, kind: 'pet', name, pet, createdAt: now, updatedAt: now, relationship: '', inContacts: false };
  if (f.sex === 'female' || f.sex === 'male') profile.sex = f.sex === 'female' ? 'f' : 'm';
  if (f.birth !== undefined && f.birth !== null) {
    if (isBirth(f.birth)) profile.birthDate = f.birth;
    else skip('birth', 'invalid-date');
  }
  profile.allergies = text('allergies');
  profile.conditions = text('conditions');
  let petNotes = text('notes');
  const blood = text('blood', PETS_LIMITS.name);
  if (blood) {
    const known = bloodFor(pet.species, blood);
    if (known) profile.bloodType = known;
    else petNotes = [petNotes, `Grupo sanguíneo: ${blood}`].filter(Boolean).join('\n');
  }
  profile.notes = petNotes;

  // Veterinarios: contactos compartidos de tipo veterinario, como los de la app (el primero, de cabecera).
  const vets = list(f.vets, PETS_LIMITS.vets, 'vets', skip);
  const doctors: Doctor[] = [];
  for (const v of vets) {
    const o = (v ?? {}) as Record<string, unknown>;
    const [role, vname, phone] = [o.role, o.name, o.phone].map((s) => (str(s) && s.length <= PETS_LIMITS.name ? s.trim() : ''));
    if (!vname && !phone) continue;
    const contact = newEntity<EmergencyContact>({ kind: 'vet', name: vname || phone!, phone: phone!, phone2: '', address: '', lat: null, lon: null, notes: '', source: null, specialty: role });
    payload.contacts.push(contact);
    doctors.push({ contactId: contact.id, role: role!, name: vname!, phone: phone! });
  }
  profile.doctors = doctors;

  // Pesos: el más nuevo es el peso de la ficha; los demás, la lista.
  const weights: PetWeight[] = [];
  for (const w of list(f.weights, PETS_LIMITS.weights, 'weights', skip)) {
    const o = (w ?? {}) as Record<string, unknown>;
    if (!isDay(o.date) || typeof o.kg !== 'number' || !(o.kg > 0 && o.kg <= 1000)) {
      skip('weight', 'invalid');
      continue;
    }
    if (!weights.some((x) => x.date === o.date)) weights.push({ date: o.date, kg: o.kg });
  }
  weights.sort((a, b) => b.date.localeCompare(a.date));
  if (weights[0]) {
    profile.weightKg = weights[0].kg;
    pet.weightDate = weights[0].date;
    if (weights.length > 1) pet.weights = weights.slice(1);
  }

  importRecords(list(f.records, PETS_LIMITS.records, 'records', skip), pet, skip);
  profile.medications = list(f.medications, PETS_LIMITS.medications, 'medications', skip).flatMap((m) => importMedication(m, name, notes, skip));

  const photo = f.photo && typeof f.photo === 'object' ? (f.photo as Record<string, unknown>) : null;
  if (photo) {
    const bytes = decode(photo.data, PETS_LIMITS.photoBytes);
    const mime = bytes && bytes !== 'too-big' ? sniffMime(bytes) : null;
    if (bytes === 'too-big') skip('photo', `larger-than:${PETS_LIMITS.photoBytes}`);
    else if (!bytes || !mime || mime === 'application/pdf') skip('photo', 'not-an-image');
    else addAttachment(payload, 'medicalProfile', id, mime, bytes, 0, now);
  }

  // Estudios: documentos médicos de la mascota; los «(1 de 3)» del mismo estudio vuelven a ser un documento.
  const groups = new Map<string, { doc: PersonalDocument; pages: { n: number; mime: KnownMime; bytes: Uint8Array }[] }>();
  for (const s of list(f.studies, PETS_LIMITS.studies, 'studies', skip)) {
    const o = (s ?? {}) as Record<string, unknown>;
    const sname = str(o.name) && o.name.trim() && o.name.length <= PETS_LIMITS.name ? o.name.trim() : '';
    const label = sname || 'study';
    const bytes = decode(o.data, PETS_LIMITS.studyBytes);
    const mime = bytes && bytes !== 'too-big' ? sniffMime(bytes) : null;
    if (!bytes || bytes === 'too-big' || !mime) {
      skip(`study:${label}`, bytes === 'too-big' ? `larger-than:${PETS_LIMITS.studyBytes}` : 'not-an-image-or-pdf');
      continue;
    }
    const date = isDay(o.date) ? o.date : null;
    const part = /^(.*) \((\d+) de (\d+)\)$/.exec(sname);
    const base = part ? part[1]! : sname;
    const key = part ? `${base}|${date}|${part[3]}` : `${uuidv7()}`;
    let g = groups.get(key);
    if (!g) {
      // El id del estudio (en uno de varias fotos, el de la primera parte que llega): importar de nuevo no lo duplica.
      const docId = str(o.id) && /^[\w.:-]{1,100}$/.test(o.id) ? o.id : uuidv7();
      g = { doc: { ...newEntity<PersonalDocument>({ title: base || name, notes: '', tags: [], expiryDate: null, category: 'medical', profileId: id, studyDate: date }), id: docId }, pages: [] };
      groups.set(key, g);
    }
    g.pages.push({ n: part ? Number(part[2]) : 1, mime, bytes });
  }
  for (const { doc, pages } of groups.values()) {
    payload.documents.push(doc);
    pages.sort((a, b) => a.n - b.n).forEach((p, i) => addAttachment(payload, 'document', doc.id, p.mime, p.bytes, i, now));
  }

  payload.profiles.push(profile);
  return null;
}

/** Una lista del archivo, con su tope: lo que sobra queda afuera y se avisa. */
function list(v: unknown, max: number, what: string, skip: (what: string, why: string) => void): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) return (skip(what, 'not-a-list'), []);
  if (v.length > max) skip(what, `more-than:${max}`);
  return v.slice(0, max);
}

function decode(data: unknown, max: number): Uint8Array<ArrayBuffer> | 'too-big' | null {
  if (!str(data)) return null;
  // base64: 4 caracteres por cada 3 bytes.
  if ((data.length * 3) / 4 > max + 4) return 'too-big';
  try {
    const bytes = fromB64(data);
    return bytes.length > max ? 'too-big' : bytes;
  } catch {
    return null;
  }
}

function addAttachment(payload: SharePayload, ownerType: Attachment['ownerType'], ownerId: string, mime: string, bytes: Uint8Array, order: number, now: string) {
  const a: Attachment = { ...newEntity<Attachment>({ ownerType, ownerId, mime, width: 0, height: 0, order, sizeBytes: bytes.length }), createdAt: now, updatedAt: now };
  payload.attachments.push(a);
  payload.blobs[a.id] = toB64(bytes);
}

const KINDS: PetCareKind[] = ['vaccine', 'deworming', 'visit', 'other'];
const CARES: PetCareKey[] = ['rabies', 'species', 'deworming', 'flea'];
const GENERIC_TITLES = ['antirrabica', 'vacuna', 'desparasitacion', 'antipulgas', 'pipeta', 'rabies', 'vaccine', 'deworming', 'flea', 'vermifugo'];

/**
 * Registros → historial y fechas de los avisos: el más nuevo hecho de cada cuidado es la «última» (y su producto); una próxima con
 * cuidado, la «próxima» si no es más vieja que la última. Lo demás (sin cuidado, o con el lugar ocupado) queda en el historial.
 */
function importRecords(raw: unknown[], pet: PetHealth, skip: (what: string, why: string) => void) {
  const records: PetCareRecord[] = [];
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    if (!KINDS.includes(o.kind as PetCareKind) || !isDay(o.date) || !str(o.title) || o.title.length > PETS_LIMITS.name) {
      skip('record', 'invalid');
      continue;
    }
    const care = CARES.includes(o.care as PetCareKey) ? (o.care as PetCareKey) : null;
    const rec: PetCareRecord = {
      id: str(o.id) && /^[\w.:-]{1,100}$/.test(o.id) ? o.id : uuidv7(),
      kind: o.kind as PetCareKind,
      care,
      title: o.title.trim(),
      date: o.date,
      note: str(o.note) && o.note.length <= PETS_LIMITS.text ? o.note : '',
      ...(o.done === false ? { done: false } : {}),
      ...(o.suggested === true ? { suggested: true } : {}),
      ...(isTime(o.time) ? { time: o.time } : {}),
      ...(str(o.place) && o.place.length <= PETS_LIMITS.name ? { place: o.place } : {}),
    };
    if (!records.some((x) => sameRecord(x, rec) && x.done === rec.done)) records.push(rec);
  }
  const history: PetCareRecord[] = [];
  for (const item of PET_CARE) {
    const done = records.filter((r) => r.care === item.key && r.done !== false).sort((a, b) => b.date.localeCompare(a.date));
    const newest = done[0];
    if (newest) {
      pet[item.last] = newest.date;
      const product = newest.title.trim();
      if ((item.key === 'deworming' || item.key === 'flea') && product && !GENERIC_TITLES.includes(fold(product))) pet[item.key === 'deworming' ? 'dewormingProduct' : 'fleaProduct'] = product;
    }
  }
  // Todos quedan en el historial (también el que es la «última» o la «próxima»), para no perder su título, nota, lugar, hora e id;
  // en pantalla y en el PDF ese se muestra junto a su cuidado, no dos veces (isCurrentRecord).
  for (const r of records) {
    const item = r.care ? PET_CARE.find((i) => i.key === r.care)! : null;
    if (item && r.done === false && !r.suggested && !pet[item.next] && (!pet[item.last] || r.date > pet[item.last]!)) pet[item.next] = r.date;
    // Una próxima calculada por la otra app que nadie confirmó: acá la calcula la app sola.
    if (item && r.done === false && r.suggested && !pet[item.next]) continue;
    history.push(r);
  }
  if (history.length) pet.history = sortHistory(history);
}

const EVEN: Record<number, number> = { 1: 24, 2: 12, 3: 8, 4: 6, 6: 4 };
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** times + everyDays → everyHours + firstTime si los horarios son parejos; si no, horarios libres. Lo que no se puede representar queda escrito. */
function importMedication(x: unknown, pet: string, notes: PetsNote[], skip: (what: string, why: string) => void): Medication[] {
  const o = (x ?? {}) as Record<string, unknown>;
  const name = str(o.name) ? o.name.trim() : '';
  if (!name || name.length > PETS_LIMITS.name) return (skip('medications', 'no-name'), []);
  const m: Medication = { name, dose: str(o.dose) && o.dose.length <= PETS_LIMITS.name ? o.dose.trim() : '', schedule: str(o.note) && o.note.length <= PETS_LIMITS.text ? o.note.trim() : '', everyHours: null, firstTime: null };
  if (str(o.id) && /^[\w.:-]{1,100}$/.test(o.id)) m.id = o.id;
  if (isDay(o.from)) m.from = o.from;
  if (isDay(o.until)) m.until = m.from && o.until < m.from ? (skip(`medication:${name}`, 'until-before-from'), null) : o.until;
  // En el orden del archivo (la primera es la primera toma); para ver si son parejos se miran ordenados.
  const given = [...new Set((Array.isArray(o.times) ? o.times : []).filter(isTime))];
  const times = [...given].sort();
  const days = typeof o.everyDays === 'number' && Number.isInteger(o.everyDays) && o.everyDays >= 1 && o.everyDays <= 365 ? o.everyDays : null;
  if (o.asNeeded === true) {
    m.everyHours = 0;
    return [m];
  }
  const even = times.length > 0 && EVEN[times.length] !== undefined && times.every((t, i) => i === 0 || toMin(t) - toMin(times[i - 1]!) === EVEN[times.length]! * 60);
  if (days === 1 || (days === null && times.length > 0)) {
    if (even) [m.everyHours, m.firstTime] = [EVEN[times.length]!, given[0]!];
    else if (times.length) m.times = times;
    else {
      // Una vez por día, o «cada 8 h» que la otra app (o esta, al exportar) dejó escrito en la nota.
      const h = /(?:cada|every|a cada)\s+(\d{1,2})\s*h\b/i.exec(m.schedule);
      m.everyHours = h && [4, 6, 8, 12].includes(Number(h[1])) ? Number(h[1]) : 24;
    }
  } else if (days === 2 || days === 7) {
    m.everyHours = days * 24;
    if (times.length === 1) m.firstTime = times[0]!;
    else if (times.length) m.times = given;
  } else if (days !== null) {
    // Cada 3 días, cada 14…: la app no tiene esa frecuencia. Queda escrita en las indicaciones y se avisa.
    m.schedule = [m.schedule, `Cada ${days} días`].filter(Boolean).join(' · ');
    if (times.length) m.times = times;
    notes.push({ kind: 'frequency', pet, medication: name });
  }
  return [m];
}
