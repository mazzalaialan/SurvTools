import type { Country, FirstAidEnv } from '@/core/settings/settings';

/** Idioma del contenido de la guía. */
export type GuideLang = 'es' | 'en' | 'pt';

/** Texto en los idiomas de la app (la guía es contenido, no interfaz: vive junto). `pt` es opcional acá porque otros módulos (botiquines) todavía no lo tienen. */
export interface L {
  es: string;
  en: string;
  pt?: string;
}

/** Texto de la guía de primeros auxilios: los tres idiomas son obligatorios (el compilador avisa si falta alguno). */
export interface LG extends L {
  pt: string;
}

/** A quién llamar desde un paso (número en `CALLS`). */
export type CallKey = 'emergency' | 'same' | 'fire' | 'poison' | 'poisonKids' | 'burns';

export interface Step {
  text: LG;
  /** Solo en ese entorno; sin `env`, vale para los dos. */
  env?: FirstAidEnv;
  /** "No hacer": se muestra resaltado. */
  dont?: boolean;
}

export interface Option {
  label: LG;
  /** Otro paso del mismo tema, `topic:<id>` para pasar a otra guía o `topic:<id>#<paso>` a un paso de otra. */
  next: string;
  /**
   * Metadato de interfaz (no cambia el texto médico): marca solo las respuestas que son un sí o un no claro, para mostrar tilde verde o cruz roja
   * junto al texto. Las categorías («Brazo o pierna») y los resultados («No respira») van sin marcar.
   */
  answer?: 'yes' | 'no';
}

export interface GuideNode {
  title: LG;
  steps: Step[];
  /** Botones para llamar (en zona agreste se suma «Pedir ayuda» (Mi ubicación) para dar las coordenadas). */
  calls?: CallKey[];
  /** Herramienta que se muestra después de los pasos (hoy: el metrónomo de compresiones de la RCP). */
  tool?: 'cprMetronome';
  question?: LG;
  options?: Option[];
}

export interface Topic {
  id: string;
  title: LG;
  /** Para encontrarlo buscando ("yarará", "infarto"…). */
  keywords: LG;
  start: string;
  nodes: Record<string, GuideNode>;
}

/** Números de cada país (los que no existen allí no se muestran: Uruguay atiende todo por el 911). */
export const CALLS: Record<Country, Partial<Record<CallKey, string>>> = {
  AR: { emergency: '911', same: '107', fire: '100', poison: '0800-333-0160', poisonKids: '0800-444-8694', burns: '011 4923-4082' },
  CL: { emergency: '133', same: '131', fire: '132', poison: '+56 2 2635 3800' },
  UY: { emergency: '911', fire: '104', poison: '1722' },
  // Bolivia: sin lista oficial (ver emergency/national.ts); sin centro toxicológico nacional ni teléfono de los de RETOXBOL (relevado el 2026-12-04).
  BO: { emergency: '110', same: '118', fire: '119' },
  // Perú: el SAMU (106) no llega a todas las regiones.
  PE: { emergency: '105', same: '106', fire: '116', poison: '+51 1 328 7700' },
  // Paraguay: el 911 atiende emergencias y policía; el SEME (141) es la ambulancia del Ministerio de Salud. El CNTox no está en una fuente
  // oficial, pero dos diarios lo dan con el mismo número (ABC Color, 2016; Hoy, 2023, citando al propio CNTox): se carga como sin confirmar,
  // igual que el 118 de Bolivia (ver emergency/national.ts).
  PY: { emergency: '911', same: '141', fire: '132', poison: '021 220 418' },
  // Brasil: 190 Policía Militar, 192 SAMU (ambulancia), 193 Bomberos; Disque-Intoxicação de la Anvisa (lista de la Anatel, 2026-11-19).
  BR: { emergency: '190', same: '192', fire: '193', poison: '0800 722 6001' },
};

