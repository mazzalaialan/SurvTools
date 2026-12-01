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

/** Alambre: contorno y un trazo claro adentro, para distinguirlo del contorno de los dibujos. */
function Wire({ d, w = 3.6 }: { d: string; w?: number }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={INK} strokeWidth={w} />
      <path d={d} stroke="var(--surface)" strokeWidth={w - 2} />
    </g>
  );
}

/** Ojal del lazo. */
function Eye({ x, y, r = 3.4 }: { x: number; y: number; r?: number }) {
  return <circle cx={x} cy={y} r={r} fill="var(--surface)" stroke={INK} strokeWidth={2.2} />;
}

/** Silueta simple de liebre (solo contorno), mirando a la derecha. */
function Hare({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} fill="none" stroke={INK} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" opacity={0.85}>
      <path d="M-24,0 Q-26,-14 -10,-16 Q4,-20 12,-12 Q18,-16 24,-14 Q28,-12 26,-8 Q28,-4 22,-2 L18,0 Z" />
      <path d="M18,-14 Q16,-30 22,-34 Q26,-28 24,-14" />
      <path d="M-24,0 l-6,0 M-10,0 l0,0" />
    </g>
  );
}

function LazoResorte() {
  const y0 = 126;
  return (
    <g>
      <Ground y={y0} />
      <Tuft x={10} y={y0} />
      <Tuft x={92} y={y0} h={7} />
      <Tuft x={226} y={y0} />
      {/* el arbolito enderezado, como quedaría si saltara (punteado) */}
      <path d="M30,122 Q34,64 46,8" fill="none" stroke={INK} strokeWidth={3} strokeDasharray="5 5" strokeLinecap="round" opacity={0.55} />
      {/* arbolito doblado sobre la senda: arco con tensión, sin ramitas ni hojas */}
      <path d="M30,127 C24,62 62,26 112,30 C152,32 178,50 188,68" fill="none" stroke={INK} strokeWidth={9} strokeLinecap="round" />
      <path d="M30,127 C24,62 62,26 112,30 C152,32 178,50 188,68" fill="none" stroke={W} strokeWidth={6.4} strokeLinecap="round" />
      {/* cuerda de la punta a la horqueta de arriba */}
      <Wire d="M188,68 L186,86" w={3.2} />
      {/* horqueta de abajo: pata larga clavada y pata corta cortada paralela al suelo */}
      <Stick x1={168} y1={y0 + 3} x2={168} y2={98} w={5} />
      <Stick x1={168} y1={106} x2={183} y2={106} w={4.4} />
      {/* horqueta de arriba: la pata corta se traba debajo de la de abajo */}
      <Stick x1={186} y1={84} x2={186} y2={113} w={4.4} />
      <Stick x1={186} y1={113} x2={171} y2={113} w={4.4} />
      {/* lazo colgando sobre la senda, a la altura de la cabeza */}
      <Wire d="M188,66 Q202,60 214,66" w={3.2} />
      <Loop cx={214} cy={82} rx={7} ry={15} />
      {/* huellas por la senda */}
      <ellipse cx={200} cy={y0 + 10} rx={5} ry={3} fill={INK} fillOpacity={0.5} />
      <ellipse cx={216} cy={y0 + 16} rx={5} ry={3} fill={INK} fillOpacity={0.5} />
      {/* advertencia: hacia dónde salta el arbolito al soltarse */}
      <path d="M200,60 Q222,22 150,8" fill="none" stroke="var(--danger)" strokeWidth={3} strokeLinecap="round" />
      <polyline points="162,0 148,8 160,18" fill="none" stroke="var(--danger)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      {/* detalle: el encastre de las dos patas cortas */}
      <Inset id="lr" cx={100} cy={84} r={30}>
        <Stick x1={-12} y1={34} x2={-12} y2={-12} w={6} />
        <Stick x1={-12} y1={0} x2={14} y2={0} w={5} />
        <Stick x1={14} y1={-34} x2={14} y2={12} w={5} />
        <Stick x1={14} y1={12} x2={-6} y2={12} w={5} />
        <Arrow x1={26} y1={-4} x2={26} y2={-22} />
      </Inset>
    </g>
  );
}

