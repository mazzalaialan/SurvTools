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


/** Mano simplificada: bloque redondeado y un pulgar. */
function Hand({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <g fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round">
      <rect x={x} y={y} width={w} height={h} rx={Math.min(w, h) / 2.4} />
      <ellipse cx={x + w * 0.3} cy={y + h} rx={w * 0.22} ry={h * 0.18} />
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
      {/* capa interior fina */}
      {(
        [
          [68, 118, 40],
          [80, 121, 37],
          [90, 122, 36],
          [172, 122, 40],
          [160, 124, 37],
          [150, 123, 36],
        ] as [number, number, number][]
      ).map(([x, tx, ty], i) => (
        <Stick key={i} x1={x} y1={y0 + 1} x2={tx} y2={ty} w={2.6} />
      ))}
      <Nest x={120} y={y0 - 5} rx={15} ry={7} />
      <Flame x={120} y={y0 - 8} s={1.15} />
      {/* capa exterior, más gruesa (el hueco del medio queda libre) */}
      <Stick x1={52} y1={y0 + 2} x2={115} y2={48} w={6.5} />
      <Stick x1={70} y1={y0 + 3} x2={124} y2={44} w={6.5} />
      <Stick x1={188} y1={y0 + 2} x2={125} y2={48} w={6.5} />
      <Stick x1={170} y1={y0 + 3} x2={116} y2={44} w={6.5} />
      <Arrow x1={8} y1={118} x2={100} y2={120} />
    </g>
  );
}

function Cabana() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* adentro: cono de astillas, yesca y llama (se ven por el hueco) */}
      <Stick x1={106} y1={y0 - 2} x2={120} y2={86} w={3} />
      <Stick x1={134} y1={y0 - 2} x2={121} y2={86} w={3} />
      <Stick x1={114} y1={y0 - 2} x2={120} y2={90} w={3} />
      <Nest x={120} y={y0 - 5} rx={14} ry={5} />
      <Flame x={120} y={y0 - 7} s={1.25} />
      <LogEnd x={70} y={119} r={9} />
      <LogEnd x={170} y={119} r={9} />
      {/* nivel 2: dos tramos con la ventana al medio (corte) */}
      <Stick x1={64} y1={103} x2={100} y2={103} w={13} />
      <Stick x1={140} y1={103} x2={176} y2={103} w={13} />
      <LogEnd x={70} y={88} r={8} />
      <LogEnd x={170} y={88} r={8} />
      <Stick x1={64} y1={74} x2={176} y2={74} w={12} />
      <LogEnd x={70} y={60} r={7.5} />
      <LogEnd x={170} y={60} r={7.5} />
      <Stick x1={64} y1={47} x2={176} y2={47} w={10} />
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
      <Nest x={70} y={y0 - 5} rx={17} ry={7} />
      {/* palo clavado a unos 30 grados */}
      <Stick x1={30} y1={y0 + 2} x2={200} y2={y0 - 97} w={7} />
      {/* astillas juntas, apoyadas sobre el palo y cruzándolo, como techo de una sola agua */}
      {[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const tx = 54 + i * 5;
        return <Stick key={i} x1={tx + 44} y1={y0 + 1} x2={tx} y2={poleY(tx) - 7} w={2.8} />;
      })}
      <Arrow x1={222} y1={34} x2={206} y2={62} />
    </g>
  );
}

