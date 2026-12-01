/** Dibujos de Refugios: grupo «Other». Ver las convenciones en `ShelterFigure.tsx` y las piezas en `ShelterParts.tsx`. */
import type { ReactElement } from 'react';
import { Stick, LogEnd } from '../fire/FireFigure';
import { Ground, Trunk, Cord, Stake, Tarp, Wind, TARP, WOOD, GROUND, SNOW } from './ShelterParts';

const INK = 'currentColor';

/** Persona acostada de costado: cuerpo redondeado y cabeza a la derecha (`x` = pies, `y` = piso). */
function Lying({ x, y, len = 46 }: { x: number; y: number; len?: number }) {
  return (
    <g stroke={INK} strokeWidth={1.8} fill={INK} fillOpacity={0.2} strokeLinejoin="round">
      <rect x={x} y={y - 11} width={len - 8} height={10} rx={5} />
      <circle cx={x + len - 4} cy={y - 7} r={5.5} />
    </g>
  );
}

/** Colchón de hojas / ramitas: banda irregular de `x1` a `x2`. */
function Bed({ x1, x2, y }: { x1: number; x2: number; y: number }) {
  const n = Math.max(2, Math.round((x2 - x1) / 8));
  let d = `M${x1},${y}`;
  for (let i = 0; i < n; i++) d += ` q${(x2 - x1) / n / 2},-5 ${(x2 - x1) / n},0`;
  return <path d={d} fill={WOOD} fillOpacity={0.55} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />;
}

/** Capa de hojas con escamas en una banda inclinada (de (ax,ay) a (bx,by), de espesor t hacia arriba). */
function Thatch({ ax, ay, bx, by, t }: { ax: number; ay: number; bx: number; by: number; t: number }) {
  const sc = [0.15, 0.35, 0.55, 0.75, 0.92].map((k) => ({ x: ax + (bx - ax) * k, y: ay + (by - ay) * k }));
  return (
    <g>
      <polygon points={`${ax},${ay} ${ax},${ay - t} ${bx},${by - t} ${bx},${by}`} fill={WOOD} fillOpacity={0.5} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <g stroke={INK} strokeWidth={1.3} fill="none" strokeLinecap="round" opacity={0.8}>
        {sc.flatMap(({ x, y }, i) => [
          <path key={`a${i}`} d={`M${x - 7},${y - t * 0.3} q7,6 14,0`} />,
          <path key={`b${i}`} d={`M${x - 3},${y - t * 0.75} q7,6 14,0`} />,
        ])}
      </g>
    </g>
  );
}

function ChozaHojarasca() {
  const hojas: { x: number; y: number }[] = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 15; c++) hojas.push({ x: 26 + c * 13 + (r % 2) * 6, y: 62 + r * 9 });
  return (
    <g>
      <Ground />
      <defs>
        <clipPath id="hh-clip">
          <path d="M22,130 Q40,108 82,92 Q130,72 176,66 Q206,66 206,92 L206,130 Z" />
        </clipPath>
      </defs>
      {/* tocón que sostiene la cumbrera en el extremo alto */}
      <path d="M204,130 L205,92 L214,90 L216,130 Z" fill={WOOD} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      {/* manto MUY grueso de hojas y ramas: tapa la cumbrera y las costillas */}
      <path d="M22,130 Q40,108 82,92 Q130,72 176,66 Q206,66 206,92 L206,130 Z" fill={WOOD} fillOpacity={0.5} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
      <g clipPath="url(#hh-clip)" stroke={INK} strokeWidth={1.3} fill="none" strokeLinecap="round" opacity={0.8}>
        {hojas.map(({ x, y }, i) => (
          <path key={i} d={i % 3 === 0 ? `M${x},${y} q5,-6 10,-1 M${x + 3},${y} l6,4` : `M${x},${y} q5,5 10,0 M${x + 2},${y - 3} l5,-4`} />
        ))}
      </g>
      {/* ramas sueltas que sobresalen */}
      <path d="M60,104 l-8,-6 M96,86 l-6,-8 M150,70 l-3,-8 M120,76 l-8,-6" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
      {/* corte: la cavidad justa para el cuerpo, sobre un colchón */}
      <path d="M92,130 L96,112 Q130,98 176,96 L176,130 Z" fill="var(--surface)" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      <path d="M92,130 L96,112 Q130,98 176,96 L176,130 Z" fill={INK} fillOpacity={0.12} />
      <Bed x1={98} x2={176} y={128} />
      <Lying x={106} y={124} len={56} />
      {/* entrada baja en el extremo alto, con el montón de hojas listo para cerrarla */}
      <path d="M176,130 L176,100 Q192,96 206,102 L206,130 Z" fill="var(--surface)" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      <path d="M176,130 L176,100 Q192,96 206,102 L206,130 Z" fill={INK} fillOpacity={0.12} />
      <path d="M180,130 Q184,116 196,118 Q206,120 208,130 Z" fill={WOOD} fillOpacity={0.55} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
      <Wind x={10} y={30} />
    </g>
  );
}

