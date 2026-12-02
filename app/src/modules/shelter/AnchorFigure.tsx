/**
 * Dibujos de «Anclajes para el refugio» (decisión del dueño, 2026-12-02): hombre muerto en nieve, ángulo de la estaca, atar a una
 * piedra grande y estaca en T en nieve. Mismas convenciones que `ShelterFigure.tsx` (viewBox 0 0 240 160, colores del tema).
 */
import type { ReactElement } from 'react';
import { GROUND, Ground, SNOW, TARP, WOOD } from './ShelterParts';

const SW = 2;
const LINE = { stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
const DANGER = 'var(--danger)';

/** Flecha de `(x1,y1)` a `(x2,y2)` con la cabeza en el final; `w` es el grosor, `color` el trazo, `dash` la raya. */
function Arrow({ x1, y1, x2, y2, w = 1.8, color = 'currentColor', dash, head = 6 }: { x1: number; y1: number; x2: number; y2: number; w?: number; color?: string; dash?: string; head?: number }) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const p = (d: number) => `${(x2 - head * Math.cos(a + d)).toFixed(1)},${(y2 - head * Math.sin(a + d)).toFixed(1)}`;
  return (
    <g stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeDasharray={dash} />
      <path d={`M${p(0.5)} L${x2},${y2} L${p(-0.5)}`} />
    </g>
  );
}

/** Cuadradito de 90° con el vértice en `(x,y)`, entre las direcciones `a` y `b` (grados, cuadrado: b = a + 90). */
function Square({ x, y, a, s = 7 }: { x: number; y: number; a: number; s?: number }) {
  const ax = Math.cos((a * Math.PI) / 180);
  const ay = Math.sin((a * Math.PI) / 180);
  const bx = Math.cos(((a + 90) * Math.PI) / 180);
  const by = Math.sin(((a + 90) * Math.PI) / 180);
  return <path d={`M${x + ax * s},${y + ay * s} L${x + (ax + bx) * s},${y + (ay + by) * s} L${x + bx * s},${y + by * s}`} {...LINE} strokeWidth={1.4} />;
}

/** Cruz roja grande de «no» centrada en `(x,y)`. */
function No({ x, y, r = 16 }: { x: number; y: number; r?: number }) {
  return (
    <path d={`M${x - r},${y - r} L${x + r},${y + r} M${x + r},${y - r} L${x - r},${y + r}`} stroke={DANGER} strokeWidth={5} strokeLinecap="round" fill="none" />
  );
}

/** Ojal chico de la tela. */
function Eye({ x, y }: { x: number; y: number }) {
  return <circle cx={x} cy={y} r={2.2} fill="var(--surface)" stroke="currentColor" strokeWidth={1.4} />;
}

const Txt = ({ x, y, children }: { x: number; y: number; children: string }) => (
  <text x={x} y={y} fontSize={9} fontWeight={600} fill="currentColor" stroke="none">
    {children}
  </text>
);

/** Estaca clavada inclinada (de costado): cuerda a 45° / 15°, estaca a 90° de la cuerda. */
function StakeAngle() {
  const gy = 108;
  return (
    <g>
      <rect x={8} y={gy} width={224} height={40} fill={GROUND} fillOpacity={0.35} />
      <line x1={8} y1={gy} x2={232} y2={gy} stroke={GROUND} strokeWidth={3} strokeLinecap="round" />
      <line x1={152} y1={14} x2={152} y2={152} stroke="currentColor" strokeWidth={1} strokeDasharray="3 4" opacity={0.5} />
      {/* versión grande: cuerda a 45° */}
      <path d="M8,46 L40,70 L8,84 Z" fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <Eye x={38} y={70} />
      <line x1={38} y1={70} x2={76} y2={gy} stroke="currentColor" strokeWidth={1.6} />
      <line x1={76} y1={gy} x2={52} y2={gy + 24} stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
      <Square x={76} y={gy} a={135} s={8} />
      <path d={`M${76 - 38},${gy} A38,38 0 0 1 ${76 - 38 * Math.SQRT1_2},${gy - 38 * Math.SQRT1_2}`} {...LINE} strokeWidth={1.4} />
      <Txt x={14} y={gy - 4}>45°</Txt>
      <Txt x={45} y={gy - 3}>90°</Txt>
      <Arrow x1={78} y1={92} x2={54} y2={68} w={3.6} head={9} />
      {/* mal: parada se inclina hacia la carpa */}
      <line x1={104} y1={gy - 10} x2={104} y2={gy + 22} stroke="currentColor" strokeWidth={2.4} strokeDasharray="3 3" opacity={0.6} strokeLinecap="round" />
      {/* la cabeza se va hacia la carpa (giro antihorario) */}
      <path d={`M106,${gy - 14} Q104,${gy - 32} 90,${gy - 30}`} stroke={DANGER} strokeWidth={2.6} strokeDasharray="4 3" fill="none" strokeLinecap="round" />
      <Arrow x1={92} y1={gy - 30} x2={84} y2={gy - 29} w={2.6} color={DANGER} head={8} />
      {/* versión chica: cuerda baja, estaca a unos 15° de la vertical */}
      <path d="M158,70 L170,92 L158,100 Z" fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <Eye x={170} y={92} />
      <line x1={170} y1={92} x2={217} y2={gy} stroke="currentColor" strokeWidth={1.6} />
      <line x1={217} y1={gy} x2={209.7} y2={gy + 27} stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
      <line x1={209.7} y1={gy + 27} x2={209.7} y2={gy - 8} stroke="currentColor" strokeWidth={1} strokeDasharray="2 3" opacity={0.8} />
      <path d={`M209.7,${gy + 11} A16,16 0 0 0 ${209.7 + 16 * Math.sin(Math.PI / 12)},${gy + 27 - 16 * Math.cos(Math.PI / 12)}`} {...LINE} strokeWidth={1.4} />
      <Txt x={216} y={gy + 28}>15°</Txt>
      <Arrow x1={190} y1={90} x2={178} y2={86} w={3} head={7} />
    </g>
  );
}