function Foso() {
  const top = 70;
  return (
    <g>
      {/* corte del suelo: el pozo de botella, boca chica y más ancho abajo */}
      {/* el hueco, oscuro en los tres temas (como la boca de la cueva): que se lea como agujero y no como embudo */}
      <path d={`M108,${top} L84,138 Q84,146 92,146 H148 Q156,146 156,138 L132,${top} Z`} fill="#000" fillOpacity={0.8} />
      <path d={`M0,${top} H108 L84,138 Q84,146 92,146 H148 Q156,146 156,138 L132,${top} H240 V160 H0 Z`} fill={G} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      <Tuft x={8} y={top} />
      <Tuft x={196} y={top} />
      <Tuft x={226} y={top} h={7} />
      {/* tapa de corteza levantada sobre piedritas */}
      <ellipse cx={92} cy={top - 3} rx={8} ry={4} fill={G} stroke={INK} strokeWidth={2.2} />
      <ellipse cx={148} cy={top - 3} rx={8} ry={4} fill={G} stroke={INK} strokeWidth={2.2} />
      <rect x={72} y={top - 17} width={96} height={11} rx={4} fill={W} stroke={INK} strokeWidth={2.4} />
      <path d="M82,53 l16,0 M112,57 l22,0 M140,52 l16,0" stroke={INK} strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />
      {/* senda de ratones hacia la tapa */}
      <ellipse cx={16} cy={top - 4} rx={3} ry={2} fill={INK} fillOpacity={0.55} />
      <ellipse cx={22} cy={top - 7} rx={3} ry={2} fill={INK} fillOpacity={0.55} />
      <ellipse cx={36} cy={top - 4} rx={3} ry={2} fill={INK} fillOpacity={0.55} />
      <ellipse cx={42} cy={top - 7} rx={3} ry={2} fill={INK} fillOpacity={0.55} />
      <ellipse cx={56} cy={top - 4} rx={3} ry={2} fill={INK} fillOpacity={0.55} />
      <Arrow x1={10} y1={top - 22} x2={50} y2={top - 22} />
      {/* profundidad de 30 a 45 cm */}
      <Arrow x1={190} y1={104} x2={190} y2={top + 2} />
      <Arrow x1={190} y1={112} x2={190} y2={146} />
    </g>
  );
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
      <Tuft x={210} y={y0} />
      {/* embudo: ramas verticales clavadas a los lados, las del fondo más claras y las de adelante más separadas */}
      <g opacity={0.45}>
        <Stick x1={84} y1={y0} x2={80} y2={82} w={3} />
        <Stick x1={94} y1={y0} x2={95} y2={90} w={3} />
        <Stick x1={134} y1={y0} x2={133} y2={90} w={3} />
        <Stick x1={146} y1={y0} x2={150} y2={82} w={3} />
      </g>
      <Stick x1={66} y1={y0 + 1} x2={62} y2={74} w={3.6} />
      <Stick x1={166} y1={y0 + 1} x2={170} y2={74} w={3.6} />
      {/* estaca gruesa al costado y el alambre atado a su base */}
      <Stick x1={34} y1={y0 + 3} x2={34} y2={84} w={8} />
      <Wire d="M34,122 Q40,64 96,70 Q106,70 110,66" />
      {/* lazo redondo de 12 a 15 cm, de canto, a una mano del suelo, con un palito fino a cada costado */}
      <Stick x1={103} y1={y0 + 1} x2={103} y2={94} w={2.4} />
      <Stick x1={121} y1={y0 + 1} x2={121} y2={94} w={2.4} />
      <Loop cx={112} cy={84} rx={8} ry={19} />
      {/* huellas por la senda */}
      <ellipse cx={196} cy={y0 + 9} rx={5} ry={3} fill={INK} fillOpacity={0.5} />
      <ellipse cx={212} cy={y0 + 15} rx={5} ry={3} fill={INK} fillOpacity={0.5} />
      <Arrow x1={226} y1={y0 + 24} x2={196} y2={y0 + 24} />
      {/* vista desde arriba: la «V» del embudo hacia el lazo */}
      <g>
        <rect x={6} y={6} width={74} height={44} rx={6} fill="var(--surface)" stroke={INK} strokeWidth={2.2} />
        <path d="M12,14 L54,26 M12,42 L54,30" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
        <ellipse cx={58} cy={28} rx={3} ry={6} fill="none" stroke={INK} strokeWidth={2.2} />
        <Arrow x1={14} y1={28} x2={44} y2={28} />
      </g>
      {/* detalle: el alambre entra por el ojal */}
      <Inset id="ls" cx={192} cy={42} r={30}>
        <Eye x={4} y={-4} r={9} />
        <Wire d="M-40,26 L-6,2 Q6,-6 16,2 Q26,12 10,26 Q0,32 -12,26" />
        <circle cx={4} cy={-4} r={9} fill="none" stroke={INK} strokeWidth={2.2} />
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
      {/* montículo de tierra removida con la boca, lo más oscuro del dibujo en cualquier tema */}
      <path d="M72,128 Q80,84 124,82 Q166,84 174,128 Z" fill={G} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <ellipse cx={124} cy={114} rx={26} ry={16} fill="#000" fillOpacity={0.85} stroke={INK} strokeWidth={2} />
      {/* lazo un poco más chico que la boca, apenas adentro y apoyado abajo */}
      <Stick x1={106} y1={y0 + 1} x2={108} y2={118} w={2.4} />
      <Stick x1={142} y1={y0 + 1} x2={140} y2={118} w={2.4} />
      <Wire d="M104,116 Q104,104 124,104 Q144,104 144,116 Q144,126 124,126 Q104,126 104,116 Z" w={3.8} />
      <Eye x={144} y={114} />
      {/* estaca firme junto a la boca y el alambre atado a ella */}
      <Stick x1={196} y1={y0 + 3} x2={196} y2={92} w={8} />
      <Wire d="M196,124 Q176,134 148,118" />
      <Tuft x={214} y={y0} />
      <Tuft x={64} y={y0} h={7} />
      {/* detalle: el alambre largo entra por el ojal */}
      <Inset id="lc" cx={36} cy={40} r={28}>
        <Eye x={4} y={-2} r={8} />
        <Wire d="M-40,26 L-4,2 Q8,-4 16,4 Q24,14 8,26 Q-2,30 -12,24" />
        <circle cx={4} cy={-2} r={8} fill="none" stroke={INK} strokeWidth={2.2} />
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
      <Mata x={106} y={y0} />
      <Fork x={26} y0={y0} top={40} />
      <Fork x={94} y0={y0} top={40} />
      <Stick x1={18} y1={44} x2={102} y2={44} w={6} />
      <Wire d="M60,46 L60,54" w={3} />
      <Loop cx={60} cy={68} rx={7} ry={14} />
      <Stick x1={72} y1={y0 + 1} x2={69} y2={80} w={2.4} />
      {/* cuadro 2: el travesaño fuera de las horquetas, enredado en la mata, con la liebre atrapada del cuello */}
      <Fork x={134} y0={y0} top={40} />
      <Fork x={228} y0={y0} top={40} />
      <Mata x={206} y={y0} s={1.2} />
      <Stick x1={186} y1={y0 - 4} x2={226} y2={y0 - 22} w={6} />
      <Hare x={156} y={y0 - 4} />
      <Wire d="M176,112 Q182,114 188,118" w={3} />
      <ellipse cx={175} cy={110} rx={3} ry={6} fill="none" stroke={INK} strokeWidth={2.2} />
      <Arrow x1={230} y1={142} x2={196} y2={142} />
    </g>
  );
}