/**
 * Nombre del centro toxicológico de cada país, para el texto de la guía. Va con el artículo que pide la frase
 * («Llamá al {poison}», «Call {poison}», «Ligue para {poison}»): en español sin «el» (el «al» ya lo trae), en inglés y portugués con él.
 */
const POISON_NAME: Record<Country, LG> = {
  AR: { es: 'Centro Nacional de Intoxicaciones', en: 'the National Poison Center', pt: 'o Centro Nacional de Intoxicações' },
  CL: { es: 'CITUC (centro toxicológico)', en: 'CITUC (poison center)', pt: 'o CITUC (centro toxicológico)' },
  UY: { es: 'CIAT (centro toxicológico)', en: 'CIAT (poison center)', pt: 'o CIAT (centro toxicológico)' },
  // Bolivia no tiene centro nacional: la Red de Toxicología (RETOXBOL) tiene centros solo en Santa Cruz (Hospital Japonés), Cochabamba (Viedma y
  // Hospital del Niño) y Sucre (Santa Bárbara), sin teléfono publicado (Archivos Bolivianos de Medicina 42(110); OPS, 2025-08-20).
  BO: {
    es: 'hospital más cercano (hay centros toxicológicos en Santa Cruz, Cochabamba y Sucre)',
    en: 'the nearest hospital (there are poison centers in Santa Cruz, Cochabamba and Sucre)',
    pt: 'o hospital mais próximo (há centros toxicológicos em Santa Cruz, Cochabamba e Sucre)',
  },
  PE: { es: 'CICOTOX (centro toxicológico de la Universidad de San Marcos)', en: 'CICOTOX (San Marcos University poison center)', pt: 'o CICOTOX (centro toxicológico da Universidade de San Marcos)' },
  PY: { es: 'Centro Nacional de Toxicología (CNTox, Ministerio de Salud)', en: 'the National Toxicology Center (CNTox, Ministry of Health)', pt: 'o Centro Nacional de Toxicologia (CNTox, Ministério da Saúde)' },
  BR: { es: 'Disque-Intoxicación (Anvisa, red de centros de información toxicológica)', en: 'Disque-Intoxicação (Anvisa, network of poison information centers)', pt: 'o Disque-Intoxicação (Anvisa, rede de centros de informação toxicológica)' },
};

/**
 * Serpientes peligrosas de cada país, para la guía de mordeduras ({snakes}). Antes decía «En Argentina…» para todos.
 * - AR: Guía de ofidismo del Ministerio de Salud de la Nación (2014).
 * - UY: MSP, «Recomendaciones del MSP por caso de mordedura de ofidio» (2018-02-09): crucera y yara son las únicas con casos.
 * - BR: Ministério da Saúde, «Acidentes ofídicos» (gov.br, leído el 2026-12-04).
 * - PE: MINSA, Norma Técnica sobre prevención y tratamiento de accidentes por animales ponzoñosos (dge.gob.pe), y Meza 2022 para las corales.
 * - PY: sin guía del MSPBS; los géneros son los de la guía argentina para la región y los nombres guaraníes, de ABC Color (2024-05-09, herpetólogo P. Cacciali).
 * - BO: sin guía oficial leída; los géneros son los de los países vecinos (sin nombres locales, que no se pudieron confirmar).
 * - CL: no hay serpientes de importancia médica; la culebra de cola larga (Philodryas chamissonis) tiene casos de envenenamiento local
 *   (Toxins 2019, 11(12):697).
 */
