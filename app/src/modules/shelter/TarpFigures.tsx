/** Dibujos de Refugios: grupo «Tarp». Ver las convenciones en `ShelterFigure.tsx` y las piezas en `ShelterParts.tsx`. */
import type { ReactElement } from 'react';
import { Cord, Ground, Stake, Tarp, Trunk, Wind, TARP, WOOD } from './ShelterParts';

const INK = 'currentColor';
const pts = (...p: Array<[number, number]>) => p.map((q) => q.join(',')).join(' ');

/** Persona acostada (de costado): cabeza en (x1, y), cuerpo hasta x2. */
function Lying({ x1, x2, y }: { x1: number; x2: number; y: number }) {
  return (
    <g strokeLinecap="round">
      <line x1={x1 + 5} y1={y} x2={x2} y2={y} stroke={INK} strokeWidth={9} />
      <line x1={x1 + 5} y1={y} x2={x2} y2={y} stroke="var(--shelter-snow)" strokeWidth={5.4} />
      <circle cx={x1} cy={y - 1} r={5.2} fill="var(--shelter-snow)" stroke={INK} strokeWidth={2} />
    </g>
  );
}

/** Mochila. */
function Pack({ x, y, w = 14, h = 16 }: { x: number; y: number; w?: number; h?: number }) {
  return <rect x={x} y={y} width={w} height={h} rx={4} fill={WOOD} stroke={INK} strokeWidth={2} />;
}

/** Lona vista de canto (una lámina gruesa con borde), a lo largo del trazo `d`. */
function Sheet({ d, w = 5, fillOpacity = 1 }: { d: string; w?: number; fillOpacity?: number }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={INK} strokeWidth={w + 3} />
      <path d={d} stroke={TARP} strokeWidth={w} opacity={fillOpacity} />
    </g>
  );
}

/** Prisma de dos aguas visto en tres cuartos: gable de frente a la izquierda y la falda derecha. */
function Prism(p: { ax: number; ay: number; hw: number; gy?: number; bx: number; by: number; bhw: number; bgy: number; closed?: boolean }) {
  const gy = p.gy ?? 128;
  return (
    <g>
      <Tarp points={pts([p.ax, p.ay], [p.bx, p.by], [p.bx + p.bhw, p.bgy], [p.ax + p.hw, gy])} />
      <polygon
        points={pts([p.ax, p.ay], [p.ax - p.hw, gy], [p.ax + p.hw, gy])}
        fill={TARP}
        fillOpacity={p.closed ? 1 : 0.22}
        stroke={INK}
        strokeWidth={2}
        strokeLinejoin="round"
      />
    </g>
  );
}

function Cords({ list }: { list: Array<[number, number, number, number]> }) {
  return (
    <g>
      {list.map(([x1, y1, x2, y2], i) => (
        <g key={i}>
          <Cord x1={x1} y1={y1} x2={x2} y2={y2} />
          <Stake x={x2} y={y2} lean={x2 > x1 ? 3 : -3} />
        </g>
      ))}
    </g>
  );
}

/** Inserción en planta (vista de arriba del tarp): polígono, estacas (puntos) y, opcional, punto de atado (anillo). */
function Plan({ poly, stakes, tie, crease }: { poly: Array<[number, number]>; stakes: Array<[number, number]>; tie?: [number, number]; crease?: [number, number, number, number] }) {
  return (
    <g>
      <rect x={4} y={4} width={50} height={46} rx={4} fill="none" stroke={INK} strokeWidth={1} opacity={0.35} />
      <polygon points={pts(...poly)} fill={TARP} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      {crease && <line x1={crease[0]} y1={crease[1]} x2={crease[2]} y2={crease[3]} stroke={INK} strokeWidth={1.2} strokeDasharray="3 2" />}
      {stakes.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.2} fill={INK} />)}
      {tie && <circle cx={tie[0]} cy={tie[1]} r={3.4} fill="none" stroke={INK} strokeWidth={1.6} />}
    </g>
  );
}

