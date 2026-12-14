import type { Leg } from './search';
import type { LaneInfo } from './graph';

/**
 * Guiado al manejar (punto 24, voz y radares): de los tramos de una ruta (search.ts) salen las maniobras que se dicen en voz alta, y de la
 * distancia que falta, cuándo decirlas. Sin React ni el grafo: lo usa DriveGuide.tsx en la pantalla.
 */

export type TurnKind = 'straight' | 'slightLeft' | 'slightRight' | 'left' | 'right' | 'sharpLeft' | 'sharpRight' | 'uturn' | 'keepLeft' | 'keepRight' | 'roundabout';

/** Un carril, de izquierda a derecha: sus flechas (`turn:lanes` de OSM: through, left, slight_right…; vacío si no se sabe) y si sirve para la maniobra. */
export interface Lane {
  turns: string[];
  good: boolean;
}

export interface Step {
  /** Metros desde la partida. */
  at: number;
  kind: TurnKind;
  /** Calle a la que entra ('' si no tiene nombre); en una bifurcación o una rotonda, el cartel de la rama si lo tiene. */
  name: string;
  /** En una rotonda, la salida (1 la primera). */
  exit?: number;
  /** Carriles al llegar, si OSM los tiene y no sirven todos. */
  lanes?: Lane[];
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
  const named = (i: number) => legs.slice(i).find((x) => x.name)?.name ?? '';
  for (let i = 1; i < legs.length; i++) {
    const l = legs[i]!;
    // Rotonda: un solo paso al entrar, con la salida y la calle (o el cartel) de después; los tramos de adentro y la salida no se dicen.
    if (l.round) {
      if (!l.exit) continue;
      let j = i;
      while (legs[j]?.round) j++;
      const after = legs[j];
      cur = after ? after.name || named(j) : cur;
      out.push({ at: l.at, kind: 'roundabout', exit: l.exit, name: after?.sign || cur });
      i = j;
      continue;
    }
    const big = Math.abs(l.turn) >= TURN_DEG;
    let say = l.name ? (!sameRoad(l.name, cur) && l.name !== cur) || big : big;
    let kind = kindOf(l.turn);
    let name = l.name;
    // Bifurcación: «mantenete a la derecha». Se avisa si cambia el camino, si las dos ramas son caminos (Panamericana y Ramal Pilar) o si
    // se toma una bajada sin nombre (va con el cartel o con la calle a la que lleva).
    if (l.fork && !big && (say || l.forkMajor || (l.link && !l.name))) {
      say = true;
      kind = l.fork < 0 ? 'keepLeft' : 'keepRight';
      if (!name) name = l.sign || named(i);
      else if (l.sign) name = l.sign;
    }
    // Comienzo de una rama con cartel y carriles con destino («Paseo del Bajo|La Plata|La Plata»): se avisa por qué carriles seguir
    // aunque no haya giro ni cambio de nombre.
    const byDest = !say && l.sign && l.lanes?.dest ? pickLanes(l.lanes, 'straight', [l.sign, l.name, named(i)]) : undefined;
    if (byDest) {
      say = true;
      kind = byDest.at(-1)!.good && !byDest[0]!.good ? 'keepRight' : byDest[0]!.good && !byDest.at(-1)!.good ? 'keepLeft' : 'straight';
      name = l.sign!;
    }
    if (say) {
      const st: Step = { at: l.at, kind, name };
      const lanes = byDest ?? (l.lanes && pickLanes(l.lanes, kind, [name, l.name, named(i), l.sign ?? '']));
      if (lanes) st.lanes = lanes;
      out.push(st);
    }
    if (l.name || big) cur = l.name;
    else if (say && kind.startsWith('keep')) cur = named(i);
  }
  // Un cambio de nombre al pasar por un pueblo que a menos de 300 m vuelve al mismo camino («Pedro Molina» y de nuevo «Ruta Provincial 60»).
  const soft = (k: TurnKind) => k === 'straight' || k.startsWith('slight');
  // Después de «mantenete a la derecha hacia 9 de Julio», no se repite «seguí por 9 de Julio» al terminar la bajada.
  const keepNext = (i: number) => {
    const st = out[i]!, prev = out[i - 1];
    // Dos «mantenete» seguidos hacia lo mismo (la bajada que se abre en dos tramos cortos): queda el primero.
    if (prev?.kind === st.kind && st.at - prev.at < 300 && words(prev.name).some((w) => words(st.name).includes(w))) return false;
    return !(prev?.kind.startsWith('keep') && soft(st.kind) && st.at - prev.at < 3000 && (sameRoad(st.name, prev.name) || st.name === prev.name || words(prev.name).some((w) => words(st.name).includes(w))));
  };
  return out.filter((st, i) => {
    if (!keepNext(i)) return false;
    if (!soft(st.kind)) return true;
    const before = out[i - 1]?.name ?? legs[0]?.name ?? '', next = out[i + 1], prev = out[i - 1];
    const blip = (a: Step, b: Step | undefined, name: string) => !!b && soft(a.kind) && soft(b.kind) && b.at - a.at < 300 && (b.name === name || sameRoad(b.name, name));
    return !blip(st, next, before) && !(prev && blip(prev, st, out[i - 2]?.name ?? legs[0]?.name ?? ''));
  });
}

