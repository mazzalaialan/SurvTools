/**
 * Dibujos propios de la sección Fuego (decisión del dueño, 2026-11-30: los 16 en la primera versión, revisados por
 * `vikarg-critico-dibujos` contra fotos reales): las 9 formas de armar la fogata y las 7 de encender. Un dibujo por `id` de técnica
 * (`fire-AR.json`); mientras no esté, no se muestra nada.
 *
 * Convenciones (las mismas para los 16): SVG con `viewBox="0 0 240 160"`, trazos con `currentColor` y los colores de la app
 * (`var(--fire-wood)`, `var(--fire-flame)`, `var(--fire-tinder)`, `var(--fire-ground)`), legibles en los temas claro, oscuro y rojo
 * nocturno; sin texto adentro (los rótulos, si hacen falta, van en el paso).
 */
import type { ReactElement } from 'react';

/* ---- Piezas comunes (para que las figuras se vean como una familia) ---- */
const W = 'var(--fire-wood)';
const T = 'var(--fire-tinder)';
const F = 'var(--fire-flame)';
const G = 'var(--fire-ground)';

/** Palo con borde: el contorno con `currentColor` separa los palos aunque todo sea rojo. */
function Stick({ x1, y1, x2, y2, w }: { x1: number; y1: number; x2: number; y2: number; w: number }) {
  return (
    <g strokeLinecap="round">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={w + 2.6} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={W} strokeWidth={w} />
    </g>
  );
}

/** Tronco visto de punta (círculo con anillo). */
function LogEnd({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={W} stroke="currentColor" strokeWidth={2.2} />
      <circle cx={x} cy={y} r={r * 0.45} fill="none" stroke="currentColor" strokeWidth={1.2} opacity={0.7} />
    </g>
  );
}

function Flame({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0,0 C-9,0 -10,-8 -4,-15 C-3,-10 -1,-10 0,-18 C6,-12 10,-6 8,-2 C7,0 3,0 0,0Z"
      fill={F}
      stroke="currentColor"
      strokeWidth={2 / s}
      strokeLinejoin="round"
    />
  );
}

/** Nido de yesca: puñado de fibras. */
function Nest({ x, y, rx = 16, ry = 8 }: { x: number; y: number; rx?: number; ry?: number }) {
  return (
    <g>
      <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={T} stroke="currentColor" strokeWidth={2} />
      <path
        d={`M${x - rx * 0.6},${y - ry * 0.3} l${rx * 0.3},-${ry * 0.7} M${x},${y - ry * 0.6} l${rx * 0.15},-${ry * 0.6} M${x + rx * 0.5},${y - ry * 0.2} l-${rx * 0.2},-${ry * 0.6}`}
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinecap="round"
        fill="none"
      />
    </g>
  );
}

function Arrow({ x1, y1, x2, y2, color = 'currentColor' }: { x1: number; y1: number; x2: number; y2: number; color?: string }) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const h = (d: number) => `${x2 - 9 * Math.cos(a + d)},${y2 - 9 * Math.sin(a + d)}`;
  return (
    <g stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <polyline points={`${h(0.5)} ${x2},${y2} ${h(-0.5)}`} />
    </g>
  );
}

/** Suelo visto de costado: franja con borde superior. */
function Ground({ y }: { y: number }) {
  return (
    <g>
      <rect x={0} y={y} width={240} height={160 - y} fill={G} />
      <line x1={0} y1={y} x2={240} y2={y} stroke="currentColor" strokeWidth={2.5} />
    </g>
  );
}

/* ---- Las 9 formas de armar la fogata ---- */

function Tipi() {
  const y0 = 126;
  return (
    <g>
      <Ground y={y0} />
      {/* capa fina de atrás */}
      {([
        [66, 118, 40],
        [82, 121, 37],
        [96, 122, 36],
        [174, 122, 40],
        [158, 124, 37],
        [144, 123, 36],
      ] as [number, number, number][]).map(([x, tx, ty], i) => (
        <Stick key={i} x1={x} y1={y0 + 1} x2={tx} y2={ty} w={3} />
      ))}
      <Nest x={120} y={y0 - 5} rx={15} ry={7} />
      <Flame x={120} y={y0 - 8} s={1.15} />
      {/* segunda capa, más gruesa */}
      <Stick x1={52} y1={y0 + 2} x2={115} y2={48} w={5.5} />
      <Stick x1={72} y1={y0 + 3} x2={124} y2={44} w={5.5} />
      <Stick x1={188} y1={y0 + 2} x2={125} y2={48} w={5.5} />
      <Stick x1={168} y1={y0 + 3} x2={116} y2={44} w={5.5} />
      <Arrow x1={10} y1={110} x2={46} y2={118} />
    </g>
  );
}

