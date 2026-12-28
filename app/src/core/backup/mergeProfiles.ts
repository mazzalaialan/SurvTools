import type { Doctor, EmergencyContactRef, Id, Medication, MedicalProfile, PetCareRecord, PetHealth } from '@/core/model/types';
import { birthCompatible, preciserBirth } from '@/modules/firstAid/birth';
import { withLegacyLists } from '@/modules/firstAid/legacyText';
import { careKind, careProduct, mergePetLists, PET_CARE, sameRecord, sortHistory } from '@/modules/firstAid/petCare';
import { v7 as uuidv7 } from 'uuid';

/**
 * Sumar un backup (mergeBackup), fichas médicas (pedido del dueño, 2026-12-09): si la misma persona o mascota tiene ficha en los dos lados,
 * queda una sola con lo cargado en cada una, en vez de ganar entera la más nueva.
 *
 * - Misma ficha: el mismo id; si no, las dos son «Yo»; si no, el mismo tipo y el mismo nombre (sin tildes ni mayúsculas), salvo que las
 *   dos tengan fecha de nacimiento y sean distintas, o sean mascotas de distinta especie.
 * - Manda la más nueva (por `updatedAt`); lo que en ella está vacío se completa con la otra.
 * - Alergias, enfermedades, notas y los textos de médico y contacto de respaldo no se pisan: si dicen cosas distintas, quedan las dos
 *   (perder una alergia es peor que leerla dos veces).
 * - Medicamentos: se suman sin repetir los iguales; dos con el mismo nombre y otros datos (dosis, horario) quedan los dos, porque acá no
 *   se pregunta (desde 0.195). Médicos y contactos de emergencia se suman sin repetir (por contacto o ficha, o por nombre).
 * - «No tiene alergias / enfermedades» (desde 0.195): nunca junto a un texto.
 * - Queda el id de la de acá (otras cosas la nombran); los contactos de emergencia que apuntaban a fichas del backup que se juntaron con
 *   una de acá pasan a apuntar a esa.
 */

const norm = (s: string | undefined | null) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const empty = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);

/** Textos médicos que se juntan en vez de elegir uno. */
const JOINED: (keyof MedicalProfile)[] = ['allergies', 'conditions', 'notes', 'doctor', 'emergencyContact'];

/** ¿El mismo remedio, con los mismos datos? (Los textos, sin mayúsculas ni espacios de más; las horas y los días, sin orden.) */
export function sameMedication(a: Medication, b: Medication): boolean {
  const list = (v: (string | number)[] | undefined) => [...new Set(v ?? [])].map(String).sort().join(',');
  return (
    norm(a.name) === norm(b.name) &&
    norm(a.dose) === norm(b.dose) &&
    norm(a.schedule) === norm(b.schedule) &&
    (a.everyHours ?? null) === (b.everyHours ?? null) &&
    (a.everyHours ? (a.firstTime ?? null) : null) === (b.everyHours ? (b.firstTime ?? null) : null) &&
    list(a.times) === list(b.times) &&
    list(a.days) === list(b.days) &&
    (a.from ?? null) === (b.from ?? null) &&
    (a.until ?? null) === (b.until ?? null)
  );
}

export function joinText(a: string, b: string): string {
  const na = norm(a), nb = norm(b);
  if (!nb || na.includes(nb)) return a;
  if (!na || nb.includes(na)) return b;
  return `${a.trim()}\n${b.trim()}`;
}

