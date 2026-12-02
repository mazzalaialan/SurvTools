/**
 * Plagas y enfermedades de la huerta, con control agroecológico solamente (decisión del dueño, 2026-12-02: sin
 * agroquímicos de síntesis). Los datos salen de la investigación de `tools/garden-data/plagas-investigacion.json` (con
 * fuente, licencia y fecha de cada dato), condensada en `pests.json` (español e inglés). Se cargan bajo demanda.
 */
import { COMMERCIAL_BUILD } from '@/modules/navigation/sources';

export interface Bi {
  es: string;
  en: string;
}

export type PestKind = 'insect' | 'mite' | 'fungus' | 'bacteria' | 'virus' | 'mollusc' | 'nematode' | 'vertebrate' | 'other';

export interface Pest {
  name: Bi;
  sci: string;
  kind: PestKind;
  look: Bi;
  when: Bi;
  crops: string[];
  prevent: Bi[];
  control: Bi[];
  remedies: string[];
  /** De denuncia obligatoria al SENASA. */
  senasa: boolean;
  confidence: 'high' | 'medium' | 'low';
  src: string[];
  /** Campos que no tienen fuente todavía (se muestran con «sin confirmar»). */
  unsourced?: ('look' | 'when' | 'crops' | 'prevent' | 'control')[];
}

export interface Remedy {
  name: Bi;
  for: string[];
  ingredients: Bi[];
  prep: Bi;
  apply: Bi;
  care: Bi | null;
  /** Último recurso (caldos con cobre o con cal y azufre): el aviso va arriba, a la vista. */
  lastResort?: boolean;
  confidence: 'high' | 'medium' | 'low';
  src: string[];
}

export interface PestData {
  /** `nc`: licencia no comercial (se apaga en una copia paga). */
  sources: { id: string; name: string; url: string; license: string; date: string; nc?: boolean }[];
  pests: Record<string, Pest>;
  remedies: Record<string, Remedy>;
  /** Por cultivo, las plagas más comunes en orden de importancia. */
  byCrop: Record<string, string[]>;
}

let cache: Promise<PestData> | null = null;

export function loadPests(): Promise<PestData> {
  cache ??= import('./pests.json').then((m) => (COMMERCIAL_BUILD ? forCommercial(m.default as unknown as PestData) : (m.default as unknown as PestData)));
  return cache;
}

/** Copia paga: fuera las fuentes no comerciales y lo que se apoya solo en ellas; las citas se sacan de cada entrada. */
export function forCommercial(d: PestData): PestData {
  const nc = new Set(d.sources.filter((s) => s.nc).map((s) => s.id));
  if (!nc.size) return d;
  const onlyNc = (src: string[]) => src.length > 0 && src.every((s) => nc.has(s));
  const keep = <T extends { src: string[] }>(rec: Record<string, T>) =>
    Object.fromEntries(Object.entries(rec).filter(([, v]) => !onlyNc(v.src)).map(([k, v]) => [k, { ...v, src: v.src.filter((s) => !nc.has(s)) }]));
  const pests = keep(d.pests);
  const remedies = keep(d.remedies);
  // Las referencias a lo que salió también se limpian.
  for (const p of Object.values(pests)) p.remedies = p.remedies.filter((r) => remedies[r]);
  for (const r of Object.values(remedies)) r.for = r.for.filter((p) => pests[p]);
  const byCrop = Object.fromEntries(Object.entries(d.byCrop).map(([c, l]) => [c, l.filter((p) => pests[p])]));
  return { sources: d.sources.filter((s) => !nc.has(s.id)), pests, remedies, byCrop };
}

export const bi = (b: Bi, lang: string) => (lang.startsWith('en') ? b.en : b.es);

/** Las plagas de un cultivo: las de su lista y, después, las demás que lo nombran. */
export function pestsOfCrop(d: PestData, cropId: string): string[] {
  const first = (d.byCrop[cropId] ?? []).filter((id) => d.pests[id]);
  const rest = Object.entries(d.pests)
    .filter(([id, p]) => !first.includes(id) && p.crops.includes(cropId))
    .map(([id]) => id);
  return [...first, ...rest];
}

/** Búsqueda sin tildes por nombre común, científico o cultivo. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