function CobertizoRamas() {
  const palos = [0, 1, 2, 3, 4, 5, 6];
  return (
    <g>
      <Ground />
      <Trunk x={206} top={22} w={12} />
      <Trunk x={176} top={34} w={10} />
      {/* palo horizontal entre los dos árboles */}
      <Stick x1={176} y1={62} x2={206} y2={62} w={5} />
      {/* palos inclinados hasta el suelo del lado del viento */}
      {palos.map((i) => (
        <Stick key={i} x1={174 - i * 1} y1={62 + i * 1} x2={46 + i * 12} y2={130} w={3} />
      ))}
      <Stick x1={176} y1={62} x2={42} y2={130} w={4} />
      {/* ramas y hojas en capas, como tejas */}
      <Thatch ax={48} ay={130} bx={174} by={63} t={14} />
      {/* colchón y persona */}
      <Bed x1={106} x2={176} y={128} />
      <Lying x={118} y={124} len={52} />
      <Wind x={10} y={36} />
    </g>
  );
}

function RefugiosNaturales() {
  return (
    <g>
      <Ground />
      {/* alero de roca: saliente de caras planas y borde romo, que cubre a la persona */}
      <path d="M236,8 L236,130 L206,130 L206,68 L122,64 L108,58 L104,40 L152,20 Z" fill={INK} fillOpacity={0.2} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <path d="M160,30 L172,48 L166,60 M214,70 L222,100" stroke={INK} strokeWidth={1.3} fill="none" opacity={0.65} strokeLinecap="round" />
      {/* piedras flojas colgando del borde, fuera del contorno, y la flecha de peligro */}
      <g fill={INK} fillOpacity={0.12} stroke={INK} strokeWidth={1.8} strokeLinejoin="round">
        <path d="M96,40 l7,-3 l3,6 l-5,5 l-6,-3 Z" />
        <path d="M112,28 l8,-4 l4,6 l-6,5 l-7,-2 Z" />
        <path d="M132,20 l7,-5 l6,4 l-2,7 l-8,1 Z" />
      </g>
      <path d="M116,72 v16 m-5,-6 l5,7 l5,-7" stroke={INK} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {/* pared de ramas al frente, del lado del viento */}
      <Thatch ax={42} ay={130} bx={96} by={64} t={10} />
      {[0, 1, 2, 3].map((i) => (
        <Stick key={i} x1={96 - i * 3} y1={64 + i * 2} x2={44 + i * 12} y2={130} w={3} />
      ))}
      <Bed x1={116} x2={196} y={128} />
      <Lying x={130} y={124} len={52} />
      <Wind x={10} y={34} />
    </g>
  );
}

