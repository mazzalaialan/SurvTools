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
export const W = 'var(--fire-wood)';
export const T = 'var(--fire-tinder)';
export const F = 'var(--fire-flame)';
export const G = 'var(--fire-ground)';

/** Palo con borde: el contorno con `currentColor` separa los palos aunque todo sea rojo. */
export function Stick({ x1, y1, x2, y2, w }: { x1: number; y1: number; x2: number; y2: number; w: number }) {
  return (
    <g strokeLinecap="round">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={w + 2.6} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={W} strokeWidth={w} />
    </g>
  );
}

/** Tronco visto de punta (círculo con anillo). */
export function LogEnd({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={W} stroke="currentColor" strokeWidth={2.2} />
      <circle cx={x} cy={y} r={r * 0.45} fill="none" stroke="currentColor" strokeWidth={1.2} opacity={0.7} />
    </g>
  );
}

export function Flame({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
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
export function Nest({ x, y, rx = 16, ry = 8 }: { x: number; y: number; rx?: number; ry?: number }) {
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

export function Arrow({ x1, y1, x2, y2, color = 'currentColor' }: { x1: number; y1: number; x2: number; y2: number; color?: string }) {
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
export function Ground({ y }: { y: number }) {
  return (
    <g>
      <rect x={0} y={y} width={240} height={160 - y} fill={G} />
      <line x1={0} y1={y} x2={240} y2={y} stroke="currentColor" strokeWidth={2.5} />
    </g>
  );
}


/** Mano simplificada: bloque redondeado y un pulgar. */
function Hand({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <g fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round">
      <rect x={x} y={y} width={w} height={h} rx={Math.min(w, h) / 2.4} />
      <rect x={x + 3} y={y - h * 0.45} width={w * 0.28} height={h * 0.7} rx={h * 0.2} />
    </g>
  );
}

/** Pieza de metal o piedra: barra gris con borde. */
function Bar({ x1, y1, x2, y2, w }: { x1: number; y1: number; x2: number; y2: number; w: number }) {
  return (
    <g strokeLinecap="round">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={w + 2.6} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={G} strokeWidth={w} />
    </g>
  );
}

function Spark({ x, y }: { x: number; y: number }) {
  return <circle cx={x} cy={y} r={2.6} fill={F} stroke="currentColor" strokeWidth={1.2} />;
}

/* ---- Las 9 formas de armar la fogata ---- */

function Tipi() {
  const y0 = 126;
  return (
    <g>
      <Ground y={y0} />
      {/* capa interior fina, simétrica */}
      {(
        [
          [66, 118, 40],
          [82, 121, 37],
          [96, 122, 36],
          [174, 122, 40],
          [158, 119, 37],
          [144, 118, 36],
        ] as [number, number, number][]
      ).map(([x, tx, ty], i) => (
        <Stick key={i} x1={x} y1={y0 + 1} x2={tx} y2={ty} w={2.6} />
      ))}
      <Nest x={120} y={y0 - 5} rx={15} ry={7} />
      <Flame x={120} y={y0 - 8} s={1.15} />
      {/* capa exterior, más gruesa, simétrica; el claro queda en la base, entre los dos palos del medio */}
      <Stick x1={52} y1={y0 + 2} x2={115} y2={48} w={6.5} />
      <Stick x1={72} y1={y0 + 3} x2={124} y2={44} w={6.5} />
      <Stick x1={188} y1={y0 + 2} x2={125} y2={48} w={6.5} />
      <Stick x1={168} y1={y0 + 3} x2={116} y2={44} w={6.5} />
      {/* el viento entra por el claro de la base */}
      <Arrow x1={34} y1={116} x2={100} y2={116} />
    </g>
  );
}

function Cabana() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* adentro, en el hueco del primer nivel: cono de astillas bajo, yesca y llama */}
      <Stick x1={108} y1={y0 - 1} x2={120} y2={114} w={2.8} />
      <Stick x1={132} y1={y0 - 1} x2={121} y2={114} w={2.8} />
      <Nest x={120} y={y0 - 4} rx={13} ry={4} />
      <Flame x={120} y={y0 - 6} s={0.8} />
      <LogEnd x={70} y={119} r={9} />
      <LogEnd x={170} y={119} r={9} />
      <Stick x1={64} y1={103} x2={176} y2={103} w={13} />
      <LogEnd x={70} y={88} r={8} />
      <LogEnd x={170} y={88} r={8} />
      <Stick x1={64} y1={74} x2={176} y2={74} w={12} />
      <LogEnd x={70} y={60} r={7.5} />
      <LogEnd x={170} y={60} r={7.5} />
      <Stick x1={64} y1={47} x2={176} y2={47} w={10} />
      <Arrow x1={8} y1={120} x2={56} y2={120} />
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
      <ellipse cx={cx} cy={cy + 4} rx={110} ry={74} fill={G} stroke="currentColor" strokeWidth={2.5} />
      {angles.map((a) => {
        const [x1, y1] = pt(a, 24);
        const [x2, y2] = pt(a, 76);
        const [xm, ym] = pt(a, 50);
        const [ax, ay] = pt(a, 96);
        const [bx, by] = pt(a, 84);
        return (
          <g key={a}>
            <Stick x1={x1} y1={y1} x2={x2} y2={y2} w={9} />
            {/* punta quemada: rayado que se lee igual en cualquier tema */}
            <line x1={x1} y1={y1} x2={xm} y2={ym} stroke="currentColor" strokeWidth={8} strokeLinecap="butt" strokeDasharray="2.5 2.5" />
            <Arrow x1={ax} y1={ay} x2={bx} y2={by} />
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
      {/* refugio en A, a más de 1,5 m del fuego */}
      <path d="M6,128 L30,72 L54,128" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      <line x1={30} y1={72} x2={30} y2={128} stroke="currentColor" strokeWidth={1.6} opacity={0.6} />
      {/* pared de troncos, no más alta que el refugio, con estacas hacia atrás */}
      <Stick x1={190} y1={y0 + 2} x2={206} y2={78} w={4} />
      <Stick x1={178} y1={y0 + 2} x2={194} y2={80} w={4} />
      <LogEnd x={188} y={119} r={9} />
      <LogEnd x={190} y={101} r={9} />
      <LogEnd x={192} y={83} r={9} />
      {/* fuego pegado a la pared (30 a 40 cm) */}
      <Stick x1={138} y1={y0 + 1} x2={150} y2={106} w={3.5} />
      <Stick x1={162} y1={y0 + 1} x2={152} y2={106} w={3.5} />
      <Nest x={150} y={y0 - 4} rx={11} ry={5} />
      <Flame x={150} y={y0 - 6} s={1.3} />
      {/* el calor va a la pared y rebota hacia la boca del refugio, bajo */}
      <Arrow x1={158} y1={100} x2={176} y2={96} color={F} />
      <path d="M180,86 Q120,56 66,104" fill="none" stroke={F} strokeWidth={2.6} strokeLinecap="round" />
      <polyline points="68,92 65,105 78,108" fill="none" stroke={F} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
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
      <path d="M6,62 l-2,-8 M12,62 l1,-9 M172,62 l-1,-8 M182,62 l2,-9 M228,62 l-2,-8" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
      {/* fuego en el fondo del hoyo */}
      <Stick x1={118} y1={132} x2={130} y2={112} w={4} />
      <Stick x1={152} y1={132} x2={140} y2={112} w={4} />
      <Nest x={135} y={129} rx={11} ry={4.5} />
      <Flame x={135} y={124} s={1.5} />
      {/* dos palos vistos de punta sobre los bordes, la olla encima y luz entre ellos */}
      <LogEnd x={116} y={top - 6} r={6} />
      <LogEnd x={154} y={top - 6} r={6} />
      <path d={`M108,${top - 12} V${top - 36} H162 V${top - 12} Z`} fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      <path d={`M108,${top - 30} h-7 M162,${top - 30} h7`} stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" />
      {/* aire entrando por el túnel y humo saliendo por el hoyo */}
      <Arrow x1={6} y1={42} x2={30} y2={60} />
      <Arrow x1={135} y1={92} x2={135} y2={72} />
    </g>
  );
}

function Zanja() {
  const top = 74;
  return (
    <g>
      {/* corte transversal: zanja de unos 30 cm de ancho por 25 de hondo */}
      <path d={`M0,${top} H84 V126 H156 V${top} H240 V160 H0 Z`} fill={G} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      <path d="M12,74 l-1,-8 M24,74 l2,-9 M214,74 l-1,-8 M228,74 l2,-9" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
      {/* brasas y llama del lado del viento */}
      <ellipse cx={100} cy={122} rx={9} ry={4.2} fill={F} stroke="currentColor" strokeWidth={1.8} />
      <ellipse cx={140} cy={122} rx={9} ry={4.8} fill={F} stroke="currentColor" strokeWidth={1.8} />
      <ellipse cx={120} cy={123} rx={9} ry={4} fill={F} stroke="currentColor" strokeWidth={1.8} />
      <Flame x={120} y={118} s={1.4} />
      {/* palos vistos de punta sobre los dos bordes y la olla apoyada encima */}
      <LogEnd x={84} y={top - 6} r={6} />
      <LogEnd x={156} y={top - 6} r={6} />
      <path d={`M72,${top - 12} V${top - 38} H168 V${top - 12} Z`} fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
      <path d={`M72,${top - 32} h-8 M168,${top - 32} h8`} stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" />
    </g>
  );
}

function Apoyada() {
  const y0 = 126;
  const poleY = (x: number) => y0 + 2 - (x - 30) * 0.58;
  return (
    <g>
      <Ground y={y0} />
      {/* yesca debajo del palo, donde hay luz, con su llamita */}
      <Nest x={78} y={y0 - 5} rx={14} ry={6} />
      <Flame x={74} y={y0 - 8} s={0.65} />
      {/* astillas empinadas (~55°): arriba sobre el palo, abajo en el suelo del otro lado de la yesca */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const tx = 86 + i * 9;
        const ty = poleY(tx) + 3;
        const gx = tx + (y0 + 1 - ty) / 1.43;
        return <Stick key={i} x1={gx} y1={y0 + 1} x2={tx} y2={ty} w={2.8} />;
      })}
      {/* palo clavado a unos 30 grados */}
      <Stick x1={30} y1={y0 + 2} x2={200} y2={y0 - 97} w={7} />
      <Arrow x1={222} y1={34} x2={206} y2={62} />
    </g>
  );
}

function Cruz() {
  const cx = 120;
  const cy = 80;
  return (
    <g>
      <circle cx={cx} cy={cy} r={74} fill={G} stroke="currentColor" strokeWidth={2.5} />
      {/* cuatro brazos iguales, hundidos */}
      <rect x={cx - 48} y={cy - 6} width={96} height={12} fill="currentColor" fillOpacity={0.4} stroke="currentColor" strokeWidth={2.2} />
      <rect x={cx - 6} y={cy - 48} width={12} height={96} fill="currentColor" fillOpacity={0.4} stroke="currentColor" strokeWidth={2.2} />
      <rect x={cx - 6} y={cy - 6} width={12} height={12} fill={G} />
      {/* el aire corre por el brazo del lado del viento hasta el centro */}
      <Arrow x1={cx - 46} y1={cy} x2={cx - 18} y2={cy} />
      {/* yesca en el cruce y astillas en estrella vistas desde arriba */}
      <circle cx={cx} cy={cy} r={15} fill={T} stroke="currentColor" strokeWidth={2} />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <Stick key={a} x1={cx} y1={cy} x2={cx + 13 * Math.cos((a * Math.PI) / 180)} y2={cy + 13 * Math.sin((a * Math.PI) / 180)} w={2.6} />
      ))}
      <Flame x={cx} y={cy + 6} s={0.8} />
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
      {/* el fuego baja, pegado al costado de la pila */}
      <Arrow x1={186} y1={50} x2={186} y2={100} color={F} />
    </g>
  );
}