function Figura4() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      <Tuft x={12} y={y0} />
      {/* las tres piezas sueltas, con sus muescas */}
      <g>
        {/* vertical: punta en bisel arriba y muesca cuadrada al costado */}
        <path d="M10,52 L10,18 L15,12 L20,18 L20,32 L15,32 L15,40 L20,40 L20,52 Z" fill={W} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        {/* diagonal: el corte cerca de la punta de arriba */}
        <Stick x1={30} y1={50} x2={66} y2={10} w={5.6} />
        <path d="M57,17 L64,17 L62,24 Z" fill={INK} />
        {/* palo del cebo: gancho en un extremo y punta en el otro */}
        <Stick x1={76} y1={34} x2={130} y2={34} w={5.4} />
        <path d="M76,34 L76,24" stroke={INK} strokeWidth={6} strokeLinecap="round" />
        <path d="M76,34 L76,24" stroke={W} strokeWidth={2.6} strokeLinecap="round" />
        <path d="M130,30 L140,34 L130,38 Z" fill={W} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      </g>
      {/* piedra plana grande con un borde levantado (el borde alto queda a la izquierda) */}
      <path d="M40,62 L206,112 L212,124 L44,76 Z" fill={G} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <path d="M80,72 l22,6 M126,86 l24,7 M164,98 l16,4" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.6} />
      {/* armado: el diagonal baja hacia afuera, el gancho lo traba en el pie y el palo del cebo cruza el vertical y entra bajo la piedra */}
      <Stick x1={62} y1={81} x2={30} y2={121} w={5.2} />
      <Stick x1={50} y1={y0} x2={50} y2={97} w={6} />
      <Stick x1={26} y1={119} x2={116} y2={119} w={4.8} />
      <path d="M26,119 L26,110" stroke={INK} strokeWidth={5.6} strokeLinecap="round" />
      <path d="M26,119 L26,110" stroke={W} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={118} cy={119} r={3} fill={T} stroke={INK} strokeWidth={1.6} />
      <Arrow x1={14} y1={144} x2={44} y2={144} />
      {/* detalle: los dos contactos y el gancho */}
      <Inset id="f4" cx={192} cy={38} r={32}>
        <Stick x1={14} y1={-32} x2={-26} y2={10} w={6} />
        <path d="M-13,34 L-13,-3 L-9,-9 L-5,-3 L-5,8 L-9,8 L-9,18 L-5,18 L-5,34 Z" fill={W} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <path d="M-12,-6 L-6,-6 L-9,-12 Z" fill={INK} />
        <Stick x1={-30} y1={13} x2={28} y2={13} w={5.4} />
        <path d="M-30,13 L-30,3" stroke={INK} strokeWidth={6.2} strokeLinecap="round" />
        <path d="M-30,13 L-30,3" stroke={W} strokeWidth={2.8} strokeLinecap="round" />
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
      <path d="M84,68 l22,7 M130,84 l24,7 M168,98 l16,4" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.6} />
      <Stick x1={56} y1={78} x2={34} y2={y0 - 1} w={5.2} />
      {/* palo vertical clavado; el hilo sube en diagonal desde el pie del diagonal hasta la traba, a la mitad del vertical */}
      <Stick x1={100} y1={y0 + 1} x2={100} y2={92} w={5.2} />
      <Wire d="M34,125 L97,111" w={3} />
      <Stick x1={92} y1={109} x2={112} y2={109} w={3.4} />
      {/* palo del cebo: apoyado en la traba y en la cara de abajo de la piedra; el cebo en la punta, debajo del peso */}
      <Stick x1={108} y1={108} x2={128} y2={98} w={3.4} />
      <circle cx={128} cy={97} r={3} fill={T} stroke={INK} strokeWidth={1.6} />
      {/* hacia dónde sale volando el diagonal */}
      <Arrow x1={30} y1={104} x2={8} y2={94} />
      {/* detalle: media vuelta del hilo por detrás del vertical, la traba en ángulo recto y el palo del cebo */}
      <Inset id="pa" cx={192} cy={38} r={32}>
        <g transform="translate(-12 4) scale(0.8)">
        {/* el hilo llega del pie del diagonal, da media vuelta por DETRÁS del vertical y sale del otro lado atado a la traba (no al
            vertical: atado al vertical, la traba no se suelta y la trampa no se dispara; fig. 8-14 del FM, revisión del crítico) */}
        <Wire d="M-34,30 L-3,12" w={3} />
        <Stick x1={0} y1={34} x2={0} y2={-34} w={8} />
        <Wire d="M4,12 Q9,13 10,9" w={3} />
        {/* la traba: palito corto pegado al vertical, del otro lado */}
        <Stick x1={6} y1={8} x2={30} y2={8} w={4.4} />
        {/* el nudo del hilo en la traba, con la punta suelta */}
        <circle cx={11} cy={8} r={4.2} fill="none" stroke={INK} strokeWidth={2.6} />
        <path d="M14,11 l5,6" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
        {/* el palo del cebo apoyado en la punta de la traba, con el cebo hacia arriba (debajo de la piedra) */}
        <Stick x1={29} y1={6} x2={40} y2={-24} w={4} />
        <circle cx={41} cy={-26} r={4.4} fill={T} stroke={INK} strokeWidth={2} />
        </g>
      </Inset>
    </g>
  );
}

const FIGURES: Record<string, () => ReactElement> = {
  'lazo-sendero': LazoSendero,
  'lazo-cueva': LazoCueva,
  'lazo-arrastre': LazoArrastre,
  foso: Foso,
  'lazo-resorte': LazoResorte,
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