function MantaVivac() {
  return (
    <g>
      <Ground />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <Stick key={i} x1={30 + i * 18} y1={128} x2={50 + i * 18} y2={114} w={4} />
      ))}
      <Stick x1={30} y1={116} x2={214} y2={116} w={4} />
      <rect x={196} y={76} width={26} height={34} rx={8} fill={WOOD} stroke={INK} strokeWidth={2} />
      <path d="M201,92 h16 M209,76 v-4" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
      {/* capullo plateado: gris claro con brillo */}
      <path d="M30,100 Q30,70 62,68 L168,68 Q196,70 196,92 Q196,114 168,114 L62,114 Q30,114 30,100 Z" fill="var(--surface)" stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M30,100 Q30,70 62,68 L168,68 Q196,70 196,92 Q196,114 168,114 L62,114 Q30,114 30,100 Z" fill={INK} fillOpacity={0.18} />
      <path d="M52,74 L120,72 M60,78 L100,77" stroke="var(--surface)" strokeWidth={3} strokeLinecap="round" opacity={0.9} />
      {/* cuerpo adentro y arrugas */}
      <rect x={44} y={82} width={118} height={22} rx={11} fill={INK} fillOpacity={0.22} stroke={INK} strokeWidth={1.4} strokeDasharray="4 3" />
      <g stroke={INK} strokeWidth={1.3} fill="none" strokeLinecap="round" opacity={0.7}>
        <path d="M70,108 q8,3 14,0 t14,0 t14,0 M118,72 q6,3 12,0" />
      </g>
      {/* calor del cuerpo que rebota hacia adentro */}
      <g stroke={INK} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {[62, 96, 130].map((x) => (
          <path key={x} d={`M${x - 6},84 C${x - 6},68 ${x + 8},68 ${x + 8},82 m-3,-5 l3,6 l5,-5`} />
        ))}
      </g>
      {/* cara a la vista */}
      <circle cx={176} cy={90} r={12} fill="var(--surface)" stroke={INK} strokeWidth={2} />
      <path d="M176,86 q4,0 5,3 M174,95 q4,2 7,-1" stroke={INK} strokeWidth={1.4} fill="none" strokeLinecap="round" />
    </g>
  );
}

function PonchoCobertizo() {
  return (
    <g>
      <Ground />
      <Trunk x={204} top={16} w={12} />
      <Trunk x={182} top={30} w={9} />
      {/* poncho inclinado hasta el suelo del lado del viento */}
      <Tarp points="176,62 52,128 66,131 188,86" />
      <g fill={INK}>
        {[0.3, 0.6].map((k) => (
          <circle key={k} cx={176 - 124 * k} cy={62 + 66 * k} r={1.8} />
        ))}
      </g>
      {/* cuerdas a los árboles con el palito de goteo */}
      <Cord x1={176} y1={62} x2={204} y2={56} />
      <Cord x1={188} y1={86} x2={204} y2={80} />
      <path d="M192,60 l-3,6 M196,72 l-2,6" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      {/* tres estacas */}
      <Stake x={52} lean={-4} />
      <Stake x={72} lean={-4} />
      <Stake x={92} lean={-4} />
      <Bed x1={100} x2={176} y={128} />
      <Lying x={116} y={124} len={52} />
      <Wind x={8} y={40} />
    </g>
  );
}

function PonchoCarpa() {
  return (
    <g>
      <Ground />
      <Trunk x={20} top={30} w={12} />
      <Trunk x={220} top={30} w={12} />
      {/* bípode por fuera, detrás de la tela: solo asoman las puntas arriba */}
      <Stick x1={108} y1={46} x2={134} y2={110} w={3} />
      <Stick x1={132} y1={46} x2={106} y2={110} w={3} />
      {/* poncho en A baja, visto de frente, con la entrada abierta */}
      <Tarp points="120,66 52,128 188,128" />
      <path d="M120,86 L86,128 L154,128 Z" fill="var(--surface)" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      <path d="M96,128 Q100,114 112,114 L128,114 Q140,114 144,128 Z" fill={INK} fillOpacity={0.2} stroke={INK} strokeWidth={1.6} />
      <circle cx={120} cy={110} r={6} fill="var(--surface)" stroke={INK} strokeWidth={1.8} />
      <Cord x1={86} y1={98} x2={20} y2={108} />
      <Cord x1={154} y1={98} x2={220} y2={108} />
      <Cord x1={120} y1={62} x2={120} y2={68} />
      {[52, 76, 164, 188].map((x) => (
        <Stake key={x} x={x} y={128} lean={x < 120 ? -4 : 4} />
      ))}
      <Wind x={38} y={30} />
    </g>
  );
}