/* ---- Las 7 formas de encender ---- */

function Encendedor() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* corteza seca, nido de yesca y el armado (cono de astillas) esperando */}
      <rect x={118} y={y0 - 6} width={60} height={7} rx={3} fill={W} stroke="currentColor" strokeWidth={2.2} />
      <Nest x={146} y={y0 - 14} rx={22} ry={9} />
      <Stick x1={188} y1={y0 + 1} x2={204} y2={96} w={3} />
      <Stick x1={222} y1={y0 + 1} x2={206} y2={96} w={3} />
      <Stick x1={198} y1={y0 + 1} x2={205} y2={100} w={3} />
      {/* encendedor inclinado: la llama toca el borde de abajo de la yesca */}
      <g transform="translate(14 8) rotate(40 80 124)">
        <rect x={72} y={92} width={16} height={34} rx={4} fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={2.4} />
        <rect x={75} y={86} width={10} height={7} fill="currentColor" fillOpacity={0.5} stroke="currentColor" strokeWidth={2} />
      </g>
      <Flame x={126} y={118} s={1.2} />
    </g>
  );
}

function Fosforos() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* base del cono de astillas con la yesca */}
      <Stick x1={134} y1={y0 + 1} x2={160} y2={80} w={3} />
      <Stick x1={190} y1={y0 + 1} x2={162} y2={80} w={3} />
      <Stick x1={150} y1={y0 + 1} x2={161} y2={86} w={3} />
      <Nest x={162} y={y0 - 6} rx={20} ry={7} />
      {/* fósforo inclinado, cabeza hacia abajo, llama acercándose desde abajo */}
      <Stick x1={40} y1={46} x2={118} y2={104} w={3} />
      <circle cx={120} cy={106} r={4} fill={F} stroke="currentColor" strokeWidth={1.8} />
      <Flame x={126} y={116} s={1.0} />
      {/* caja con raspador y frasco con tapa */}
      <rect x={10} y={110} width={34} height={18} fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.2} />
      <rect x={10} y={110} width={34} height={5} fill="currentColor" fillOpacity={0.4} />
      <rect x={60} y={104} width={26} height={24} rx={4} fill="currentColor" fillOpacity={0.08} stroke="currentColor" strokeWidth={2.2} />
      <rect x={58} y={98} width={30} height={7} rx={2} fill={W} stroke="currentColor" strokeWidth={2.2} />
    </g>
  );
}