function Cruz() {
  return (
    <g>
      <ellipse cx={120} cy={88} rx={108} ry={64} fill={G} stroke="currentColor" strokeWidth={2.5} />
      {/* los dos surcos hundidos: piso oscuro y la pared del fondo sombreada */}
      <path d="M40,80 L200,80 L206,100 L34,100 Z" fill="currentColor" fillOpacity={0.35} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M40,80 L200,80 L199,86 L41,86 Z" fill="currentColor" fillOpacity={0.55} />
      <path d="M110,44 L130,44 L142,134 L98,134 Z" fill="currentColor" fillOpacity={0.35} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M110,44 L116,44 L116,134 L98,134 Z" fill="currentColor" fillOpacity={0.55} />
      {/* el aire corre por el surco y pasa bajo la yesca */}
      <Arrow x1={14} y1={94} x2={110} y2={94} />
      {/* yesca en el cruce, algo elevada, y pirámide de astillas */}
      <Nest x={120} y={84} rx={19} ry={7} />
      <Stick x1={106} y1={86} x2={121} y2={48} w={3.2} />
      <Stick x1={136} y1={86} x2={123} y2={48} w={3.2} />
      <Stick x1={113} y1={88} x2={119} y2={52} w={3.2} />
      <Stick x1={129} y1={88} x2={124} y2={52} w={3.2} />
      <Flame x={122} y={54} s={1.0} />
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
      {/* encendedor inclinado, con la llama sobre la yesca */}
      <g transform="rotate(40 80 124)">
        <rect x={72} y={92} width={16} height={34} rx={4} fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={2.4} />
        <rect x={75} y={86} width={10} height={7} fill="currentColor" fillOpacity={0.5} stroke="currentColor" strokeWidth={2} />
      </g>
      <Flame x={110} y={106} s={1.2} />
      <Hand x={50} y={102} w={30} h={20} />
      {/* la otra mano hace techo contra el viento */}
      <path d="M96,86 Q116,56 140,86 Z" fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.4} strokeLinejoin="round" />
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
      <Stick x1={50} y1={52} x2={118} y2={104} w={3} />
      <circle cx={120} cy={106} r={4} fill={F} stroke="currentColor" strokeWidth={1.8} />
      <Flame x={126} y={116} s={1.0} />
      <Hand x={26} y={34} w={30} h={22} />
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
      {/* cuchillo con el lomo contra la barra, tirando hacia atrás */}
      <Bar x1={112} y1={112} x2={84} y2={66} w={5} />
      <Stick x1={84} y1={66} x2={72} y2={46} w={9} />
      <Hand x={48} y={24} w={30} h={20} />
      <Spark x={140} y={112} />
      <Spark x={150} y={105} />
      <Spark x={156} y={114} />
      <Arrow x1={104} y1={52} x2={62} y2={72} />
    </g>
  );
}

function Lupa() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* el sol y sus rayos hacia la lupa */}
      <circle cx={208} cy={26} r={11} fill={F} stroke="currentColor" strokeWidth={2.2} />
      <path d="M208,6 v-0 M226,10 l4,-4 M232,26 h6 M190,10 l-4,-4 M226,42 l4,4" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
      <path d="M196,36 L150,56 M200,40 L158,78 M204,42 L164,84" stroke={F} strokeWidth={2.2} strokeLinecap="round" />
      {/* lupa con la mano, a 10 o 15 cm de la yesca */}
      <Bar x1={100} y1={82} x2={76} y2={104} w={6} />
      <Hand x={44} y={100} w={32} h={18} />
      <circle cx={124} cy={60} r={26} fill="currentColor" fillOpacity={0.1} stroke="currentColor" strokeWidth={3} />
      {/* los rayos convergen en un punto sobre la yesca */}
      <path d="M108,84 L128,114 M124,86 L128,114 M142,80 L128,114" stroke={F} strokeWidth={2.2} strokeLinecap="round" />
      <Nest x={128} y={y0 - 6} rx={24} ry={8} />
      <circle cx={128} cy={y0 - 12} r={3.5} fill={F} stroke="currentColor" strokeWidth={1.6} />
      <path d="M130,112 q-6,-8 0,-14 q6,-6 0,-12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
    </g>
  );
}