const AlaCobertizo = () => (
  <g>
    <Ground />
    <Trunk x={166} top={26} w={9} />
    <Trunk x={140} top={30} w={9} y={124} />
    <Cord x1={140} y1={48} x2={166} y2={36} />
    <Tarp points={pts([44, 128], [84, 110], [166, 36], [138, 52])} />
    <Cords list={[[44, 128, 28, 128], [84, 110, 70, 114]]} />
    <Lying x1={122} x2={96} y={121} />
    <Pack x={100} y={106} w={12} h={14} />
    <Wind x={6} y={40} />
  </g>
);

const ACarpaCanadiense = () => (
  <g>
    <Ground />
    <Trunk x={168} top={18} y={118} w={9} />
    <Prism ax={72} ay={50} hw={44} bx={168} by={42} bhw={40} bgy={118} />
    <Cords list={[[28, 128, 14, 128], [116, 128, 134, 128], [208, 118, 222, 118]]} />
    <Lying x1={62} x2={98} y={123} />
    <Trunk x={72} top={20} w={10} />
    <Wind x={4} y={30} />
  </g>
);

const ABajaCumbrera = () => (
  <g>
    <Ground />
    <Trunk x={176} top={36} y={118} w={9} />
    <Prism ax={72} ay={110} hw={52} gy={128} bx={176} by={58} bhw={34} bgy={118} />
    <Cords list={[[20, 128, 8, 130], [124, 128, 138, 130]]} />
    {[[30, 124], [112, 124], [188, 112]].map(([x, y]) => (
      <ellipse key={x} cx={x} cy={y} rx={5} ry={3.5} fill="var(--fire-ground)" stroke={INK} strokeWidth={1.6} />
    ))}
    <Trunk x={72} top={100} w={9} y={118} />
    <Wind x={4} y={80} />
  </g>
);

const Tubo = () => (
  <g>
    <Ground />
    <Trunk x={26} top={30} w={8} />
    <Trunk x={216} top={30} w={8} />
    <Cord x1={30} y1={56} x2={64} y2={78} />
    <Cord x1={212} y1={56} x2={174} y2={78} />
    <path d="M62,126 L62,86 Q62,78 70,78 L176,78 L194,126 Z" fill={TARP} fillOpacity={0.3} />
    <Sheet d="M62,126 L62,86 Q62,78 70,78" w={5} />
    <Sheet d="M64,78 L176,78 L196,126" w={6} />
    <Sheet d="M62,126 L198,126" w={5} />
    <Lying x1={80} x2={146} y={113} />
    <Stake x={198} lean={4} />
    <Stake x={188} lean={4} />
    <Pack x={156} y={102} w={12} h={14} />
    <Wind x={4} y={80} />
  </g>
);

const PuntaDeArado = () => (
  <g>
    <Ground />
    <Trunk x={204} top={16} w={7} y={126} />
    <Tarp points={pts([34, 126], [122, 102], [188, 32], [114, 128])} />
    <Cord x1={188} y1={32} x2={204} y2={26} />
    <Cords list={[[34, 126, 18, 128], [122, 102, 138, 108], [114, 128, 132, 130]]} />
    <Lying x1={138} x2={176} y={122} />
    <Plan poly={[[6, 27], [30, 8], [52, 27], [30, 46]]} stakes={[[6, 27], [30, 8], [30, 46]]} tie={[52, 27]} />
    <Wind x={4} y={62} />
  </g>
);

const CFly = () => (
  <g>
    <Ground />
    <Trunk x={30} top={30} w={8} />
    <Trunk x={216} top={24} w={9} />
    <Sheet d="M180,126 L58,126 L58,62 L196,80" w={5} />
    <Cord x1={30} y1={52} x2={58} y2={62} />
    <Cord x1={194} y1={79} x2={216} y2={62} />
    <Stake x={182} lean={4} />
    <Pack x={64} y={104} w={14} h={20} />
    <g strokeLinecap="round">
      <circle cx={112} cy={99} r={6} fill="var(--shelter-snow)" stroke={INK} strokeWidth={2} />
      <path d="M112,106 L112,122 L146,122" stroke={INK} strokeWidth={9} fill="none" />
      <path d="M112,106 L112,122 L146,122" stroke="var(--shelter-snow)" strokeWidth={5.4} fill="none" />
    </g>
    <Wind x={2} y={92} />
  </g>
);

