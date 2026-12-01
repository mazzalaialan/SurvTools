/**
 * Dibujos propios de las trampas de supervivencia (decisión del dueño, 2026-11-30: pasos numerados y dibujo propio, como los nudos y
 * Fuego, revisados por `vikarg-critico-dibujos`). Un dibujo por `id` de trampa (`traps-AR.json`); mientras no esté, no se muestra nada.
 * Mismas convenciones que `FireFigure` (viewBox 240×160, `currentColor` y los colores `--fire-*`, legibles en los tres temas, sin texto);
 * reusa sus piezas (palo con borde, suelo, flecha) para que sean la misma familia.
 */
import type { ReactElement, ReactNode } from 'react';
import { Arrow, G, Ground, Stick, T, W } from '../fire/FireFigure';

const INK = 'currentColor';

/** Círculo de detalle ampliado (recorta lo de adentro; el fondo tapa lo que haya debajo). */
function Inset({ id, cx, cy, r, children }: { id: string; cx: number; cy: number; r: number; children: ReactNode }) {
  return (
    <g>
      <clipPath id={`trap-clip-${id}`}>
        <circle cx={0} cy={0} r={r} />
      </clipPath>
      <circle cx={cx} cy={cy} r={r} fill="var(--surface)" />
      <g clipPath={`url(#trap-clip-${id})`} transform={`translate(${cx} ${cy})`}>
        {children}
      </g>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={INK} strokeWidth={2.5} />
    </g>
  );
}

/** Pasto: unas pocas hojas. */
function Tuft({ x, y, h = 9 }: { x: number; y: number; h?: number }) {
  return <path d={`M${x},${y} l-3,-${h} M${x},${y} l0,-${h + 3} M${x},${y} l3,-${h}`} stroke={INK} strokeWidth={1.8} strokeLinecap="round" fill="none" />;
}

/** Lazo de alambre de canto (elipse angosta) con su ojal. */
function Loop({ cx, cy, rx, ry }: { cx: number; cy: number; rx: number; ry: number }) {
  return (
    <g fill="none" stroke={INK} strokeLinecap="round">
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} strokeWidth={2.4} />
      <circle cx={cx} cy={cy - ry} r={3} fill="var(--surface)" strokeWidth={2} />
    </g>
  );
}

function LazoSendero() {
  const y0 = 126;
  return (
    <g>
      <Ground y={y0} />
      <Tuft x={12} y={y0} />
      <Tuft x={24} y={y0} h={7} />
      <Tuft x={150} y={y0} />
      {/* ramas a los lados: embudo hacia el lazo, lo más angosto junto a él */}
      <Stick x1={168} y1={y0 + 1} x2={126} y2={96} w={3.5} />
      <Stick x1={156} y1={y0 + 1} x2={124} y2={106} w={2.6} />
      <Stick x1={60} y1={y0 + 1} x2={98} y2={96} w={3.5} />
      <Stick x1={72} y1={y0 + 1} x2={100} y2={106} w={2.6} />
      {/* estaca gruesa al costado y el alambre atado a su base */}
      <Stick x1={34} y1={y0 + 3} x2={34} y2={84} w={8} />
      <path d="M34,122 Q40,64 96,70 Q106,70 110,66" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
      {/* lazo redondo de 12 a 15 cm, de canto, a una mano del suelo, abierto con dos palitos */}
      <Stick x1={108} y1={y0 + 1} x2={110} y2={100} w={2.4} />
      <Stick x1={122} y1={y0 + 1} x2={114} y2={100} w={2.4} />
      <Loop cx={112} cy={84} rx={8} ry={19} />
      {/* huellas por la senda */}
      <ellipse cx={196} cy={y0 + 9} rx={5} ry={3} fill={INK} fillOpacity={0.5} />
      <ellipse cx={212} cy={y0 + 15} rx={5} ry={3} fill={INK} fillOpacity={0.5} />
      <Arrow x1={226} y1={y0 + 24} x2={196} y2={y0 + 24} />
      {/* detalle: el ojal y el alambre que pasa por él */}
      <Inset id="ls" cx={192} cy={42} r={30}>
        <circle cx={0} cy={-4} r={9} fill="none" stroke={INK} strokeWidth={4} />
        <circle cx={0} cy={-4} r={9} fill="none" stroke={G} strokeWidth={1.6} />
        <path d="M-40,24 Q-18,-6 -1,-4 Q22,-2 18,18 Q14,34 -8,28" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      </Inset>
    </g>
  );
}

