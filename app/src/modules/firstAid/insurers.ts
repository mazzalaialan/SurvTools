import officialAR from '../../../public/data/insurers-AR.json';
import { insurerKey } from './medicalStore';

export type OfficialPhoneKind = 'emergency' | 'urgent' | 'home' | 'member' | 'appointments' | 'other';
export interface OfficialPhone {
  id: string;
  kind: OfficialPhoneKind;
  label: string;
  number: string;
  dial: string;
  area: string | null;
  plan: string | null;
  hours: string | null;
  source: string;
  checkedAt: string;
}
export interface OfficialInsurer {
  id: string;
  name: string;
  aliases: string[];
  website: string | null;
  phones: OfficialPhone[];
}

/**
 * Obras sociales, prepagas, Isapres, mutualistas, cajas de salud y planes comunes
 * en los siete países de la app, para elegir el nombre de una lista en vez de escribirlo cada uno a su
 * manera. Se puede escribir cualquier otra: queda guardada y aparece en las demás
 * fichas.
 */
// Argentina sale del paquete publicado (app/public/data/insurers-AR.json, también en el servidor): nombres y teléfonos oficiales en un solo lugar.
const ARGENTINA = officialAR.insurers.map((i) => i.name);

const CHILE = [
  'FONASA (Chile)',
  'Isapre Banmédica',
  'Isapre Colmena',
  'Isapre Consalud',
  'Isapre Cruz Blanca',
  'Isapre Vida Tres',
  'Isapre Nueva Masvida',
  'Isapre Esencial',
  'Capredena (Chile)',
  'Dipreca (Chile)',
];

const URUGUAY = [
  'ASSE (Uruguay)',
  'CASMU',
  'Médica Uruguaya (MUCAM)',
  'Asociación Española',
  'Círculo Católico',
  'SMI (Servicio Médico Integral)',
  'Hospital Evangélico',
  'COSEM',
  'CUDAM',
  'GREMCA',
  'Universal',
  'MP Medicina Personalizada',
  'SUMMUM',
  'Blue Cross & Blue Shield (Uruguay)',
  'Hospital Británico (Uruguay)',
  'Sanidad Policial (Uruguay)',
  'Sanidad Militar (Uruguay)',
  'SEMM (emergencia móvil)',
  'UCM (emergencia móvil)',
  'Emergencia Uno',
];

const BOLIVIA = [
  'SUS (Bolivia)',
  'Caja Nacional de Salud (CNS)',
  'Caja Petrolera de Salud',
  'Caja de Salud de la Banca Privada',
  'Caja Bancaria Estatal de Salud',
  'Caja de Salud CORDES',
  'Caja de Salud de Caminos',
  'Seguro Social Universitario (Bolivia)',
  'COSSMIL (Bolivia)',
];

const PERU = [
  'EsSalud',
  'SIS (Seguro Integral de Salud)',
  'Saludpol (Perú)',
  'Rímac Seguros',
  'Pacífico Salud',
  'Mapfre Perú',
  'La Positiva',
  'Sanitas Perú',
  'Oncosalud',
];

const PARAGUAY = ['IPS (Paraguay)', 'Sanidad Militar (Paraguay)', 'Sanidad Policial (Paraguay)', 'Asismed', 'Santa Clara (Paraguay)', 'Migone'];

const BRASIL = [
  'SUS (Brasil)',
  'Unimed',
  'Bradesco Saúde',
  'SulAmérica Saúde',
  'Amil',
  'Hapvida',
  'NotreDame Intermédica',
  'Porto Saúde',
  'Golden Cross',
  'Prevent Senior',
  'Cassi',
  'GEAP Saúde',
];

export const COMMON_INSURERS: readonly string[] = [...ARGENTINA, ...CHILE, ...URUGUAY, ...BOLIVIA, ...PERU, ...PARAGUAY, ...BRASIL];

const byKey = new Map<string, OfficialInsurer>();
for (const i of officialAR.insurers as OfficialInsurer[]) for (const n of [i.name, ...i.aliases]) byKey.set(insurerKey(n), i);

/** La entidad argentina con teléfonos oficiales que corresponde al nombre escrito ("osde", "Medife"), o undefined. */
export function officialInsurer(name: string): OfficialInsurer | undefined {
  const i = byKey.get(insurerKey(name));
  return i?.phones.length ? i : undefined;
}