function Auto() {
  return (
    <g>
      <Ground />
      {/* carrocería */}
      <path d="M44,120 L44,96 Q44,88 56,86 L84,84 Q100,62 122,62 L156,62 Q172,64 182,84 L208,90 Q216,92 216,100 L216,120 Z" fill={INK} fillOpacity={0.14} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
      {/* nieve en el techo, con volumen */}
      <path d="M94,68 Q104,57 126,56 L156,56 Q172,58 180,68 Q160,64 126,64 Q106,64 94,68 Z" fill={SNOW} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      {/* ventanillas con ocupantes (cabeza y hombros) */}
      <path d="M92,84 Q104,70 122,70 L134,70 L134,84 Z M140,70 L156,70 Q166,72 172,84 L140,84 Z" fill="var(--surface)" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      <g fill={INK} fillOpacity={0.3} stroke={INK} strokeWidth={1.4}>
        <circle cx={114} cy={77} r={4.5} />
        <circle cx={151} cy={77} r={4.5} />
        <path d="M104,84 q10,-9 20,0 Z M141,84 q10,-9 20,0 Z" />
      </g>
      <path d="M140,71 v4" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      {/* nieve a los costados y atrás, sin tapar el caño */}
      <path d="M4,130 Q4,102 12,100 Q20,104 20,114 L20,130 Z" fill={SNOW} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      <path d="M218,130 Q220,108 232,106 L236,130 Z" fill={SNOW} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      <path d="M96,130 Q120,122 150,130 Z" fill={SNOW} stroke={INK} strokeWidth={1.4} />
      {/* ruedas */}
      <circle cx={76} cy={120} r={13} fill={INK} fillOpacity={0.5} stroke={INK} strokeWidth={2} />
      <circle cx={180} cy={120} r={13} fill={INK} fillOpacity={0.5} stroke={INK} strokeWidth={2} />
      <circle cx={76} cy={120} r={4.5} fill="var(--surface)" stroke={INK} strokeWidth={1.2} />
      <circle cx={180} cy={120} r={4.5} fill="var(--surface)" stroke={INK} strokeWidth={1.2} />
      <path d="M210,98 h5 M212,92 l4,-3 M212,104 l4,3" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
      {/* caño de escape libre: hueco de aire alrededor de la boca y gases saliendo */}
      <rect x={32} y={115} width={16} height={7} rx={3} fill="var(--surface)" stroke={INK} strokeWidth={2.4} />
      <ellipse cx={33} cy={118.5} rx={2.2} ry={3.4} fill={INK} />
      <g stroke={INK} strokeWidth={1.6} fill="none" strokeLinecap="round" opacity={0.8}>
        <path d="M34,110 q-4,-5 0,-9 t0,-9" />
        <path d="M42,108 q-4,-5 0,-9 t0,-9" />
      </g>
    </g>
  );
}

function CamaElevada() {
  const posts = [52, 76, 168, 192];
  return (
    <g>
      <Ground />
      {/* agua del bañado debajo */}
      <rect x={8} y={100} width={224} height={30} fill={TARP} fillOpacity={0.35} />
      <g stroke={INK} strokeWidth={1.4} fill="none" strokeLinecap="round" opacity={0.65}>
        <path d="M14,110 q6,-4 12,0 t12,0 t12,0 M120,114 q6,-4 12,0 t12,0 t12,0 M60,120 q6,-4 12,0 t12,0 t12,0 M170,122 q6,-4 12,0 t12,0 t12,0" />
      </g>
      {/* cuatro palos clavados (los de atrás, más cortos por la perspectiva) */}
      {posts.map((x, i) => (
        <Stick key={x} x1={x} y1={i % 2 ? 56 : 62} x2={x} y2={i % 2 ? 128 : 130} w={5} />
      ))}
      {/* travesaños, palos a lo largo y atados */}
      <Stick x1={48} y1={80} x2={80} y2={74} w={4} />
      <Stick x1={164} y1={80} x2={196} y2={74} w={4} />
      <Stick x1={36} y1={72} x2={206} y2={70} w={4} />
      <Stick x1={36} y1={78} x2={206} y2={76} w={3} />
      {[52, 168].map((x) => (
        <path key={x} d={`M${x - 4},79 h8`} stroke={INK} strokeWidth={2.4} />
      ))}
      {/* colchón de hojas y persona */}
      <Bed x1={42} x2={200} y={68} />
      <Lying x={80} y={64} len={64} />
      {/* tarp opcional encima */}
      <Tarp points="60,40 190,40 200,28 70,28" shade />
      <Stick x1={70} y1={64} x2={72} y2={40} w={3} />
      <Stick x1={186} y1={64} x2={184} y2={40} w={3} />
    </g>
  );
}

export const OTHER_FIGURES: Record<string, () => ReactElement> = {
  'choza-hojarasca': ChozaHojarasca,
  'cobertizo-ramas': CobertizoRamas,
  'refugios-naturales': RefugiosNaturales,
  'manta-vivac': MantaVivac,
  'poncho-cobertizo': PonchoCobertizo,
  'poncho-carpa': PonchoCarpa,
  auto: Auto,
  'cama-elevada': CamaElevada,
};
void LogEnd;
void GROUND;
