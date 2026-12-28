import type { TFunction } from 'i18next';
import type { Doctor, Id, MedicalProfile } from '@/core/model/types';
import { ageOn, birthLabel, isApproxBirth } from './birth';
import { allergiesText, conditionsText, doctorLabel, insurancePhones, medFinished, medLine, resolveEmergencyContacts } from './medText';
import { careDue, isCurrentRecord, PET_CARE, recordDetail, recordTitle } from './petCare';

/**
 * Contenido de la ficha médica para imprimir (medicalPdf.ts la dibuja): alergias arriba de todo y destacadas, después los datos, la
 * medicación, los cuidados (mascotas), los contactos, los médicos o veterinarios, la obra social y las notas. Solo lo cargado: una
 * sección sin datos no sale.
 */
export interface SheetRow {
  label: string;
  value: string;
}
export interface SheetSection {
  title: string;
  rows: SheetRow[];
}
export interface MedicalSheet {
  title: string;
  /** Alergias, en un recuadro arriba de todo (vacío = no hay). */
  alert: string;
  sections: SheetSection[];
}

export interface SheetContext {
  t: TFunction;
  language: string;
  today: string;
  profiles: Map<Id, MedicalProfile>;
  /** Nombre y teléfono actuales de un médico compartido (viven en el contacto guardado). */
  liveDoctor: (d: Doctor) => Doctor;
}