const SNAKES: Record<Country, LG> = {
  AR: {
    es: 'En Argentina las peligrosas son la yarará, la cascabel y la coral.',
    en: 'In Argentina the dangerous ones are the pit vipers (yarará), rattlesnake and coral snake.',
    pt: 'Na Argentina, as perigosas são as jararacas (yarará), a cascavel e a coral.',
  },
  CL: {
    es: 'En Chile no hay serpientes peligrosas para la vida; la culebra de cola larga puede dar dolor e hinchazón fuertes.',
    en: 'Chile has no life-threatening snakes; the long-tailed snake can cause strong pain and swelling.',
    pt: 'No Chile não há cobras que ameacem a vida; a culebra-de-cauda-longa pode causar dor e inchaço fortes.',
  },
  UY: {
    es: 'En Uruguay las peligrosas son la crucera y la yara, la cascabel y la coral.',
    en: 'In Uruguay the dangerous ones are the crucera and yara pit vipers, the rattlesnake and the coral snake.',
    pt: 'No Uruguai, as perigosas são a cruzeira e a jararaca (yara), a cascavel e a coral.',
  },
  BO: {
    es: 'En Bolivia las peligrosas son las yararás (Bothrops), la cascabel, la coral y, en la selva, la cascabel muda (Lachesis).',
    en: 'In Bolivia the dangerous ones are the lanceheads (Bothrops), rattlesnake, coral snake and, in the jungle, the bushmaster (Lachesis).',
    pt: 'Na Bolívia, as perigosas são as jararacas (Bothrops), a cascavel, a coral e, na selva, a surucucu (Lachesis).',
  },
  PE: {
    es: 'En Perú las peligrosas son los jergones (Bothrops), la shushupe, la cascabel y la coral.',
    en: 'In Peru the dangerous ones are the lanceheads (jergón), the bushmaster (shushupe), rattlesnake and coral snake.',
    pt: 'No Peru, as perigosas são as jararacas (jergón), a surucucu (shushupe), a cascavel e a coral.',
  },
  PY: {
    es: 'En Paraguay las peligrosas son la yarará, la cascabel (mboi chini) y la coral (mbói chumbé).',
    en: 'In Paraguay the dangerous ones are the pit vipers (yarará), rattlesnake (mboi chini) and coral snake (mbói chumbé).',
    pt: 'No Paraguai, as perigosas são as jararacas (yarará), a cascavel (mboi chini) e a coral (mbói chumbé).',
  },
  BR: {
    es: 'En Brasil las peligrosas son las yararás (jararaca, urutu, jararacuçu), la cascabel, la surucucú y la coral.',
    en: 'In Brazil the dangerous ones are the lanceheads (jararaca, urutu, jararacuçu), rattlesnake, bushmaster (surucucu) and coral snake.',
    pt: 'No Brasil, as perigosas são as jararacas (jararaca, urutu, jararacuçu), a cascavel, a surucucu e a coral-verdadeira.',
  },
};

/**
 * Dónde se consigue el antiveneno en cada país ({antivenom}); vacío donde no hace falta o no hay dato.
 * - AR: INPB-ANLIS «Malbrán» lo produce y Salud lo reparte a los centros antiponzoñosos (guía de ofidismo, 2014).
 * - UY: tratamiento hospitalario con el asesoramiento del CIAT, al que se notifica (MSP, 2018).
 * - BR: lo da el SUS en las unidades de referencia, «Pontos Estratégicos de Antiveneno» (Ministério da Saúde, gov.br).
 * - PE: lo produce el INS, con reparto irregular en las regiones (OPS, 2026-12-01).
 * - PY: no se produce en el país; llegan lotes por cooperación y se atiende en el Instituto de Medicina Tropical (Hoy, 2023-10-18).
 * - BO: lo produce el INLASA para el programa nacional (OPS, 2026-04-10); no se sabe qué hospitales lo tienen.
 * - CL: no aplica.
 */
