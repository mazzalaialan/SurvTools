import type { Leg } from './search';

/**
 * Guiado al manejar (punto 24, voz y radares): de los tramos de una ruta (search.ts) salen las maniobras que se dicen en voz alta, y de la
 * distancia que falta, cuándo decirlas. Sin React ni el grafo: lo usa DriveGuide.tsx en la pantalla.
 */

export type TurnKind = 'straight' | 'slightLeft' | 'slightRight' | 'left' | 'right' | 'sharpLeft' | 'sharpRight' | 'uturn';

export interface Step {
  /** Metros desde la partida. */
  at: number;
  kind: TurnKind;
  /** Calle a la que entra ('' si no tiene nombre). */
  name: string;
}

/** Un giro de por lo menos esto se avisa aunque la calle siga con el mismo nombre (o no tenga). */
const TURN_DEG = 60;

export function kindOf(turn: number): TurnKind {
  const a = Math.abs(turn), side = turn < 0 ? 'Left' : 'Right';
  if (a < 20) return 'straight';
  if (a < 45) return `slight${side}`;
  if (a < 135) return side === 'Left' ? 'left' : 'right';
  if (a < 170) return `sharp${side}`;
  return 'uturn';
}

/** Números de ruta de un nombre: «RN8;RN93» → N8, N93; «Autopista Ruta Nacional 8» → N8; «Ruta Provincial 60» → P60. */
function refsOf(name: string): string[] {
  const out = [...name.matchAll(/\bR([NP]) ?(\d+[A-Z]?)\b/g)].map((m) => m[1]! + m[2]!);
  for (const m of name.matchAll(/\bRuta (Nacional|Provincial) (\d+[A-Z]?)\b/gi)) out.push(m[1]![0]!.toUpperCase() + m[2]!.toUpperCase());
  return out;
}

/**
 * Dos nombres de OSM para el mismo camino, para no decir «seguí por» cada vez que cambia la forma de cargarlo: comparten número de ruta
 * («RN8» y «Ruta Nacional 8», «Ruta Nacional 7 Libertador General San Martín») o terminan con la misma palabra («Avenida J. J. Urquiza» y «Avenida Justo José de Urquiza», «Bulevar Ovidio Lagos» y «Avenida Ovidio Lagos»).
 */
export function sameRoad(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ra = refsOf(a), rb = refsOf(b);
  if (ra.length && rb.length) return ra.some((r) => rb.includes(r));
  const last = (s: string) => s.split(' ').pop()!.toLowerCase();
  return last(a).length >= 4 && last(a) === last(b);
}

/**
 * Las maniobras: donde cambia el camino (no solo la forma de escribir su nombre, sameRoad) o donde dobla fuerte. Un tramo sin nombre con poco giro (una bajada de autopista, un
 * cruce) no se anuncia: se avisa recién al entrar en la calle con nombre.
 * shortcut: el giro de una maniobra es el del último tramo, no la suma de los tramos sin nombre de antes; si en una bajada larga se dice mal
 * el lado, sumar los giros de esos tramos.
 */
export function stepsOf(legs: Leg[]): Step[] {
  const out: Step[] = [];
  let cur = legs[0]?.name ?? '';
  for (const l of legs.slice(1)) {
    const big = Math.abs(l.turn) >= TURN_DEG;
    if (l.name ? (!sameRoad(l.name, cur) && l.name !== cur) || big : big) out.push({ at: l.at, kind: kindOf(l.turn), name: l.name });
    if (l.name || big) cur = l.name;
  }
  // Un cambio de nombre al pasar por un pueblo que a menos de 300 m vuelve al mismo camino («Pedro Molina» y de nuevo «Ruta Provincial 60»).
  const soft = (k: TurnKind) => k === 'straight' || k.startsWith('slight');
  return out.filter((st, i) => {
    const before = out[i - 1]?.name ?? legs[0]?.name ?? '', next = out[i + 1], prev = out[i - 1];
    const blip = (a: Step, b: Step | undefined, name: string) => !!b && soft(a.kind) && soft(b.kind) && b.at - a.at < 300 && (b.name === name || sameRoad(b.name, name));
    return !blip(st, next, before) && !(prev && blip(prev, st, out[i - 2]?.name ?? legs[0]?.name ?? ''));
  });
}

/** Cuándo se dice una maniobra: lejos (hasta 600 m), cerca (150 m) y en el momento (30 m). */
export type Stage = 'now' | 'near' | 'far';
const STAGES: [Stage, number][] = [
  ['now', 30],
  ['near', 150],
  ['far', 600],
];

/** La etapa que corresponde a la distancia que falta (null si todavía está lejos). */
export function stageFor(dist: number): Stage | null {
  return STAGES.find(([, m]) => dist <= m)?.[0] ?? null;
}

/** Las etapas iguales o más lejanas que esta (al decir una, las anteriores ya no se dicen). */
export function stagesFrom(stage: Stage): Stage[] {
  return STAGES.slice(STAGES.findIndex(([s]) => s === stage)).map(([s]) => s);
}

/** La máxima del tramo donde está `along` (0 sin dato). */
export function maxAt(legs: Leg[], along: number): number {
  let max = 0;
  for (const l of legs) {
    if (l.at > along) break;
    max = l.max;
  }
  return max;
}

/** Metros para decir en voz alta: redondeados a 10 m de cerca, a 50 m hasta 1 km y a 100 m después. */
export function roundForSpeech(m: number): number {
  const step = m < 200 ? 10 : m < 1000 ? 50 : 100;
  return Math.max(step, Math.round(m / step) * step);
}
