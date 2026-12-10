import type { Doctor, EmergencyContactRef, MedicalProfile } from '@/core/model/types';

/**
 * Médicos y contactos de emergencia que vienen en texto libre: los de fichas anteriores a 0.11.1, o los que trae un backup
 * viejo. Al «Sumar» un backup, dos textos distintos se juntan con un salto de línea (joinText): cada renglón es un médico o
 * un contacto aparte, porque en un campo de una línea los saltos se pierden y los nombres quedan pegados.
 * Sin dependencias (lo usan la ficha y el backup).
 */

/** Teléfono dentro de un texto libre ("María (hermana) 11 5555-1234"). */
export function phoneIn(text: string): string | null {
  return text.match(/\+?\d[\d\s().-]{5,}\d/)?.[0] ?? null;
}

function lines(text: string | undefined): string[] {
  return (text ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function legacyDoctor(text: string): Doctor {
  const phone = phoneIn(text) ?? '';
  return { role: '', name: (phone ? text.replace(phone, '') : text).replace(/[\s,;-]+$/, '').trim(), phone };
}

export function legacyDoctors(text: string | undefined): Doctor[] {
  return lines(text).map(legacyDoctor);
}

export function legacyContacts(text: string | undefined): EmergencyContactRef[] {
  return lines(text).map((line) => ({ profileId: null, text: line }));
}

/** Si la ficha no tiene las listas, las arma con sus textos. Si ya las tiene, los textos son solo el respaldo y no se tocan. */
export function withLegacyLists(p: MedicalProfile): MedicalProfile {
  return {
    ...p,
    emergencyContacts: p.emergencyContacts ?? legacyContacts(p.emergencyContact),
    doctors: p.doctors ?? legacyDoctors(p.doctor),
  };
}
