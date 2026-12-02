/**
 * Sección Refugios (pedido del dueño, 2026-12-01): cómo armar un refugio con un tarp o lona, en la nieve y con lo que hay (hojarasca,
 * ramas, el auto), cómo elegir el lugar y aislarse del suelo. Los datos van dentro de la app (`shelter-AR.json`, pesa poco y tiene
 * que estar siempre, sin conexión); los arma `tools/shelter-data/build.mjs` desde la investigación en `~/vikarg-fishing-work/refugios/`.
 * Cada texto trae su confianza y sus fuentes, como Fuego. Los refugios con un autor conocido (por ejemplo el JJ Shelter 2) lo muestran
 * como agradecimiento dentro de su ficha, con los créditos de quien lo reunió o dibujó (decisión del dueño: sin pantalla aparte).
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
  /** Id de `authors`, si tiene un autor conocido (se le agradece en la ficha). */
  author?: string;
  /** Otros a quienes se acredita (quien reunió o dibujó el armado), ids de `authors`. */
  credits?: string[];
  /** Nudos que usa (ids de Cabuyería), con enlace a cada uno: los que nombran los pasos y los que hacen falta (cumbrera, vientos). */
  knotIds?: string[];
  /** Enlace a la publicación original de este refugio (por ejemplo el video de JJ), si la hay: va en el agradecimiento. */
  original?: string;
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

export type Terrain = 'snow' | 'ground' | 'rock' | 'other';

/** Un anclaje para fijar el refugio contra el viento (no para personas). `see`: el anclaje de Cabuyería que lo amplía. */
export interface ShelterAnchor {
  id: string;
  name: string;
  use: string;
  /** Cuándo no sirve. */
  not?: string;
  steps?: string[];
  knots?: string[];
  see?: string;
  /** Dibujo propio (`AnchorFigure`). */
  figure?: string;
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
  /** Anclajes para el refugio (decisión del dueño, 2026-12-02): la seguridad arriba, el ángulo de la estaca y los anclajes por terreno. */
  anchors: { safety: Item[]; angle: Item; terrains: { id: Terrain; anchors: ShelterAnchor[] }[] };
}

export const KINDS: ShelterKind[] = ['tarp', 'snow', 'other'];

/** Los refugios de un grupo. */
export const sheltersOf = (d: ShelterData, kind: ShelterKind): Shelter[] => d[kind];