function Cabana() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      <Nest x={120} y={y0 - 5} rx={18} ry={7} />
      <Flame x={120} y={y0 - 8} s={0.95} />
      <LogEnd x={70} y={119} r={9} />
      <LogEnd x={170} y={119} r={9} />
      <Stick x1={64} y1={102} x2={176} y2={102} w={13} />
      <LogEnd x={78} y={87} r={8} />
      <LogEnd x={162} y={87} r={8} />
      <Stick x1={76} y1={73} x2={164} y2={73} w={11} />
      <LogEnd x={88} y={60} r={7} />
      <LogEnd x={152} y={60} r={7} />
      <Stick x1={86} y1={47} x2={154} y2={47} w={9} />
      <Arrow x1={8} y1={118} x2={50} y2={118} />
    </g>
  );
}

function Estrella() {
  const cx = 120;
  const cy = 82;
  const ky = 0.7;
  const pt = (deg: number, r: number): [number, number] => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * ky * Math.sin((deg * Math.PI) / 180)];
  const angles = [255, 315, 195, 15, 135, 75]; // de atrás hacia adelante
  return (
    <g>
      <ellipse cx={cx} cy={cy + 4} rx={108} ry={72} fill={G} stroke="currentColor" strokeWidth={2.5} />
      {angles.map((a) => {
        const [x1, y1] = pt(a, 24);
        const [x2, y2] = pt(a, 92);
        const [xm, ym] = pt(a, 52);
        return (
          <g key={a}>
            <Stick x1={x1} y1={y1} x2={x2} y2={y2} w={9} />
            {/* punta quemada hacia el centro */}
            <line x1={x1} y1={y1} x2={xm} y2={ym} stroke="currentColor" strokeWidth={8} strokeLinecap="round" opacity={0.75} />
          </g>
        );
      })}
      <ellipse cx={cx} cy={cy + 2} rx={17} ry={11} fill={F} stroke="currentColor" strokeWidth={2.2} />
      <Flame x={cx} y={cy + 2} s={1.1} />
    </g>
  );
}

function Reflector() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* refugio en A */}
      <path d="M8,128 L36,62 L64,128" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      <line x1={36} y1={62} x2={36} y2={128} stroke="currentColor" strokeWidth={1.6} opacity={0.6} />
      {/* fuego: cono chico con llama */}
      <Stick x1={102} y1={y0 + 1} x2={118} y2={104} w={3.5} />
      <Stick x1={134} y1={y0 + 1} x2={120} y2={104} w={3.5} />
      <Nest x={118} y={y0 - 4} rx={11} ry={5} />
      <Flame x={118} y={y0 - 6} s={1.3} />
      {/* estacas inclinadas hacia atrás, y la pared de troncos */}
      <Stick x1={178} y1={y0 + 2} x2={198} y2={48} w={4} />
      <Stick x1={166} y1={y0 + 2} x2={186} y2={50} w={4} />
      <LogEnd x={178} y={118} r={9} />
      <LogEnd x={181} y={100} r={9} />
      <LogEnd x={184} y={82} r={9} />
      <LogEnd x={187} y={64} r={9} />
      {/* el calor rebota en la pared y vuelve al refugio */}
      <path d="M160,84 Q120,30 76,62" fill="none" stroke={F} strokeWidth={2.6} strokeLinecap="round" />
      <polyline points="86,50 74,63 90,67" fill="none" stroke={F} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function Dakota() {
  const top = 62;
  return (
    <g>
      {/* suelo en corte: se saca el túnel inclinado y el hoyo */}
      <path d={`M0,${top} H22 L112,134 H158 V${top} H240 V160 H0 Z`} fill={G} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      <path d={`M56,${top} H112 V110 Z`} fill={G} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      {/* pasto */}
      <path d="M6,62 l-2,-8 M12,62 l1,-9 M170,62 l-1,-8 M180,62 l2,-9 M228,62 l-2,-8" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
      {/* fuego en el fondo del hoyo */}
      <Stick x1={118} y1={132} x2={130} y2={112} w={4} />
      <Stick x1={152} y1={132} x2={140} y2={112} w={4} />
      <Nest x={135} y={129} rx={11} ry={4.5} />
      <Flame x={135} y={124} s={1.5} />
      {/* olla sobre dos palos gruesos */}
      <Stick x1={106} y1={top - 3} x2={166} y2={top - 3} w={6} />
      <path d={`M118,${top - 8} V${top - 28} H154 V${top - 8} Z`} fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      <path d={`M118,${top - 24} h-7 M154,${top - 24} h7`} stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" />
      {/* aire entrando por el túnel */}
      <Arrow x1={6} y1={42} x2={30} y2={60} />
    </g>
  );
}

