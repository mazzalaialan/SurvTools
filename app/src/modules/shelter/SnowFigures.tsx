/** Dibujos de Refugios: grupo «Snow». Ver las convenciones en `ShelterFigure.tsx` y las piezas en `ShelterParts.tsx`. */
import type { ReactElement } from 'react';
import { Flame } from '../fire/FireFigure';
import { Ground, SNOW, TARP, WOOD, Wind } from './ShelterParts';

const SW = 2;
/** Aire adentro de un corte: color de la tarjeta, distinto de la nieve en los tres temas. */
const AIR = { fill: 'var(--surface)', stroke: 'currentColor', strokeWidth: SW, strokeLinejoin: 'round' as const };
const PERSON = TARP;

/** Persona acostada, con la cabeza a la izquierda. */
function Lying({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <line x1={x + 8} y1={y - 5} x2={x + 38} y2={y - 5} stroke="currentColor" strokeWidth={9} strokeLinecap="round" />
      <line x1={x + 8} y1={y - 5} x2={x + 38} y2={y - 5} stroke={PERSON} strokeWidth={5} strokeLinecap="round" />
      <circle cx={x + 2} cy={y - 6} r={5.5} fill={PERSON} stroke="currentColor" strokeWidth={SW} />
    </g>
  );
}

/** Palo con bandana para marcar el refugio. */
function Flag({ x, y = 130, h = 40 }: { x: number; y?: number; h?: number }) {
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={y - h} stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
      <path d={`M${x},${y - h} h-14 l4,5 l-4,5 h14`} fill={TARP} stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
    </g>
  );
}

/** Respiradero: un palo/caño que atraviesa el techo y sobresale. */
function Vent({ x, top, bottom }: { x: number; top: number; bottom: number }) {
  return (
    <g strokeLinecap="round">
      <line x1={x} y1={top} x2={x} y2={bottom} stroke="currentColor" strokeWidth={5} />
      <line x1={x} y1={top} x2={x} y2={bottom} stroke={WOOD} strokeWidth={2.4} />
    </g>
  );
}