function Ferrocerio() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* hoja seca plana con el nido de yesca fina */}
      <path d="M96,128 Q150,112 214,128 Q150,134 96,128 Z" fill={G} stroke="currentColor" strokeWidth={2.2} />
      <Nest x={170} y={y0 - 7} rx={20} ry={7} />
      {/* barra con la punta apoyada en la hoja */}
      <Bar x1={30} y1={84} x2={150} y2={122} w={8} />
      {/* cuchillo con el lomo contra la barra */}
      <Bar x1={112} y1={112} x2={84} y2={66} w={5} />
      <Stick x1={84} y1={66} x2={72} y2={46} w={9} />
      <Spark x={140} y={112} />
      <Spark x={150} y={105} />
      <Spark x={156} y={114} />
      {/* se tira hacia atrás: paralela a la barra, alejándose de la yesca */}
      <Arrow x1={104} y1={116} x2={60} y2={102} />
    </g>
  );
}

function Lupa() {
  const y0 = 128;
  // sol, lente y punto de luz sobre una sola diagonal
  const sx = 210;
  const sy = 22;
  const px = 92;
  const py = 114;
  const dx = px - sx;
  const dy = py - sy;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy; // perpendicular a los rayos
  const ny = ux;
  const cx = sx + dx * 0.55;
  const cy = sy + dy * 0.55;
  const ang = (Math.atan2(ny, nx) * 180) / Math.PI - 90;
  const ks = [-14, 0, 14];
  const hx = cx + nx * 20;
  const hy = cy + ny * 20;
  return (
    <g>
      <Ground y={y0} />
      <circle cx={sx} cy={sy} r={10} fill={F} stroke="currentColor" strokeWidth={2.2} />
      <path d="M228,8 l5,-4 M236,24 h6 M190,6 l-4,-4 M228,40 l5,4 M210,4 v-5" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
      {/* tres rayos paralelos que entran y tres que salen convergiendo */}
      {ks.map((k) => {
        const lx = cx + nx * k;
        const ly = cy + ny * k;
        return (
          <g key={k} stroke={F} strokeWidth={2.2} strokeLinecap="round">
            <line x1={lx - ux * 84} y1={ly - uy * 84} x2={lx} y2={ly} />
            <line x1={lx} y1={ly} x2={px} y2={py} />
          </g>
        );
      })}
      {/* mango y lente de canto */}
      <Bar x1={hx} y1={hy} x2={hx + nx * 22} y2={hy + ny * 22} w={5} />
      <rect x={cx - 4} y={cy - 20} width={8} height={40} rx={4} transform={`rotate(${ang} ${cx} ${cy})`} fill="currentColor" fillOpacity={0.18} stroke="currentColor" strokeWidth={2.6} />
      <Nest x={px} y={y0 - 6} rx={24} ry={8} />
      <circle cx={px} cy={py} r={3.5} fill={F} stroke="currentColor" strokeWidth={1.6} />
      <path d="M94,110 q-6,-8 0,-14 q6,-6 0,-12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
    </g>
  );
}