export function medicalSheet(p: MedicalProfile, ctx: SheetContext): MedicalSheet {
  const { t, language, today } = ctx;
  const isPet = p.kind === 'pet';
  const pet = p.pet;
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(language, { day: 'numeric', month: 'numeric', year: 'numeric' });
  const row = (label: string, value: string | null | undefined): SheetRow[] => (value && value.trim() ? [{ label, value: value.trim() }] : []);
  const yesNo = (v: boolean | null | undefined) => (v == null ? '' : t(v ? 'medical.pet.yes' : 'medical.pet.no'));
  const sex = p.sex ? (isPet ? t(p.sex === 'f' ? 'medical.pet.female' : 'medical.pet.male') : t(p.sex === 'f' ? 'bodyComp.female' : 'bodyComp.male')) : '';
  const species = pet ? (pet.species === 'other' && pet.speciesOther ? pet.speciesOther : t(`medical.pet.speciesOptions.${pet.species}`)) : '';
  const weight = p.weightKg ? `${new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(p.weightKg)} kg${isPet && pet?.weightDate ? ` (${day(pet.weightDate)})` : ''}` : '';

  const data: SheetRow[] = [
    ...row(t('medical.pet.species'), species),
    ...row(t('medical.pet.breed'), pet?.breed),
    ...row(t('medical.relationship'), isPet ? '' : p.relationship),
    ...row(t('medical.birthDate'), p.birthDate ? `${birthLabel(p.birthDate, language)} · ${t(isApproxBirth(p.birthDate) ? 'medical.ageApprox' : 'medical.age', { count: ageOn(p.birthDate, today) })}` : ''),
    ...row(t('medical.sex'), sex),
    ...row(t('medical.bloodType'), p.bloodType),
    ...row(t('medical.weightKg').replace(/\s*\(kg\)$/, ''), weight),
    ...row(t('medical.heightCm').replace(/\s*\(cm\)$/, ''), isPet || !p.heightCm ? '' : `${p.heightCm} cm`),
    ...row(t('medical.pet.neutered'), isPet ? yesNo(pet?.neutered) : ''),
    ...row(t('medical.pet.deceased'), pet?.deceased ? (pet.deceased.date ? day(pet.deceased.date) : t('medical.pet.yes')) : ''),
    ...row(t('medical.pet.microchip'), isPet ? [yesNo(pet?.microchip), pet?.microchip ? pet.microchipNumber : ''].filter(Boolean).join(' · ') : ''),
    ...row(t('medical.pregnant'), p.pregnancy ? (p.pregnancy.dueDate ? `${t('medical.pet.yes')} · ${day(p.pregnancy.dueDate)}` : t('medical.pet.yes')) : ''),
    ...row(t('medical.phone'), isPet ? '' : p.phone),
  ];

  const care: SheetRow[] = [];
  if (pet) {
    const labels: Record<string, string> = {
      rabies: t('medical.pet.lastRabiesVaccine'),
      species: t(`medical.pet.lastSpeciesVaccine.${pet.species}`),
      deworming: t('medical.pet.lastDeworming'),
      flea: t('medical.pet.lastFleaTreatment'),
    };
    const products: Record<string, string | undefined> = { deworming: pet.dewormingProduct, flea: pet.fleaProduct };
    for (const item of PET_CARE) {
      const last = pet[item.last];
      const due = careDue(pet, item);
      if (!last && !due) continue;
      // El detalle de la última y de la próxima (título, hora, lugar, nota) va acá, no repetido en el historial.
      const detail = (done: boolean, date: string | null) => {
        const h = date ? (pet.history ?? []).find((x) => x.care === item.key && (x.done === false) !== done && x.date === date) : undefined;
        return h ? recordDetail(h, t, products[item.key]) : '';
      };
      const parts = [last ? day(last) : '', products[item.key] ?? '', detail(true, last), due ? `${t('medical.pet.next')}: ${[day(due), detail(false, due)].filter(Boolean).join(' · ')}` : ''].filter(Boolean);
      care.push({ label: labels[item.key]!, value: parts.join(' · ') });
    }
  }
  // Historial (lo más nuevo primero) y pesos anteriores, desde 0.195.
  const history: SheetRow[] = (pet?.history ?? [])
    .filter((h) => !isCurrentRecord(pet!, h))
    .map((h) => ({
      label: day(h.date),
      value: [h.time?.replace(/^0(?=\d:)/, ''), recordTitle(h, t), h.done === false ? t('medical.pet.history.upcomingShort') : '', h.place, h.note].filter(Boolean).join(' · '),
    }));
  const kg = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  const weights: SheetRow[] = (pet?.weights ?? []).map((w) => ({ label: day(w.date), value: `${kg.format(w.kg)} kg` }));
  // Medicación: la terminada, aparte; con «desde» y «hasta» si se cargaron.
  const medRow = (m: (typeof p.medications)[number]) => ({
    label: '',
    value: [medLine(m, t), m.from ? `${t('medical.medFrom')} ${day(m.from)}` : ''].filter(Boolean).join(' · '),
  });
  const meds = p.medications.filter((m) => m.name.trim());

  const contacts = resolveEmergencyContacts(p, ctx.profiles).map((c) => ({ label: '', value: [c.label, c.phone && !c.label.includes(c.phone) ? c.phone : ''].filter(Boolean).join(' · ') }));
  const doctors = (p.doctors ?? []).map(ctx.liveDoctor).filter((d) => d.name || d.phone).map((d) => ({ label: '', value: [doctorLabel(d), d.phone].filter(Boolean).join(' · ') }));
  const ins = p.insurance;
  const insurance = isPet || !ins
    ? []
    : [
        ...row(t('medical.insurance.name'), ins.name),
        ...row(t('medical.insurance.plan'), ins.plan),
        ...row(t('medical.insurance.memberNumber'), ins.memberNumber),
        ...insurancePhones(ins).map((ph) => ({ label: ph.label || t('medical.insurance.emergencyPhone'), value: ph.number })),
      ];

  const sections: SheetSection[] = [
    { title: t('medical.pdf.data'), rows: data },
    // «No tiene alergias conocidas» no va en el recuadro rojo: es un dato, no un aviso.
    { title: t('medical.allergies'), rows: p.allergies.trim() ? [] : row('', allergiesText(p, t)) },
    { title: t('medical.conditions'), rows: row('', conditionsText(p, t)) },
    { title: t('medical.medications'), rows: meds.filter((m) => !medFinished(m, today)).map(medRow) },
    { title: t('medical.medFinished'), rows: meds.filter((m) => medFinished(m, today)).map(medRow) },
    { title: t('medical.pet.healthTitle'), rows: care },
    { title: t('medical.pet.history.title'), rows: history },
    { title: t('medical.pet.weights.title'), rows: weights },
    { title: t('medical.emergencyContacts'), rows: contacts.filter((c) => c.value) },
    { title: t(isPet ? 'medical.pet.doctors.title' : 'medical.doctors.title'), rows: doctors },
    { title: t('medical.insurance.title'), rows: insurance },
    { title: t('medical.notes'), rows: row('', p.notes) },
  ].filter((s) => s.rows.length > 0);

  return { title: t(isPet ? 'medical.pdf.titlePet' : 'medical.pdf.title', { name: p.name }), alert: p.allergies.trim(), sections };
}