/** Flecha corta hacia abajo: el aire frío baja a la entrada. */
function Down({ x, y }: { x: number; y: number }) {
  return <path d={`M${x},${y} v14 m-4,-4 l4,4 l4,-4`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" opacity={0.8} />;
}

/** Cota de espesor: línea vertical con topes. */
function Cota({ x, y1, y2 }: { x: number; y1: number; y2: number }) {
  return <path d={`M${x},${y1} V${y2} M${x - 4},${y1} h8 M${x - 4},${y2} h8`} fill="none" stroke="currentColor" strokeWidth={1.4} />;
}

/** Mochila (tapa la entrada). */
function Pack({ x, y, h = 22 }: { x: number; y: number; h?: number }) {
  return <rect x={x} y={y - h} width={16} height={h} rx={4} fill={TARP} stroke="currentColor" strokeWidth={SW} />;
}

/** Corte de nieve de una trinchera: nieve de y=70 a 130 con la zanja (1 m de hondo para ~2,5 m). */
function Slab() {
  return <rect x={8} y={70} width={224} height={60} fill={SNOW} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />;
}

function Trinchera() {
  return (
    <g>
      <Slab />
      <path d="M60,70 V128 H200 V70 Z" {...AIR} />
      <path d="M62,124 h136" stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
      <Lying x={104} y={122} />
      <Pack x={62} y={124} h={30} />
      {/* techo: troncos cruzados con ramas y poca nieve */}
      <rect x={54} y={62} width={152} height={9} rx={2} fill={WOOD} stroke="currentColor" strokeWidth={SW} />
      {[72, 90, 108, 126, 144, 162, 180, 196].map((x) => (
        <line key={x} x1={x} y1={62} x2={x} y2={71} stroke="currentColor" strokeWidth={1.2} />
      ))}
      <path d="M54,62 Q130,48 206,62 Z" fill={SNOW} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <Vent x={172} top={38} bottom={72} />
      <Flag x={224} y={70} h={34} />
      <Ground />
    </g>
  );
}

function TarpTrinchera() {
  return (
    <g>
      <Slab />
      <path d="M66,70 V128 H194 V70 Z" {...AIR} />
      <path d="M68,124 h124" stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
      <Lying x={108} y={122} />
      <Pack x={68} y={124} h={30} />
      {/* tarp plano y tenso al ras de la nieve, con poca nieve encima */}
      <rect x={42} y={65} width={176} height={5} fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <path d="M90,65 Q130,56 170,65 Z" fill={SNOW} stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
      {/* anclajes: cuerda a un «muerto» (palo enterrado) a cada lado */}
      <path d="M42,67 L34,92" stroke="currentColor" strokeWidth={1.6} />
      <path d="M218,67 L226,92" stroke="currentColor" strokeWidth={1.6} />
      <rect x={6} y={91} width={22} height={5} rx={2} fill={WOOD} stroke="currentColor" strokeWidth={1.6} />
      <rect x={214} y={91} width={22} height={5} rx={2} fill={WOOD} stroke="currentColor" strokeWidth={1.6} />
      <Vent x={174} top={40} bottom={72} />
      <Ground />
    </g>
  );
}

/** Cueva: se cava en un banco de nieve en pendiente (asimétrico); gran escalón del túnel a la plataforma. */
function CuevaNieve() {
  return (
    <g>
      <path d="M8,130 L36,110 Q90,34 170,26 L228,26 V130 Z" fill={SNOW} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <path d="M26,130 V116 H62 V86 Q62,66 120,64 Q186,66 186,84 V94 H104 V130 Z" {...AIR} />
      <path d="M62,92 h38" stroke={WOOD} strokeWidth={0} />
      <Lying x={112} y={93} />
      <Down x={40} y={100} />
      <Vent x={132} top={30} bottom={72} />
      <Cota x={204} y1={26} y2={66} />
      <Flag x={214} y={26} h={22} />
      <Ground />
    </g>
  );
}

/** Quinzhee: montículo bajo y ancho, base redonda, túnel corto; palitos que marcan el espesor. */
function Quinzhee() {
  const cx = 128;
  const sticks = [25, 45, 66, 90, 114, 134].map((deg) => {
    const t = (deg * Math.PI) / 180;
    const px = (k: number) => cx + 102 * k * Math.cos(t);
    const py = (k: number) => 130 - 94 * k * Math.sin(t);
    return `M${px(1.04).toFixed(1)},${py(1.04).toFixed(1)} L${px(0.62).toFixed(1)},${py(0.62).toFixed(1)}`;
  });
  return (
    <g>
      <rect x={10} y={98} width={30} height={32} rx={6} fill={SNOW} stroke="currentColor" strokeWidth={SW} />
      <path d="M26,130 A102,94 0 0 1 230,130 Z" fill={SNOW} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <path d="M10,130 V112 H66 V102 C66,88 92,84 124,84 C158,84 188,88 188,102 V110 H90 V130 Z" {...AIR} />
      {sticks.map((d) => (
        <g key={d} strokeLinecap="round" fill="none">
          <path d={d} stroke="currentColor" strokeWidth={4} />
          <path d={d} stroke={WOOD} strokeWidth={1.8} />
        </g>
      ))}
      <Lying x={98} y={110} />
      <Down x={22} y={80} />
      <Cota x={128} y1={36} y2={84} />
      <Flag x={236} y={130} h={30} />
      <Ground />
    </g>
  );
}

/** Iglú: cúpula de bloques en hiladas en espiral; pared fina, piso elevado, entrada baja. */
function Iglu() {
  const dome = 'M36,130 A92,84 0 0 1 220,130 Z';
  const rows = [122, 110, 98, 86, 74, 62, 52];
  return (
    <g>
      <defs>
        <clipPath id="iglu-dome">
          <path d={dome} />
        </clipPath>
      </defs>
      <rect x={14} y={104} width={40} height={26} rx={4} fill={SNOW} stroke="currentColor" strokeWidth={SW} />
      <path d={dome} fill={SNOW} />
      <g clipPath="url(#iglu-dome)" stroke="currentColor" strokeWidth={1.3} opacity={0.8}>
        {rows.map((y, i) => (
          <g key={y}>
            {/* hilada en espiral: sube suave de izquierda a derecha */}
            <line x1={0} y1={y + 6} x2={240} y2={y - 6} />
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => {
              const x = 10 + k * 26 + (i % 2 ? 13 : 0);
              const yy = y + 6 - (x / 240) * 12;
              return <line key={k} x1={x} y1={yy} x2={x} y2={yy - 12} />;
            })}
          </g>
        ))}
      </g>
      <path d={dome} fill="none" stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <path d="M14,130 V114 H54 V100 Q54,60 128,58 Q204,60 204,100 V110 H80 V130 Z" {...AIR} />
      <Lying x={104} y={109} />
      <Down x={28} y={86} />
      <Vent x={132} top={34} bottom={60} />
      <Ground />
    </g>
  );
}