const Holden = () => (
  <g>
    <Ground />
    <line x1={94} y1={14} x2={148} y2={14} stroke={INK} strokeWidth={7} strokeLinecap="round" />
    <line x1={94} y1={14} x2={148} y2={14} stroke={WOOD} strokeWidth={4} strokeLinecap="round" />
    <Cord x1={120} y1={14} x2={120} y2={44} />
    <Tarp points={pts([120, 44], [50, 122], [74, 104])} shade />
    <polygon points={pts([120, 44], [150, 128], [214, 108])} fill={TARP} fillOpacity={0.12} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <Tarp points={pts([120, 44], [50, 122], [150, 128])} />
    <Cords list={[[50, 122, 36, 126], [74, 104, 66, 108], [150, 128, 142, 131], [214, 108, 228, 112]]} />
    <Lying x1={166} x2={198} y={112} />
    <Wind x={2} y={50} />
  </g>
);

const MediaPiramide = () => (
  <g>
    <Ground />
    <Tarp points={pts([70, 106], [196, 58], [208, 108])} shade />
    <Tarp points={pts([40, 124], [70, 106], [196, 58])} />
    <polygon points={pts([40, 124], [196, 58], [178, 128])} fill={TARP} fillOpacity={0.32} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <Lying x1={96} x2={150} y={120} />
    <line x1={196} y1={58} x2={196} y2={126} stroke={INK} strokeWidth={4.5} strokeLinecap="round" />
    <line x1={196} y1={58} x2={196} y2={126} stroke={WOOD} strokeWidth={2.5} strokeLinecap="round" />
    <Cord x1={196} y1={58} x2={226} y2={104} />
    <Stake x={226} y={110} lean={3} />
    <Cords list={[[40, 124, 26, 128], [70, 106, 62, 110]]} />
    <Plan poly={[[8, 8], [8, 46], [50, 46], [50, 8]]} stakes={[[8, 8], [8, 46], [50, 46], [50, 8]]} tie={[50, 27]} />
    <Wind x={4} y={64} />
  </g>
);

const PiramideBaston = () => (
  <g>
    <Ground />
    <Tarp points={pts([120, 30], [86, 106], [52, 126])} shade />
    <Tarp points={pts([120, 30], [176, 128], [206, 108])} />
    <polygon points={pts([120, 30], [52, 126], [176, 128])} fill={TARP} fillOpacity={0.22} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <line x1={120} y1={30} x2={120} y2={122} stroke={INK} strokeWidth={5} strokeLinecap="round" />
    <line x1={120} y1={30} x2={120} y2={122} stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
    <Lying x1={64} x2={102} y={120} />
    <path d="M176,128 q-6,-10 -16,-12" fill="none" stroke={INK} strokeWidth={1.6} />
    <Cords list={[[52, 126, 36, 128], [86, 106, 78, 108], [206, 108, 220, 112]]} />
    <Wind x={4} y={30} />
  </g>
);

const Adirondack = () => (
  <g>
    <Ground />
    <Trunk x={140} top={46} y={126} w={6} />
    <Trunk x={166} top={30} y={112} w={6} />
    <Tarp points={pts([46, 124], [76, 106], [166, 30], [140, 48])} />
    <polygon points={pts([46, 124], [140, 48], [140, 126])} fill={TARP} fillOpacity={0.3} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <Pack x={62} y={108} w={12} h={16} />
    <g strokeLinecap="round">
      <circle cx={106} cy={96} r={6} fill="var(--shelter-snow)" stroke={INK} strokeWidth={2} />
      <path d="M106,103 L106,122 L130,122" stroke={INK} strokeWidth={9} fill="none" />
      <path d="M106,103 L106,122 L130,122" stroke="var(--shelter-snow)" strokeWidth={5.4} fill="none" />
    </g>
    <Cords list={[[46, 124, 32, 128], [76, 106, 66, 110]]} />
    <Wind x={4} y={50} />
  </g>
);