function LazoCueva() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* otras bocas tapadas con piedras y ramas */}
      <path d="M8,128 Q16,106 38,106 Q54,108 58,128 Z" fill={G} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <ellipse cx={28} cy={120} rx={9} ry={6} fill={G} stroke={INK} strokeWidth={2.2} />
      <ellipse cx={44} cy={122} rx={8} ry={5} fill={G} stroke={INK} strokeWidth={2.2} />
      <Stick x1={14} y1={y0 + 1} x2={46} y2={110} w={3} />
      {/* montículo de tierra removida con la boca */}
      <path d="M72,128 Q80,84 124,82 Q166,84 174,128 Z" fill={G} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <ellipse cx={124} cy={114} rx={24} ry={15} fill={INK} fillOpacity={0.75} />
      {/* lazo abierto apoyado en el borde de la boca, tocando el suelo, con dos palitos */}
      <Stick x1={94} y1={y0 + 1} x2={98} y2={112} w={2.4} />
      <Stick x1={152} y1={y0 + 1} x2={148} y2={112} w={2.4} />
      <ellipse cx={124} cy={116} rx={30} ry={18} fill="none" stroke={INK} strokeWidth={2.6} />
      <circle cx={154} cy={110} r={3} fill="var(--surface)" stroke={INK} strokeWidth={2} />
      {/* estaca firme junto a la boca y el alambre atado a ella */}
      <Stick x1={196} y1={y0 + 3} x2={196} y2={92} w={8} />
      <path d="M196,124 Q176,132 158,112" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
      <Tuft x={214} y={y0} />
      <Tuft x={64} y={y0} h={7} />
      {/* detalle: lazo y ojal */}
      <Inset id="lc" cx={36} cy={40} r={28}>
        <circle cx={0} cy={0} r={8} fill="none" stroke={INK} strokeWidth={4} />
        <circle cx={0} cy={0} r={8} fill="none" stroke={G} strokeWidth={1.6} />
        <path d="M-40,22 Q-14,-8 0,0 Q22,10 14,28 Q8,38 -10,30" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      </Inset>
    </g>
  );
}

/** Horqueta: palo con una Y arriba. */
function Fork({ x, y0, top }: { x: number; y0: number; top: number }) {
  return (
    <g>
      <Stick x1={x} y1={y0 + 2} x2={x} y2={top + 8} w={5} />
      <Stick x1={x} y1={top + 10} x2={x - 6} y2={top} w={3.2} />
      <Stick x1={x} y1={top + 10} x2={x + 6} y2={top} w={3.2} />
    </g>
  );
}

function Mata({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M-14,0 Q-16,-12 -8,-14 Q-6,-24 4,-20 Q14,-24 14,-10 Q18,-4 14,0 Z"
      fill={G}
      stroke={INK}
      strokeWidth={2.2 / s}
      strokeLinejoin="round"
    />
  );
}

function LazoArrastre() {
  const y0 = 126;
  return (
    <g>
      <Ground y={y0} />
      <line x1={120} y1={8} x2={120} y2={150} stroke={INK} strokeWidth={1.6} strokeDasharray="4 4" opacity={0.7} />
      {/* cuadro 1: dos horquetas, el travesaño apoyado sin trabar y el lazo colgando a la altura de la cabeza */}
      <Mata x={14} y={y0} />
      <Mata x={104} y={y0} />
      <Fork x={26} y0={y0} top={70} />
      <Fork x={94} y0={y0} top={70} />
      <Stick x1={18} y1={74} x2={102} y2={74} w={6} />
      <path d="M60,76 L60,82" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
      <ellipse cx={60} cy={96} rx={7} ry={14} fill="none" stroke={INK} strokeWidth={2.4} />
      <Stick x1={46} y1={y0 + 1} x2={53} y2={100} w={2.4} />
      <Stick x1={74} y1={y0 + 1} x2={67} y2={100} w={2.4} />
      {/* cuadro 2: el travesaño fuera de las horquetas, enredado en las matas, con el lazo cerrado */}
      <Fork x={140} y0={y0} top={70} />
      <Fork x={206} y0={y0} top={70} />
      <Mata x={176} y={y0} s={1.2} />
      <Stick x1={150} y1={y0 - 6} x2={196} y2={y0 - 20} w={6} />
      <path d="M168,118 Q158,128 150,118 Q146,110 154,108" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={152} cy={108} r={3.4} fill="none" stroke={INK} strokeWidth={2} />
      <Arrow x1={226} y1={140} x2={190} y2={140} />
    </g>
  );
}