const ANTIVENOM: Record<Country, LG> = {
  AR: {
    es: 'Lo tienen los hospitales que son centros antiponzoñosos.',
    en: 'Hospitals that are designated antivenom centers have it.',
    pt: 'Os hospitais que são centros antipeçonhentos o têm.',
  },
  CL: { es: '', en: '', pt: '' },
  UY: {
    es: 'Lo dan en el hospital, con el asesoramiento del CIAT.',
    en: 'It is given in hospital, advised by the CIAT.',
    pt: 'É aplicado no hospital, com orientação do CIAT.',
  },
  BO: {
    es: 'No todos los hospitales lo tienen: preguntá antes de viajar lejos.',
    en: 'Not every hospital has it: ask before travelling far.',
    pt: 'Nem todo hospital o tem: pergunte antes de viajar longe.',
  },
  PE: {
    es: 'No todos los hospitales lo tienen: preguntá antes de viajar lejos.',
    en: 'Not every hospital has it: ask before travelling far.',
    pt: 'Nem todo hospital o tem: pergunte antes de viajar longe.',
  },
  PY: {
    es: 'Hay poco en el país: en Asunción lo atienden en el Instituto de Medicina Tropical.',
    en: 'Supply is scarce: in Asunción it is treated at the Institute of Tropical Medicine.',
    pt: 'Há pouco no país: em Assunção é atendido no Instituto de Medicina Tropical.',
  },
  BR: {
    es: 'Lo da el SUS en los hospitales de referencia (Pontos Estratégicos de Antiveneno).',
    en: 'The SUS provides it at reference hospitals (Pontos Estratégicos de Antiveneno).',
    pt: 'O SUS o fornece nas unidades de referência (Pontos Estratégicos de Antiveneno).',
  },
};

/**
 * Los teléfonos del país para los avisos fuera de las guías (plantas, hongos, fauna, fuego, cianobacterias): antes tenían los de Argentina
 * fijos (0800-333-0160, 107, 100, 911) y los veía gente de cualquier país (docs/investigaciones/cobertura-por-pais.md, punto 0.3).
 * - `poison`: el número del centro toxicológico, si el país tiene uno cargado (Bolivia no tiene);
 * - `help`: la frase para «llamá al …»: el centro toxicológico con su número y la ambulancia, o solo ambulancia y emergencias si no hay centro.
 */
export function countryHelp(country: Country, lang: GuideLang) {
  const calls = CALLS[country];
  const emergency = calls.emergency ?? '911';
  const ambulance = calls.same ?? emergency;
  const or = lang === 'es' ? 'o al' : lang === 'pt' ? 'ou' : 'or';
  const medical = ambulance === emergency ? ambulance : `${ambulance} ${or} ${emergency}`;
  const poisonName = POISON_NAME[country][lang];
  const poison = calls.poison;
  return {
    emergency,
    ambulance,
    fire: calls.fire ?? emergency,
    medical,
    poison,
    poisonName,
    help: poison ? `${poisonName} (${poison}) ${or} ${ambulance}` : medical,
  };
}

/** «0800-333-0160» → «tel:08003330160». */
export const telOf = (number: string): string => `tel:${number.replace(/[^\d+]/g, '')}`;

/**
 * Completa el texto de la guía con los números del país: {same} (ambulancia),
 * {emergency}, {fire}, {medical} ("107 o al 911", o uno solo si es el mismo) y
 * {poison} (nombre del centro toxicológico), {snakes} (las serpientes peligrosas del país) y {antivenom} (dónde se consigue
 * el antiveneno; puede quedar vacío, por eso se limpian los espacios que sobran).
 */
export function fillGuideText(text: string, country: Country, lang: GuideLang): string {
  const calls = CALLS[country];
  const emergency = calls.emergency ?? '911';
  const same = calls.same ?? emergency;
  const medical = same === emergency ? same : `${same} ${lang === 'es' ? 'o al' : lang === 'pt' ? 'ou' : 'or'} ${emergency}`;
  return text
    .replaceAll('{medical}', medical)
    .replaceAll('{same}', same)
    .replaceAll('{emergency}', emergency)
    .replaceAll('{fire}', calls.fire ?? emergency)
    .replaceAll('{poison}', POISON_NAME[country][lang])
    .replaceAll('{snakes}', SNAKES[country][lang])
    .replaceAll('{antivenom}', ANTIVENOM[country][lang])
    .trim();
}