const Sobre = () => (
  <g>
    <Ground />
    <Trunk x={204} top={24} w={9} />
    <Sheet d="M158,126 L56,126 L166,58" w={4} />
    <Cord x1={166} y1={58} x2={204} y2={52} />
    <Stake x={158} lean={4} />
    <Stake x={112} lean={4} />
    <Lying x1={74} x2={132} y={116} />
    <Pack x={140} y={102} w={12} h={18} />
    <Wind x={2} y={70} />
  </g>
);

const PuntaDeFlecha = () => (
  <g>
    <Ground />
    <Trunk x={212} top={22} w={7} y={116} />
    <Tarp points={pts([28, 124], [112, 78], [192, 46], [206, 100], [188, 122], [106, 100])} />
    <polyline points={pts([28, 124], [192, 46])} stroke={INK} strokeWidth={1.8} fill="none" />
    <Cord x1={192} y1={46} x2={212} y2={40} />
    <Cords list={[[28, 124, 14, 128], [206, 100, 222, 106], [188, 122, 200, 129]]} />
    <Lying x1={118} x2={170} y={122} />
    <Plan poly={[[6, 27], [28, 12], [52, 8], [52, 46], [28, 42]]} stakes={[[52, 8], [52, 46], [6, 27]]} tie={[52, 27]} crease={[6, 27, 52, 27]} />
    <Wind x={4} y={62} />
  </g>
);

const SobreHamaca = () => (
  <g>
    <Ground />
    <Trunk x={30} top={8} w={9} />
    <Trunk x={210} top={8} w={9} />
    <path d="M32,92 Q120,132 208,92" fill="none" stroke={INK} strokeWidth={7} strokeLinecap="round" />
    <path d="M32,92 Q120,132 208,92" fill="none" stroke="var(--fire-ground)" strokeWidth={4} strokeLinecap="round" />
    <ellipse cx={120} cy={112} rx={30} ry={8} fill="var(--shelter-snow)" stroke={INK} strokeWidth={2} />
    <circle cx={96} cy={108} r={5.2} fill="var(--shelter-snow)" stroke={INK} strokeWidth={2} />
    <Tarp points={pts([44, 34], [196, 34], [186, 20], [54, 20])} shade />
    <Tarp points={pts([44, 34], [196, 34], [226, 90], [14, 90])} />
    <line x1={30} y1={34} x2={210} y2={34} stroke={INK} strokeWidth={2.4} />
    <Cords list={[[14, 90, 10, 128], [226, 90, 230, 128]]} />
  </g>
);

const JjShelter2 = () => (
  <g>
    <Ground />
    <Tarp points={pts([160, 32], [30, 124], [210, 110])} shade />
    <polygon points={pts([160, 32], [176, 128], [210, 110])} fill="var(--shelter-snow)" fillOpacity={0.45} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <line x1={182} y1={122} x2={206} y2={112} stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
    <g strokeLinecap="round">
      <circle cx={186} cy={94} r={5} fill="var(--shelter-snow)" stroke={INK} strokeWidth={1.8} />
      <path d="M186,100 L186,116 L198,116" stroke={INK} strokeWidth={8} fill="none" />
      <path d="M186,100 L186,116 L198,116" stroke="var(--shelter-snow)" strokeWidth={4.6} fill="none" />
    </g>
    <Tarp points={pts([160, 32], [30, 124], [132, 128])} />
    <Tarp points={pts([160, 32], [132, 128], [178, 128])} shade />
    <line x1={160} y1={32} x2={160} y2={128} stroke={INK} strokeWidth={5} strokeLinecap="round" />
    <line x1={160} y1={32} x2={160} y2={128} stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
    <Cord x1={160} y1={30} x2={226} y2={126} />
    <Stake x={226} y={128} lean={3} />
    <Stake x={178} y={129} lean={2} />
    <Cords list={[[30, 124, 14, 128]]} />
    <Wind x={4} y={50} />
  </g>
);