function PilaLana() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      <Nest x={110} y={y0 - 6} rx={34} ry={8} />
      {/* pila de 9 V: bornes salidos (uno hexagonal y otro redondo) tocando la lana */}
      <rect x={90} y={22} width={40} height={50} rx={4} fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={2.6} />
      <rect x={95} y={72} width={8} height={14} fill="currentColor" fillOpacity={0.5} stroke="currentColor" strokeWidth={2} />
      <rect x={117} y={72} width={8} height={14} fill="currentColor" fillOpacity={0.5} stroke="currentColor" strokeWidth={2} />
      <polygon points="99,80 106,84 106,92 99,96 92,92 92,84" transform="translate(0 0)" fill={W} stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
      <circle cx={121} cy={91} r={6.5} fill="currentColor" fillOpacity={0.6} stroke="currentColor" strokeWidth={2} />
      {/* lana de acero: mata irregular y estirada */}
      <path
        d="M72,108 Q76,96 90,98 Q96,90 108,96 Q120,88 132,98 Q146,94 148,106 Q154,116 140,118 Q130,124 118,118 Q104,124 92,118 Q76,122 72,108 Z"
        fill={G}
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
      <path d="M80,108 q8,-8 16,0 t16,-2 t16,2 t14,-1 M84,114 q10,-6 20,0 t22,0 M92,102 q8,6 16,0 t18,2" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" />
      <circle cx={104} cy={98} r={3.4} fill={F} stroke="currentColor" strokeWidth={1.4} />
      <Spark x={86} y={92} />
      <Spark x={138} y={92} />
      <Spark x={112} y={90} />
      {/* advertencia: la pila de auto, tachada */}
      <rect x={186} y={100} width={34} height={22} rx={2} fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.2} />
      <rect x={192} y={95} width={6} height={5} fill="currentColor" />
      <rect x={208} y={95} width={6} height={5} fill="currentColor" />
      <path d="M180,92 L226,128 M226,92 L180,128" stroke={F} strokeWidth={3.4} strokeLinecap="round" />
    </g>
  );
}