/** Hombre muerto de palo en nieve: la cuerda pasa por debajo del palo, el nudo queda afuera. */
function SnowDeadman() {
  return (
    <g>
      <rect x={8} y={80} width={224} height={50} fill={SNOW} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      {/* el pozo, ya tapado, y la rampa del lado de la carpa (más abajo que la cuerda, para que no se junten) */}
      <path d="M100,80 V122 H140 V80" fill="none" stroke="currentColor" strokeWidth={1.2} strokeDasharray="3 3" opacity={0.7} />
      <path d="M62,80 L104,122" fill="none" stroke="currentColor" strokeWidth={1.2} strokeDasharray="3 3" opacity={0.7} />
      {/* tarp con un ojal */}
      <path d="M8,32 L36,44 L36,70 L8,78 Z" fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <Eye x={36} y={58} />
      {/* un solo tramo a la carpa, con el nudo corredizo sobre la nieve */}
      <line x1={36} y1={58} x2={52} y2={72} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={55} cy={75} r={4.5} fill="var(--surface)" stroke="currentColor" strokeWidth={1.8} />
      {/* las dos puntas bajan por la rampa, bien separadas, rodean el palo por debajo y vuelven */}
      <path d="M57,79 L108,117 Q121,124 128,112 Q130,100 120,98 L60,76" {...LINE} strokeWidth={1.8} />
      <circle cx={120} cy={108} r={7} fill={WOOD} stroke="currentColor" strokeWidth={SW} />
      {/* pisado */}
      <Arrow x1={110} y1={58} x2={110} y2={76} w={2.4} />
      <Arrow x1={130} y1={58} x2={130} y2={76} w={2.4} />
      <path d="M102,78 h38" {...LINE} strokeWidth={3} opacity={0.5} />
      {/* al sacarlo: se suelta el nudo y la cuerda se desliza por debajo del palo, tirando del lado de la carpa */}
      <path d="M136,116 Q140,94 120,91" {...LINE} strokeWidth={2.2} strokeDasharray="4 3" />
      <Arrow x1={122} y1={91} x2={106} y2={88} w={2.2} head={7} />
      <Ground />
    </g>
  );
}

/** Estaca acostada, atada al medio (T): arriba desde arriba, abajo de costado; a la derecha, la parada que no agarra. */
function SnowT() {
  return (
    <g>
      {/* desde arriba */}
      <rect x={8} y={8} width={136} height={54} rx={3} fill={SNOW} stroke="currentColor" strokeWidth={SW} />
      <path d="M8,18 L22,22 L22,48 L8,52 Z" fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <line x1={22} y1={35} x2={82} y2={35} stroke="currentColor" strokeWidth={1.8} />
      <line x1={90} y1={14} x2={90} y2={56} stroke={WOOD} strokeWidth={7} strokeLinecap="round" />
      <line x1={90} y1={14} x2={90} y2={56} stroke="currentColor" strokeWidth={1.2} opacity={0.6} />
      <circle cx={89} cy={35} r={4} fill="var(--surface)" stroke="currentColor" strokeWidth={1.6} />
      <Arrow x1={64} y1={28} x2={44} y2={28} w={3} head={8} />
      {/* de costado: la zanja, rellena de nieve pisada (rayada) */}
      <rect x={8} y={84} width={136} height={46} fill={SNOW} />
      <path d="M78,84 H8 V130 H144 V84 H102" fill="none" stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <rect x={78} y={84} width={24} height={32} fill={SNOW} stroke="currentColor" strokeWidth={1.2} strokeDasharray="3 3" />
      <path d="M78,96 l12,-12 M78,108 l24,-24 M84,116 l18,-18 M96,116 l6,-6" {...LINE} strokeWidth={1} opacity={0.55} />
      <path d="M8,74 L24,80 L24,92 L8,98 Z" fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <Eye x={24} y={84} />
      <path d="M24,84 H78 V110 H85" {...LINE} strokeWidth={1.8} />
      <circle cx={91} cy={110} r={6} fill={WOOD} stroke="currentColor" strokeWidth={SW} />
      <circle cx={91} cy={110} r={2} fill="var(--surface)" stroke="currentColor" strokeWidth={1.2} />
      <path d="M118,84 V110" {...LINE} strokeWidth={0} />
      <Arrow x1={118} y1={97} x2={118} y2={86} w={1.4} head={4} />
      <Arrow x1={118} y1={97} x2={118} y2={111} w={1.4} head={4} />
      <Arrow x1={84} y1={70} x2={84} y2={82} w={2.2} head={5} />
      <Arrow x1={96} y1={70} x2={96} y2={82} w={2.2} head={5} />
      <line x1={8} y1={130} x2={144} y2={130} stroke={GROUND} strokeWidth={3} strokeLinecap="round" />
      {/* mal: parada */}
      <line x1={152} y1={14} x2={152} y2={152} stroke="currentColor" strokeWidth={1} strokeDasharray="3 4" opacity={0.5} />
      <rect x={160} y={92} width={72} height={38} fill={SNOW} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <path d="M160,60 L172,68 L172,76 L160,80 Z" fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <line x1={196} y1={78} x2={196} y2={112} stroke={WOOD} strokeWidth={4} strokeLinecap="round" />
      <line x1={196} y1={78} x2={196} y2={112} stroke="currentColor" strokeWidth={1} opacity={0.6} />
      <line x1={172} y1={72} x2={196} y2={80} stroke="currentColor" strokeWidth={1.6} />
      <Arrow x1={228} y1={70} x2={198} y2={70} w={2.6} dash="4 3" color={DANGER} head={8} />
      <No x={196} y={102} r={20} />
      <line x1={160} y1={130} x2={232} y2={130} stroke={GROUND} strokeWidth={3} strokeLinecap="round" />
    </g>
  );
}