const JjShelter1 = () => (
  <g>
    <Ground />
    <Trunk x={14} top={18} w={10} />
    <Trunk x={226} top={18} w={10} />
    <Tarp points={pts([44, 106], [196, 106], [190, 96], [50, 96])} shade />
    <polygon points={pts([44, 106], [196, 106], [214, 128], [28, 128])} fill={TARP} fillOpacity={0.55} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <line x1={58} y1={125} x2={190} y2={125} stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
    <Lying x1={112} x2={176} y={117} />
    <polygon points={pts([44, 106], [14, 128], [44, 128])} fill={TARP} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <polygon points={pts([196, 106], [180, 128], [214, 128])} fill="var(--shelter-snow)" fillOpacity={0.4} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <line x1={14} y1={106} x2={226} y2={106} stroke={INK} strokeWidth={2.2} />
    <Cords list={[[14, 128, 6, 130], [44, 128, 52, 131], [214, 128, 226, 130], [180, 128, 172, 131]]} />
  </g>
);

const JjShelter3 = () => (
  <g>
    <Ground />
    <Trunk x={26} top={16} w={9} />
    <Tarp points={pts([92, 52], [150, 28], [222, 106], [88, 108])} shade />
    <polygon points={pts([150, 28], [190, 128], [222, 106])} fill="var(--shelter-snow)" fillOpacity={0.45} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <line x1={194} y1={123} x2={218} y2={109} stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
    <g strokeLinecap="round">
      <circle cx={202} cy={96} r={5} fill="var(--shelter-snow)" stroke={INK} strokeWidth={1.8} />
      <path d="M202,102 L202,118 L212,116" stroke={INK} strokeWidth={8} fill="none" />
      <path d="M202,102 L202,118 L212,116" stroke="var(--shelter-snow)" strokeWidth={4.6} fill="none" />
    </g>
    <Tarp points={pts([62, 64], [150, 28], [190, 128], [58, 126])} />
    <line x1={150} y1={28} x2={150} y2={128} stroke={INK} strokeWidth={5} strokeLinecap="round" />
    <line x1={150} y1={28} x2={150} y2={128} stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
    <Cord x1={30} y1={50} x2={62} y2={64} />
    <Stake x={190} y={129} lean={2} />
    <Stake x={222} y={108} lean={2} />
    <line x1={62} y1={64} x2={58} y2={126} stroke={INK} strokeWidth={1.4} strokeDasharray="3 3" />
  </g>
);

const DiamanteCerrado = () => (
  <g>
    <Ground />
    <Trunk x={194} top={20} w={9} />
    <Tarp points={pts([34, 126], [112, 102], [190, 58], [112, 128])} />
    <polyline points={pts([34, 126], [190, 58])} stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />
    <polygon points={pts([190, 58], [112, 128], [178, 128])} fill={TARP} fillOpacity={0.6} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    <line x1={168} y1={122} x2={178} y2={122} stroke={WOOD} strokeWidth={3} strokeLinecap="round" />
    <Cords list={[[34, 126, 18, 128], [112, 102, 124, 108], [112, 128, 104, 131]]} />
    <Stake x={178} y={129} lean={2} />
    <Plan poly={[[6, 27], [30, 10], [52, 27], [30, 44]]} stakes={[[6, 27], [30, 10], [30, 44], [52, 27]]} tie={[52, 27]} crease={[6, 27, 52, 27]} />
    <Wind x={4} y={62} />
  </g>
);

export const TARP_FIGURES: Record<string, () => ReactElement> = {
  'ala-cobertizo': AlaCobertizo,
  'a-carpa-canadiense': ACarpaCanadiense,
  'a-baja-cumbrera': ABajaCumbrera,
  tubo: Tubo,
  'punta-de-arado': PuntaDeArado,
  'c-fly': CFly,
  holden: Holden,
  'media-piramide': MediaPiramide,
  'piramide-baston': PiramideBaston,
  adirondack: Adirondack,
  sobre: Sobre,
  'punta-de-flecha': PuntaDeFlecha,
  'sobre-hamaca': SobreHamaca,
  'jj-shelter-2': JjShelter2,
  'jj-shelter-1': JjShelter1,
  'jj-shelter-3': JjShelter3,
  'diamante-cerrado': DiamanteCerrado,
};