function Zanja() {
  const top = 66;
  return (
    <g>
      <path d={`M0,${top} H34 V116 H206 V${top} H240 V160 H0 Z`} fill={G} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      <path d="M8,66 l-1,-8 M222,66 l1,-9 M232,66 l2,-7" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
      {/* brasas a lo largo y la llama en el extremo del viento */}
      {[78, 96, 114, 132, 150, 168, 186].map((x, i) => (
        <ellipse key={x} cx={x} cy={113} rx={10} ry={4.2 + (i % 2)} fill={F} stroke="currentColor" strokeWidth={1.8} />
      ))}
      <Flame x={58} y={110} s={1.6} />
      {/* piedras de apoyo y la olla */}
      <ellipse cx={118} cy={top - 6} rx={10} ry={6} fill={G} stroke="currentColor" strokeWidth={2.4} />
      <ellipse cx={160} cy={top - 6} rx={10} ry={6} fill={G} stroke="currentColor" strokeWidth={2.4} />
      <path d={`M114,${top - 12} V${top - 32} H164 V${top - 12} Z`} fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      <path d={`M114,${top - 27} h-8 M164,${top - 27} h8`} stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" />
      <Arrow x1={6} y1={50} x2={30} y2={58} />
    </g>
  );
}

function Apoyada() {
  const y0 = 126;
  return (
    <g>
      <Ground y={y0} />
      <Nest x={62} y={y0 - 5} rx={16} ry={7} />
      {/* astillas apoyadas contra el palo */}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const tx = 50 + i * 17;
        const ty = 122 - (tx - 36) * 0.58 + 4;
        return <Stick key={i} x1={tx + 30} y1={y0 + 1} x2={tx} y2={ty + 6} w={3} />;
      })}
      {/* palo clavado a unos 30 grados */}
      <Stick x1={30} y1={y0 + 2} x2={200} y2={y0 - 100} w={7} />
      <Flame x={44} y={y0 - 4} s={1.1} />
      <Arrow x1={222} y1={34} x2={206} y2={62} />
    </g>
  );
}

function Cruz() {
  return (
    <g>
      <ellipse cx={120} cy={88} rx={108} ry={62} fill={G} stroke="currentColor" strokeWidth={2.5} />
      {/* los dos surcos de la cruz, hundidos */}
      <path d="M44,82 L196,82 L202,98 L38,98 Z" fill="currentColor" fillOpacity={0.4} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M112,46 L128,46 L140,132 L100,132 Z" fill="currentColor" fillOpacity={0.4} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" />
      {/* yesca en el cruce y pirámide de astillas */}
      <Nest x={120} y={92} rx={19} ry={8} />
      <Stick x1={104} y1={94} x2={121} y2={52} w={3.5} />
      <Stick x1={138} y1={94} x2={123} y2={52} w={3.5} />
      <Stick x1={112} y1={96} x2={119} y2={56} w={3.5} />
      <Stick x1={130} y1={96} x2={124} y2={56} w={3.5} />
      <Flame x={122} y={58} s={1.0} />
      <Arrow x1={8} y1={90} x2={38} y2={90} />
    </g>
  );
}

function Piramide() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* base: dos troncos paralelos; capas cruzadas cada vez más finas */}
      <LogEnd x={80} y={117} r={11} />
      <LogEnd x={160} y={117} r={11} />
      <Stick x1={66} y1={99} x2={174} y2={99} w={10} />
      {[88, 104, 120, 136, 152].map((x) => (
        <LogEnd key={x} x={x} y={88} r={7.5} />
      ))}
      <Stick x1={80} y1={76} x2={160} y2={76} w={8} />
      {[106, 120, 134].map((x) => (
        <LogEnd key={x} x={x} y={66} r={6.2} />
      ))}
      <Stick x1={100} y1={56} x2={140} y2={56} w={6} />
      {/* fuego chico arriba */}
      <Nest x={120} y={49} rx={12} ry={4.5} />
      <Flame x={120} y={47} s={1.1} />
      {/* el fuego baja */}
      <Arrow x1={200} y1={48} x2={200} y2={92} color={F} />
    </g>
  );
}

const FIGURES: Record<string, () => ReactElement> = {
  tipi: Tipi,
  cabana: Cabana,
  estrella: Estrella,
  reflector: Reflector,
  dakota: Dakota,
  zanja: Zanja,
  apoyada: Apoyada,
  cruz: Cruz,
  piramide: Piramide,
};

export function FireFigure({ id, small = false }: { id: string; small?: boolean }) {
  const Fig = FIGURES[id];
  if (!Fig) return null;
  return (
    <svg viewBox="0 0 240 160" className={small ? 'fire-svg fire-svg-small' : 'fire-svg'} role="img" aria-hidden={small} data-testid={`fire-svg-${id}`}>
      <Fig />
    </svg>
  );
}

export const hasFireFigure = (id: string) => id in FIGURES;