/** Pozo de árbol: hueco alrededor del tronco, ramas bajas de techo, tarp de cobertor. */
function PozoArbol() {
  return (
    <g>
      <rect x={8} y={84} width={224} height={46} fill={SNOW} stroke="currentColor" strokeWidth={SW} />
      <path d="M56,84 V126 H184 V84 Z" {...AIR} />
      <rect x={115} y={34} width={10} height={92} fill={WOOD} stroke="currentColor" strokeWidth={SW} />
      {([
        [120, 26, 28, 50],
        [120, 40, 40, 66],
        [120, 54, 52, 80],
      ] as [number, number, number, number][]).map(([cx, top, hw, bot]) => (
        <path key={top} d={`M${cx},${top} L${cx + hw},${bot} H${cx - hw} Z`} fill={TARP} fillOpacity={0.55} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      ))}
      <path d="M62,122 l8,-4 l8,4 l8,-4 l8,4 M150,122 l8,-4 l8,4 l8,-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      {/* persona sentada contra el tronco (a la izquierda) */}
      <circle cx={104} cy={100} r={5} fill={PERSON} stroke="currentColor" strokeWidth={SW} />
      <line x1={106} y1={108} x2={106} y2={119} stroke="currentColor" strokeWidth={9} strokeLinecap="round" />
      <line x1={106} y1={108} x2={106} y2={119} stroke={PERSON} strokeWidth={5} strokeLinecap="round" />
      <line x1={104} y1={122} x2={80} y2={122} stroke="currentColor" strokeWidth={9} strokeLinecap="round" />
      <line x1={104} y1={122} x2={80} y2={122} stroke={PERSON} strokeWidth={5} strokeLinecap="round" />
      {/* tarp de cobertor sobre la mitad de la boca, apoyado en una rama y en la nieve */}
      <polygon points="118,78 52,84 52,88 118,83" fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      {/* riesgo: pozo natural donde caerse de cabeza */}
      <path d="M194,84 q10,22 22,0" fill="var(--surface)" stroke="currentColor" strokeWidth={SW} strokeDasharray="4 3" />
      <path d="M205,56 v20 m-6,-6 l6,6 l6,-6" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      <Ground />
    </g>
  );
}

/** Muro de viento: pared alta de bloques; el viento pasa por encima; atrás la carpa y la cocina. Arriba a la derecha, la planta. */
function MuroViento() {
  const courses = [88, 102, 116];
  return (
    <g>
      <path d="M8,62 H38 C56,62 56,42 100,42 C130,42 144,56 156,66" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" opacity={0.75} />
      <path d="M148,68 l9,0 l-4,-8" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" opacity={0.75} />
      <Wind x={8} y={84} />
      <rect x={46} y={72} width={28} height={58} fill={SNOW} stroke="currentColor" strokeWidth={SW} />
      {courses.map((y, i) => (
        <g key={y} stroke="currentColor" strokeWidth={1.3} opacity={0.8}>
          <line x1={46} y1={y} x2={74} y2={y} />
          <line x1={i % 2 ? 53 : 66} y1={y} x2={i % 2 ? 53 : 66} y2={y - 14} />
        </g>
      ))}
      <polygon points="150,130 190,74 230,130" fill={TARP} stroke="currentColor" strokeWidth={SW} strokeLinejoin="round" />
      <path d="M190,74 L190,130" stroke="currentColor" strokeWidth={1.4} opacity={0.6} />
      <rect x={110} y={118} width={16} height={12} rx={2} fill="var(--surface)" stroke="currentColor" strokeWidth={SW} />
      <Flame x={118} y={118} s={0.5} />
      <path d="M74,138 H150 M74,134 v8 M150,134 v8" fill="none" stroke="currentColor" strokeWidth={1.4} />
      {/* planta: muro curvo, carpa y viento */}
      <rect x={170} y={6} width={60} height={42} rx={4} fill="var(--surface)" stroke="currentColor" strokeWidth={1.2} />
      <path d="M186,14 Q178,27 186,40" fill="none" stroke="currentColor" strokeWidth={5} strokeLinecap="round" />
      <rect x={206} y={20} width={16} height={14} fill={TARP} stroke="currentColor" strokeWidth={1.4} />
      <path d="M174,27 h6 m-3,-3 l3,3 l-3,3" fill="none" stroke="currentColor" strokeWidth={1.2} />
      <Ground />
    </g>
  );
}

export const SNOW_FIGURES: Record<string, () => ReactElement> = {
  trinchera: Trinchera,
  'cueva-nieve': CuevaNieve,
  quinzhee: Quinzhee,
  iglu: Iglu,
  'pozo-arbol': PozoArbol,
  'muro-viento': MuroViento,
  'tarp-trinchera': TarpTrinchera,
};