function PilaLana() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      <Nest x={120} y={y0 - 7} rx={30} ry={8} />
      {/* pila de 9 V con los dos bornes tocando la lana de acero */}
      <rect x={102} y={28} width={36} height={52} rx={4} fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={2.6} />
      <rect x={108} y={80} width={9} height={8} fill="currentColor" fillOpacity={0.5} stroke="currentColor" strokeWidth={2} />
      <circle cx={131} cy={85} r={5} fill="currentColor" fillOpacity={0.5} stroke="currentColor" strokeWidth={2} />
      <Hand x={94} y={22} w={52} h={20} />
      {/* bola de lana de acero */}
      <circle cx={120} cy={101} r={15} fill={G} stroke="currentColor" strokeWidth={2.4} />
      <path d="M108,98 q12,-8 24,2 M107,106 q14,-6 26,0 M112,112 q8,-6 18,-2" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
      <circle cx={122} cy={92} r={3.5} fill={F} stroke="currentColor" strokeWidth={1.4} />
      <Spark x={100} y={90} />
      <Spark x={140} y={94} />
      <Spark x={106} y={84} />
    </g>
  );
}

function ArcoTaladro() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* tabla de fuego con la muesca y el corte en V; el pie arriba de la tabla */}
      <rect x={30} y={y0 - 8} width={120} height={8} fill={W} stroke="currentColor" strokeWidth={2.2} />
      <path d="M118,128 L124,120 L130,128" fill="none" stroke="currentColor" strokeWidth={2} />
      <path d="M28,124 L28,104 Q28,98 38,98 L76,98 L76,120 L28,124 Z" fill="currentColor" fillOpacity={0.14} stroke="currentColor" strokeWidth={2.4} strokeLinejoin="round" />
      {/* polvo humeante bajo la V, sobre una hoja */}
      <ellipse cx={139} cy={y0 - 3} rx={9} ry={3} fill="currentColor" fillOpacity={0.7} stroke="currentColor" strokeWidth={1.6} />
      <circle cx={139} cy={y0 - 6} r={2.4} fill={F} />
      <path d="M140,118 q-5,-7 0,-12 q5,-5 0,-10" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
      {/* arco: palo curvo y cuerda tensa con una vuelta al taladro */}
      <path d="M52,90 Q124,56 200,90" fill="none" stroke={W} strokeWidth={5} strokeLinecap="round" />
      <path d="M52,90 Q124,56 200,90" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeDasharray="0.1 9999" />
      <line x1={52} y1={90} x2={200} y2={90} stroke="currentColor" strokeWidth={2} />
      <Hand x={196} y={82} w={28} h={18} />
      {/* taladro vertical y cabezal */}
      <Stick x1={120} y1={46} x2={120} y2={y0 - 8} w={6} />
      <ellipse cx={120} cy={90} rx={7} ry={3} fill="none" stroke="currentColor" strokeWidth={2} />
      <rect x={108} y={38} width={24} height={9} rx={3} fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={2.2} />
      <Hand x={104} y={14} w={32} h={20} />
      {/* nido de yesca esperando */}
      <Nest x={196} y={y0 - 5} rx={18} ry={6} />
    </g>
  );
}

function Pedernal() {
  const y0 = 128;
  return (
    <g>
      <Ground y={y0} />
      {/* piedra con el borde filoso hacia arriba, entre los dedos, y la tela carbonizada encima */}
      <path d="M62,108 L72,84 L112,80 L126,100 L118,112 Z" fill={G} stroke="currentColor" strokeWidth={2.6} strokeLinejoin="round" />
      <rect x={82} y={76} width={22} height={7} rx={2} fill="currentColor" fillOpacity={0.85} stroke="currentColor" strokeWidth={1.6} />
      <Hand x={52} y={104} w={36} h={20} />
      {/* eslabón de acero curvado golpeando hacia abajo */}
      <path d="M176,44 Q150,44 108,72" fill="none" stroke="currentColor" strokeWidth={11} strokeLinecap="round" />
      <path d="M176,44 Q150,44 108,72" fill="none" stroke={G} strokeWidth={8} strokeLinecap="round" />
      <Hand x={174} y={28} w={32} h={22} />
      <Spark x={98} y={68} />
      <Spark x={112} y={64} />
      <Spark x={90} y={74} />
      <Spark x={106} y={58} />
      {/* nido de yesca con un punto rojo ya prendido */}
      <Nest x={196} y={y0 - 8} rx={22} ry={8} />
      <circle cx={196} cy={y0 - 13} r={3.4} fill={F} stroke="currentColor" strokeWidth={1.4} />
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
