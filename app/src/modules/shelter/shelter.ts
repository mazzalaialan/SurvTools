/**
 * Sección Refugios (pedido del dueño, 2026-12-01): cómo armar un refugio con un tarp o lona, en la nieve y con lo que hay (hojarasca,
 * ramas, el auto), cómo elegir el lugar y aislarse del suelo. Los datos van dentro de la app (`shelter-AR.json`, pesa poco y tiene
 * que estar siempre, sin conexión); los arma `tools/shelter-data/build.mjs` desde la investigación en `~/vikarg-fishing-work/refugios/`.
 * Cada texto trae su confianza y sus fuentes, como Fuego. Los refugios con un autor conocido (por ejemplo el JJ Shelter 2) lo muestran
 * como agradecimiento (decisión del dueño).
 */
import type { Confidence, FireSource, Item } from '@/modules/fire/fire';

export type { Confidence, Item };
export type ShelterSource = FireSource;

export type Level = 'baja' | 'media' | 'alta';
export type ShelterKind = 'tarp' | 'snow' | 'other';

/** Quien creó o difundió un refugio: se le agradece con su nombre y el enlace a la publicación original. */
export interface Author {
  id: string;
  name: string;
  url?: string;
  thanks: string;
  conf: Confidence;
  src: string[];
}

export interface Shelter {
  /** Coincide con el dibujo (`ShelterFigure`). */
  id: string;
  name: string;
  aka?: string;
  /** Id de `authors`, si tiene un autor conocido. */
  author?: string;
  use: string;
  cons?: string;
  /** Tamaño mínimo del tarp (solo los de tarp). */
  tarp?: string;
  needs?: string[];
  /** 1 (fácil) a 3. */
  difficulty: number;
  protection: { wind: Level; rain: Level; warmth: Level };
  /** Tiempo aproximado de armado (sobre todo en nieve). */
  time?: string;
  steps: string[];
  conf: Confidence;
  src: string[];
}

export interface ShelterData {
  generatedAt: string;
  sources: ShelterSource[];
  notice: string;
  authors: Author[];
  before: Item[];
  place: Item[];
  insulation: Item[];
  tarpBasics: { choose: Item[]; pitch: Item[]; ridgeline: Item[]; stakes: Item[]; knots: { knot: string; use: string }[] };
  tarp: Shelter[];
  snowSafety: Item[];
  snow: Shelter[];
  other: Shelter[];
  leaveNoTrace: Item[];
}

export const KINDS: ShelterKind[] = ['tarp', 'snow', 'other'];

/** Los refugios de un grupo. */
export const sheltersOf = (d: ShelterData, kind: ShelterKind): Shelter[] => d[kind];

/** Los refugios de cada autor (para la pantalla de agradecimientos). */
export function byAuthor(d: ShelterData): { author: Author; shelters: { kind: ShelterKind; shelter: Shelter }[] }[] {
  return d.authors.map((author) => ({
    author,
    shelters: KINDS.flatMap((kind) => d[kind].filter((s) => s.author === author.id).map((shelter) => ({ kind, shelter }))),
  }));
}
