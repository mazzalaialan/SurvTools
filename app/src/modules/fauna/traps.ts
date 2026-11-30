/**
 * Trampas de supervivencia, dentro de Fauna (decisión del dueño, 2026-11-30: junto a la caza autorizada; misma aclaración que la pesca de
 * supervivencia: solo en una emergencia real, hoy está prohibido). Pasos numerados y dibujo propio por trampa (`TrapFigure`), revisados
 * por `vikarg-critico-dibujos`. Los datos van dentro de la app (`traps-AR.json`, lo arma `tools/traps-data/build.mjs` desde la
 * investigación en `~/vikarg-fishing-work/trampas/`); cada texto trae su confianza y sus fuentes, como en Fuego.
 */
import type { Confidence, FireSource, Item } from '@/modules/fire/fire';

export type { Confidence, Item };
export type TrapSource = FireSource;

export interface Trap {
  /** Coincide con el dibujo (`TrapFigure`). */
  id: string;
  name: string;
  aka?: string;
  /** Qué tipo de trampa es: lazo, de caída (peso), de foso, de pesca, etc. */
  kind: 'lazo' | 'peso' | 'foso' | 'jaula' | 'otro';
  /** Para qué animales sirve (texto corto: «roedores y liebres chicas»). */
  target: string;
  /** Ids de especies de Fauna (fauna-AR.json) para las que sirve, si corresponde; solo especies NO protegidas. */
  species?: string[];
  /** Dónde ponerla (sendero, cueva, comedero, agua). */
  where: string;
  /** Qué tan difícil es de armar. */
  difficulty: 'facil' | 'media' | 'dificil';
  parts: string[];
  steps: string[];
  /** Riesgos o cuidados propios de esta trampa (para la persona: dedos, terceros, mascotas). */
  cautions?: string[];
  conf: Confidence;
  src: string[];
  page?: string;
}

export interface TrapsData {
  generatedAt: string;
  sources: TrapSource[];
  /** Aviso fijo: solo en una emergencia real; hoy cazar con trampas es ilegal (y castigado) fuera de lo autorizado. */
  notice: string;
  /** Lo legal: qué dicen las normas (Ley 22.421 de fauna, provinciales), especies protegidas, por qué está prohibido. */
  law: Item[];
  /** Reglas de la emergencia: revisar seguido, desarmar al irse, no a la vista de terceros ni de mascotas, especies protegidas. */
  rules: Item[];
  /** Leer el terreno: rastros, sendas, comederos, bebederos, cuevas; dónde y cómo poner la trampa. */
  signs: Item[];
  /** Cebos (qué sirve y qué no). */
  bait: Item[];
  traps: Trap[];
  /** Al sacar la presa: zoonosis (hantavirus en roedores, triquinosis, hidatidosis, leptospirosis), cómo manipularla, qué no comer. */
  health: Item[];
  /** Animales que se pueden usar en una emergencia en Argentina (comunes, no protegidos) y los que nunca. */
  animals: { ok: Item[]; never: Item[] };
}