function uniqueBy<T>(list: T[], key: (x: T) => string): T[] {
  const seen = new Set<string>();
  return list.filter((x) => {
    const k = key(x);
    if (!k) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Objetos (obra social, mascota, embarazo): campo por campo, el de `base` si tiene algo. */
function fillObject<T>(base: T, other: T): T {
  if (empty(base)) return other;
  if (empty(other) || typeof base !== 'object' || Array.isArray(base)) return base;
  const out: Record<string, unknown> = { ...(other as Record<string, unknown>) };
  for (const [k, v] of Object.entries(base as Record<string, unknown>)) out[k] = empty(v) ? out[k] : v;
  return out as T;
}

export function sameProfile(a: MedicalProfile, b: MedicalProfile): boolean {
  if (a.id === b.id) return true;
  if (a.isMe && b.isMe) return true;
  if (a.kind !== b.kind || !norm(a.name) || norm(a.name) !== norm(b.name)) return false;
  if (!birthCompatible(a.birthDate, b.birthDate)) return false;
  if (a.pet && b.pet && a.pet.species !== b.pet.species) return false;
  return true;
}

/** Junta dos fichas de la misma persona (ver arriba). `keepId`: el id con que queda. */
export function combineProfiles(a: MedicalProfile, b: MedicalProfile, keepId: Id, now: string, idMap: Map<Id, Id> = new Map()): MedicalProfile {
  // Una ficha vieja trae el médico y el contacto solo en texto: se pasan a listas antes de juntar, porque si la otra ya
  // tiene listas, la pantalla lee solo las listas y lo del texto se perdería de vista.
  [a, b] = [withLegacyLists(a), withLegacyLists(b)];
  const [base, other] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
  const out: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(other), ...Object.keys(base)]) as Set<keyof MedicalProfile>) {
    const x = base[key], y = other[key];
    if (JOINED.includes(key)) out[key] = joinText(String(x ?? ''), String(y ?? ''));
    else if (key === 'medications') {
      const meds = [...((x as Medication[]) ?? [])];
      for (const m of (y as Medication[]) ?? []) if (!meds.some((k) => sameMedication(k, m))) meds.push(m);
      out[key] = meds;
    }
    else if (key === 'doctors') out[key] = uniqueBy([...((x as Doctor[]) ?? []), ...((y as Doctor[]) ?? [])], (d) => d.contactId ?? norm(d.name));
    else if (key === 'emergencyContacts') {
      const refs = [...((x as EmergencyContactRef[]) ?? []), ...((y as EmergencyContactRef[]) ?? [])].map((r) => ({ ...r, profileId: r.profileId ? (idMap.get(r.profileId) ?? r.profileId) : null }));
      out[key] = uniqueBy(refs, (r) => r.profileId ?? norm(r.text)).filter((r) => r.profileId !== keepId);
    } else if (key === 'pet' && x && y) {
      // Los historiales se suman (fillObject se quedaría con una sola lista).
      const [bp, op] = [x as PetHealth, y as PetHealth];
      const pet: PetHealth = { ...fillObject(bp, op), ...mergePetLists(bp, op) };
      // De dos «últimas» distintas queda la más nueva; la otra pasa al historial.
      for (const item of PET_CARE) {
        const [p1, p2] = [bp[item.last], op[item.last]];
        if (!p1 || !p2 || p1 === p2) continue;
        const [newer, older, from] = p1 > p2 ? [p1, p2, op] : [p2, p1, bp];
        pet[item.last] = newer;
        const r: PetCareRecord = { id: uuidv7(), kind: careKind(item.key), care: item.key, title: careProduct(from, item.key), date: older, note: '' };
        if (!(pet.history ?? []).some((h) => sameRecord(h, r))) pet.history = sortHistory([...(pet.history ?? []), r]);
      }
      out[key] = pet;
    } else if (key === 'insurance' || key === 'pet' || key === 'pregnancy') out[key] = fillObject(x, y);
    else if (key === 'birthDate') out[key] = preciserBirth((x as string | null) ?? null, (y as string | null) ?? null);
    else out[key] = empty(x) ? y : x;
  }
  if (String(out.allergies ?? '').trim()) delete out.noAllergies;
  if (String(out.conditions ?? '').trim()) delete out.noConditions;
  return {
    ...(out as unknown as MedicalProfile),
    id: keepId,
    isMe: a.isMe || b.isMe || undefined,
    createdAt: a.createdAt < b.createdAt ? a.createdAt : b.createdAt,
    updatedAt: now,
    deletedAt: null,
  };
}

export interface ProfilesMerge {
  /** Fichas para guardar (juntadas o nuevas), ya con el id con que quedan. */
  writes: MedicalProfile[];
  /** Ficha del backup → ficha de acá con la que se juntó (para fotos y contactos de emergencia). */
  idMap: Map<Id, Id>;
  added: number;
  updated: number;
}

/** Las fichas del backup contra las de acá (las borradas no cuentan en ningún lado). */
export function mergeProfiles(local: MedicalProfile[], incoming: MedicalProfile[], now: string): ProfilesMerge {
  const live = local.filter((p) => !p.deletedAt);
  const idMap = new Map<Id, Id>();
  const pairs: [MedicalProfile, MedicalProfile][] = [];
  const fresh: MedicalProfile[] = [];
  const used = new Set<Id>();
  for (const p of incoming.filter((p) => !p.deletedAt)) {
    const match = live.find((l) => l.id === p.id && !used.has(l.id)) ?? live.find((l) => !used.has(l.id) && sameProfile(l, p));
    if (match) {
      used.add(match.id);
      idMap.set(p.id, match.id);
      pairs.push([match, p]);
    } else fresh.push(p);
  }
  const writes: MedicalProfile[] = [];
  let updated = 0;
  for (const [l, p] of pairs) {
    const c = combineProfiles(l, p, l.id, now, idMap);
    const { updatedAt: _a, createdAt: _b, ...was } = l;
    const { updatedAt: _c, createdAt: _d, ...is } = c;
    if (JSON.stringify(sorted(was)) === JSON.stringify(sorted(is))) continue;
    writes.push(c);
    updated++;
  }
  // Las que no estaban, con sus contactos apuntando a las fichas de acá cuando corresponde.
  for (const p of fresh) {
    const mine = p.isMe && live.some((l) => l.isMe);
    writes.push({
      ...p,
      ...(mine && { isMe: undefined }),
      ...(p.emergencyContacts && { emergencyContacts: p.emergencyContacts.map((r) => ({ ...r, profileId: r.profileId ? (idMap.get(r.profileId) ?? r.profileId) : null })) }),
    });
  }
  return { writes, idMap, added: fresh.length, updated };
}

function sorted(o: object): unknown {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)));
}