/** Roca: a la izquierda, piedra maciza bien atada con tira de cámara; a la derecha, roca suelta (no). */
function RockTie() {
  const rock = 'M90,130 C86,112 92,92 114,90 C134,88 144,108 140,130 Z';
  return (
    <g>
      <line x1={148} y1={14} x2={148} y2={152} stroke="currentColor" strokeWidth={1} strokeDasharray="3 4" opacity={0.5} />
      {/* izquierda: tarp, tira de cámara (anillo negro), cuerda de respaldo floja */}
      <path d="M8,32 L38,46 L38,66 L8,78 Z" fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <Eye x={38} y={60} />
      <ellipse cx={54} cy={60} rx={15} ry={6} fill="none" stroke="currentColor" strokeWidth={6} />
      <path d="M38,60 Q44,57 48,60" {...LINE} strokeWidth={1.4} />
      <path d="M38,62 Q40,112 90,119" {...LINE} strokeWidth={1.4} />
      <path d="M69,60 L90,114" {...LINE} strokeWidth={1.8} />
      <path d={rock} fill={GROUND} fillOpacity={0.55} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <path d="M88,115 Q114,124 141,115 M88,121 Q114,130 141,121" {...LINE} strokeWidth={2} />
      <ellipse cx={84} cy={99} rx={5.5} ry={3.2} transform="rotate(69 84 99)" fill="var(--surface)" stroke="currentColor" strokeWidth={1.6} />
      <ellipse cx={87.5} cy={108} rx={5.5} ry={3.2} transform="rotate(69 87.5 108)" fill="var(--surface)" stroke="currentColor" strokeWidth={1.6} />
      <Arrow x1={104} y1={86} x2={92} y2={56} w={3.2} head={8} />
      <Ground />
      {/* derecha: laja o piedra suelta sobre un pedrero */}
      {[
        [158, 124, 8, 6],
        [172, 126, 9, 4],
        [214, 125, 10, 5],
        [228, 126, 6, 4],
      ].map(([x, y, rx, ry]) => (
        <ellipse key={x} cx={x} cy={y} rx={rx} ry={ry} fill={GROUND} fillOpacity={0.55} stroke="currentColor" strokeWidth={1.4} />
      ))}
      <ellipse cx={192} cy={112} rx={22} ry={18} fill={GROUND} fillOpacity={0.55} stroke="currentColor" strokeWidth={SW} />
      <path d="M154,70 Q170,100 175,112" {...LINE} strokeWidth={1.6} />
      <path d="M172,120 Q192,134 212,118" {...LINE} strokeWidth={2} />
      <circle cx={174} cy={115} r={3.4} fill="var(--surface)" stroke="currentColor" strokeWidth={1.6} />
      <No x={192} y={100} r={26} />
    </g>
  );
}

export const ANCHOR_FIGURES: Record<string, () => ReactElement> = {
  'stake-angle': StakeAngle,
  'snow-deadman': SnowDeadman,
  'rock-tie': RockTie,
  'snow-t': SnowT,
};

export function AnchorFigure({ id }: { id: string }) {
  const Fig = ANCHOR_FIGURES[id];
  if (!Fig) return null;
  return (
    <svg viewBox="0 0 240 160" className="fire-svg" role="img" aria-hidden data-testid={`anchor-svg-${id}`}>
      <Fig />
    </svg>
  );
}

export const hasAnchorFigure = (id: string) => id in ANCHOR_FIGURES;