function ArcoTaladro() {
  const y0 = 128;
  const dx = 136;
  return (
    <g>
      <Ground y={y0} />
      {/* tabla de fuego; la muesca y el corte en V en el borde */}
      <rect x={40} y={y0 - 8} width={110} height={8} fill={W} stroke="currentColor" strokeWidth={2.2} />
      <path d="M142,128 L148,120 L154,128" fill={G} stroke="currentColor" strokeWidth={2} />
      {/* bota pisando la tabla al lado del taladro */}
      <path d="M78,82 L96,82 L98,102 L112,106 Q120,108 120,114 L120,118 L78,118 Z" fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.4} strokeLinejoin="round" />
      <rect x={76} y={118} width={46} height={3} fill="currentColor" />
      <rect x={76} y={118} width={12} height={6} fill="currentColor" />
      {/* hoja con la brasa y el polvo humeante, debajo de la muesca en V */}
      <ellipse cx={160} cy={y0 - 2} rx={14} ry={3} fill={T} stroke="currentColor" strokeWidth={1.8} />
      <ellipse cx={156} cy={y0 - 4} rx={5} ry={2.2} fill="currentColor" fillOpacity={0.7} />
      <circle cx={156} cy={y0 - 6} r={2.2} fill={F} />
      <path d="M157,118 q-5,-7 0,-12 q5,-5 0,-10" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
      {/* arco: palo curvo y cuerda tensa */}
      <path d={`M60,90 Q${dx},52 212,90`} fill="none" stroke="currentColor" strokeWidth={7} strokeLinecap="round" />
      <path d={`M60,90 Q${dx},52 212,90`} fill="none" stroke={W} strokeWidth={4.4} strokeLinecap="round" />
      <line x1={60} y1={90} x2={dx - 9} y2={86} stroke="currentColor" strokeWidth={2} />
      <line x1={212} y1={90} x2={dx + 9} y2={94} stroke="currentColor" strokeWidth={2} />
      <Hand x={208} y={84} w={24} h={14} />
      {/* taladro vertical, vuelta de la cuerda con cruce, y cabezal */}
      <Stick x1={dx} y1={46} x2={dx} y2={y0 - 8} w={6} />
      <ellipse cx={dx} cy={90} rx={10} ry={6} fill="none" stroke="currentColor" strokeWidth={2.2} />
      <path d={`M${dx - 9},86 L${dx + 9},94 M${dx - 9},94 L${dx + 9},86`} stroke="currentColor" strokeWidth={2} />
      <rect x={dx - 12} y={38} width={24} height={9} rx={3} fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={2.2} />
      <Hand x={dx - 16} y={16} w={32} h={16} />
      {/* nido de yesca esperando */}
      <Nest x={212} y={y0 - 5} rx={15} ry={6} />
    </g>
  );
}