const STOP_WORDS = new Set(['autopista', 'avenida', 'acceso', 'ruta', 'nacional', 'provincial', 'ramal', 'general', 'presidente']);
/** Palabras que sirven para comparar un cartel con una calle («Au La Plata - Buenas Aires» y «Autopista Buenos Aires - La Plata»: plata). */
function words(s: string): string[] {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
}

/** Para qué lado va una flecha de carril: -1 izquierda, 1 derecha, 0 derecho (o sin flecha), 2 vuelta en U. */
function laneSide(tok: string): number {
  return tok === 'reverse' ? 2 : tok.includes('left') ? -1 : tok.includes('right') ? 1 : 0;
}

/**
 * Los carriles que sirven para la maniobra: los que tienen en el destino de carril (`destination:lanes`) una palabra de la calle o el
 * cartel adonde va la ruta; si no, los que tienen una flecha para ese lado. En una bifurcación, si ningún carril tiene flecha para el lado
 * de la rama, sirven los que siguen derecho (la otra rama es la que dobla). Sin datos, o si sirven todos o ninguno, nada.
 */
export function pickLanes(info: LaneInfo, kind: TurnKind, targets: string[]): Lane[] | undefined {
  const turns = info.turn ? info.turn.split('|').map((x) => x.split(';')) : [];
  const dest = info.dest ? info.dest.split('|') : [];
  const n = turns.length || dest.length;
  if (n < 2 || (turns.length && dest.length && turns.length !== dest.length)) return undefined;
  const lanes = (good: boolean[]) => (good.some(Boolean) && !good.every(Boolean) ? good.map((g, i) => ({ turns: turns[i] ?? [], good: g })) : undefined);
  const want = new Set(targets.flatMap(words));
  const byDest = dest.length && want.size ? lanes(dest.map((d) => words(d).some((w) => want.has(w)))) : undefined;
  if (byDest || !turns.length) return byDest;
  const sides = turns.map((l) => l.map(laneSide));
  let side = kind === 'straight' ? 0 : kind === 'uturn' ? 2 : kind.toLowerCase().includes('left') ? -1 : kind.toLowerCase().includes('right') ? 1 : NaN;
  if (kind.startsWith('keep') && !sides.some((l) => l.includes(side))) side = 0;
  return lanes(sides.map((l) => l.includes(side)));
}

/** Los carriles buenos, para decirlos: de la derecha, de la izquierda o del medio, y cuántos. */
export function laneHint(lanes: Lane[]): { where: 'left' | 'right' | 'middle'; count: number } {
  const count = lanes.filter((l) => l.good).length;
  return { where: lanes[0]!.good ? 'left' : lanes.at(-1)!.good ? 'right' : 'middle', count };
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