function Figura4() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      <Tuft x={12} y={y0} />
      {/* piedra plana grande con un borde levantado (el borde alto queda a la izquierda) */}
      <path d="M40,60 L206,112 L212,124 L44,76 Z" fill={G} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <path d="M70,66 l22,6 M120,82 l24,7 M160,95 l16,4" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.6} />
      {/* las tres piezas: vertical, diagonal y palo del cebo, con la muesca y el gancho */}
      <Stick x1={96} y1={y0} x2={96} y2={101} w={5} />
      <Stick x1={64} y1={82} x2={127} y2={117} w={4.4} />
      <Stick x1={38} y1={119} x2={134} y2={119} w={4} />
      <path d="M134,119 L134,112" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      <path d="M134,119 L134,112" stroke={W} strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={34} cy={119} r={4} fill={T} stroke={INK} strokeWidth={2} />
      <Arrow x1={14} y1={144} x2={44} y2={144} />
      {/* detalle: dónde se tocan las tres piezas */}
      <Inset id="f4" cx={192} cy={38} r={32}>
        <path d="M-5,34 L-5,-6 L1,-11 L5,-6 L5,9 L0,9 L0,17 L5,17 L5,34 Z" fill={W} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Stick x1={-28} y1={-30} x2={22} y2={6} w={5} />
        <path d="M-4,-14 L2,-14 L-1,-9 Z" fill={INK} />
        <Stick x1={-30} y1={13} x2={24} y2={13} w={5} />
        <path d="M23,13 L23,3" stroke={INK} strokeWidth={5.6} strokeLinecap="round" />
        <path d="M23,13 L23,3" stroke={W} strokeWidth={2.6} strokeLinecap="round" />
      </Inset>
    </g>
  );
}

function Paiute() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      <Tuft x={12} y={y0} />
      {/* piedra con el borde levantado, apoyada en el palo diagonal */}
      <path d="M44,58 L206,112 L212,124 L48,74 Z" fill={G} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <path d="M80,68 l22,7 M126,84 l24,7 M164,98 l16,4" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.6} />
      <Stick x1={56} y1={78} x2={34} y2={y0 - 1} w={5} />
      {/* palo vertical clavado, el hilo con media vuelta y la traba cruzada */}
      <Stick x1={100} y1={y0 + 1} x2={100} y2={94} w={5} />
      <path d="M34,125 L96,124 Q104,122 104,116" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <Stick x1={91} y1={118} x2={112} y2={118} w={3.4} />
      {/* palo del cebo: contra el borde de la piedra y apoyado en la traba */}
      <Stick x1={134} y1={102} x2={88} y2={120} w={3.4} />
      <circle cx={85} cy={121} r={4} fill={T} stroke={INK} strokeWidth={2} />
      {/* hacia dónde sale volando el diagonal */}
      <Arrow x1={30} y1={104} x2={8} y2={94} />
      {/* detalle: el hilo, la media vuelta, la traba y el palo del cebo */}
      <Inset id="pa" cx={192} cy={38} r={32}>
        <Stick x1={0} y1={34} x2={0} y2={-34} w={8} />
        <Stick x1={-22} y1={8} x2={-2} y2={8} w={5} />
        <path d="M-34,30 Q-14,26 -4,18 Q6,12 4,2 Q0,-6 -6,2" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
        <Stick x1={30} y1={-24} x2={-20} y2={4} w={4} />
        <circle cx={-24} cy={6} r={4.4} fill={T} stroke={INK} strokeWidth={2} />
      </Inset>
    </g>
  );
}

const FIGURES: Record<string, () => ReactElement> = {
  'lazo-sendero': LazoSendero,
  'lazo-cueva': LazoCueva,
  'lazo-arrastre': LazoArrastre,
  'figura-4': Figura4,
  paiute: Paiute,
};

export function TrapFigure({ id, small = false }: { id: string; small?: boolean }) {
  const Fig = FIGURES[id];
  if (!Fig) return null;
  return (
    <svg viewBox="0 0 240 160" className={small ? 'fire-svg fire-svg-small' : 'fire-svg'} role="img" aria-hidden={small} data-testid={`trap-svg-${id}`}>
      <Fig />
    </svg>
  );
}

export const hasTrapFigure = (id: string) => id in FIGURES;