function Pedernal() {
  const y0 = 128;
  // Eslabón de encender: «C» abierta y chata vista de frente (barra recta abajo, que es la que pega, y las puntas enruladas hacia arriba),
  // sin mano. Roza la ARISTA de la piedra (la esquina de arriba a la derecha) con un golpe de costado, hacia abajo y afuera; la tela
  // carbonizada va justo sobre esa arista para recibir las chispas (revisión del crítico, 2026-11-30).
  const striker = 'M136,66 H186 M136,66 q-11,0 -11,-11 q0,-9 9,-9 M186,66 q11,0 11,-11 q0,-9 -9,-9';
  return (
    <g>
      <Ground y={y0} />
      {/* piedra (pedernal, cuarzo) con una arista bien marcada arriba a la derecha */}
      <path d="M46,127 L58,98 L100,92 L128,84 L138,127 Z" fill={G} stroke="currentColor" strokeWidth={2.6} strokeLinejoin="miter" />
      <path d="M100,92 L128,84" stroke="currentColor" strokeWidth={4} strokeLinecap="round" />
      {/* tela carbonizada apoyada sobre la arista */}
      <path d="M106,86 L124,80 L126,85 L108,91 Z" fill="currentColor" fillOpacity={0.9} stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" />
      {/* el eslabón, inclinado, con la barra de abajo pasando por la arista */}
      <g transform="rotate(28 136 66) translate(-6 14)">
        <path d={striker} fill="none" stroke="currentColor" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
        <path d={striker} fill="none" stroke={T} strokeOpacity={0.55} strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {/* el golpe: una curva corta que pasa rozando la arista, de arriba hacia abajo y hacia afuera */}
      <path d="M150,44 Q150,74 140,96" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" />
      <polyline points="134,88 140,97 146,89" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      {/* chispas desde la arista hacia la tela */}
      <Spark x={118} y={76} />
      <Spark x={110} y={72} />
      <Spark x={124} y={70} />
      {/* nido de yesca para pasar la tela encendida */}
      <Nest x={200} y={y0 - 8} rx={22} ry={8} />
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
  encendedor: Encendedor,
  fosforos: Fosforos,
  ferrocerio: Ferrocerio,
  lupa: Lupa,
  'pila-lana': PilaLana,
  'arco-taladro': ArcoTaladro,
  pedernal: Pedernal,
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
