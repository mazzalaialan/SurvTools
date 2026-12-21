import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { loadDataFile } from '@/modules/emergency/dataFile';
import { useSettings } from '@/core/settings/settings';
import { inPark, type NearbyPlace, type ParksData } from '@/modules/emergency/data';
import { distanceMeters } from '@/core/geo/geo';

/**
 * Capa «Zonas restringidas» del mapa (pendiente 32; docs/investigaciones/espacio-aereo.md), subcapa «Drones» (etapa 1, Argentina):
 * - aeródromos controlados: círculo de 5 km con 43 m de altura máxima (RAAC 100.15 g; la regla cuenta desde los umbrales de pista y el
 *   círculo sale del punto de referencia del aeródromo: es aproximado);
 * - helipuertos: prohibido a menos de 1 NM y hasta 150 ft entre 1 y 2 NM (RAAC 100.17 c, Res. ANAC 312/2026);
 * - áreas de Parques Nacionales: uso recreativo prohibido (Res. APN 9/2021); un área sin norma encontrada iría en amarillo «a consultar»;
 * Subcapa «Antenas» (etapa 3): torres, antenas y tendidos «poco visibles» necesitan autorización de la ANAC a 3000 m del borde
 * interior de las superficies de aproximación y despegue de un aeródromo (RAAC 77.405 a.1.vi y a.2.v) y a 250 m en un helipuerto
 * (77.415 a.1.iv). Solo los de uso público: la Res. ANAC 330/2026 sacó «o privados» del 77.001 b.4. Círculo desde el punto del aeródromo: aproximado. En todo el país, un
 * objeto de 45 m o más necesita autorización (77.105 a.2): va en la leyenda.
 * - zonas prohibidas, restringidas y peligrosas de la AIP (ENR 5.1, etapa 2): los drones no operan ahí (RAAC 100.17 e). Solo las que
 *   empiezan en el suelo o hasta 400 ft: las de más arriba no tocan a un dron.
 * Todo orientativo y no oficial (GEN 0.1 de la AIP). Aeródromos: tools/airspace-data/build.mjs (Madhel de la ANAC).
 */

export interface Aerodrome {
  /** Identificador local de la ANAC (ROS, AER…). */
  id: string;
  n: string;
  lat: number;
  lon: number;
  /** ad: aeródromo; hp: helipuerto. */
  t: 'ad' | 'hp';
  icao?: string;
  /** Controlado (con servicio de control de tránsito aéreo). */
  c?: 1;
  /** Público (si no, privado). */
  p?: 1;
  m?: 1;
  /** Uso agroaéreo. */
  a?: 1;
}

/** Radioayuda (VOR, VOR-DME, NDB) para la subcapa Antenas (tools/airspace-data/navaids.mjs). */
export interface Navaid {
  id: string;
  n: string;
  t: string;
  lat: number;
  lon: number;
}

/** Zona P/R/D de la ENR 5.1 (tools/airspace-data/enr51.mjs). */
export interface AipZone {
  /** «SAP 3», «SAR 10», «SAD 60». */
  id: string;
  t: 'P' | 'R' | 'D';
  n: string;
  upper: string | null;
  lower: string | null;
  /** Altura inferior en pies sobre el terreno (100000: un nivel de vuelo); null si no se pudo leer. */
  lowerFt: number | null;
  /** [lon, lat, metros] o anillo [lon, lat]. */
  circle?: [number, number, number];
  ring?: [number, number][];
  /** El borde sigue una costa, avenida, arco u otra zona que acá se une en línea recta. */
  approx?: 1;
  /** Contorno armado con OSM (la AIP la describe por calles, como la SAR 64 Córdoba): tools/airspace-data/outlines.mjs. */
  osm?: 1;
  /** Observaciones de la AIP, en castellano (horario, quién autoriza). */
  remarks: string;
}

/** Más alto que esto (pies sobre el terreno), la zona no toca a un dron (400 ft = 122 m, el techo de la categoría abierta). */
export const DRONE_CEILING_FT = 400;

export interface AirspacePack {
  country: string;
  generatedAt: string;
  source: { name: string; url: string; license: string; date: string };
  heliSource?: { name: string; url: string; license: string; date: string };
  aerodromes: Aerodrome[];
  navaids?: Navaid[];
  navaidSource?: { name: string; url: string; license: string; date: string };
  enr51?: { name: string; url: string; license: string; date: string };
  /** Áreas protegidas provinciales con regla propia de drones (tools/airspace-data/outlines.mjs, de OSM). */
  areas?: { n: string; rule: keyof typeof PROVINCIAL_DRONE_RULES; area: [number, number][][][] }[];
  /** Crédito de OpenStreetMap si alguna zona usa un contorno de OSM. */
  osmSource?: { name: string; url: string; license: string; date: string };
  zones?: AipZone[];
  /** Otros países: los círculos ya calculados con la regla de su norma (tools/airspace-data/foreign.mjs). */
  circles?: ForeignCircle[];
  /**
   * Brasil (ICA 100-40): las figuras de cada clase de sitio (k), de adentro hacia afuera; cada una tapa a la anterior (hueco). r es la
   * distancia a la pista (o al punto) y R la de los sectores de aproximación de ±20° en las cabeceras (solo si el sitio trae seg).
   */
  frz?: Record<string, { k: string; l: 'r' | 'y'; r: number; R?: number }[]>;
}

/**
 * Círculo de la norma de otro país: k es la regla (texto `restricted.foreign.<PAÍS>.<k>`), l el color (r rojo, y amarillo), c el
 * código, i la institución a cargo, h la altura de la zona en metros; r0, el radio de adentro si es un anillo. Con ring (Chile: el
 * rectángulo de una pista), la zona es ese polígono [lon, lat] y no lleva centro ni radio. Con seg (Brasil: las cabeceras de la pista,
 * [lon, lat, lon, lat]) o sin r, las figuras salen de `frz` del paquete.
 */
export interface ForeignCircle {
  k: string;
  l: 'r' | 'y';
  n: string;
  c?: string;
  i?: string;
  h?: number;
  lat?: number;
  lon?: number;
  r?: number;
  r0?: number;
  ring?: [number, number][];
  seg?: [number, number, number, number];
}

const HALF_WEDGE = (20 * Math.PI) / 180;
/**
 * Figura FRZ de una pista (ICA 100-40, figura 2): todo lo que está a menos de r metros de la pista y, en cada cabecera, el sector de ±20°
 * sobre la prolongación del eje hasta R. Plano local (equirectangular), como circle().
 */
export function frzShape(seg: [number, number, number, number], r: number, R = r): [number, number][] {
  const [x1, y1, x2, y2] = seg;
  const kx = 111_320 * Math.cos((y1 * Math.PI) / 180);
  const ky = 111_320;
  const dx = (x2 - x1) * kx;
  const dy = (y2 - y1) * ky;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const ring: [number, number][] = [];
  const at = (px: number, py: number, d: number, a: number, sx: number, sy: number) => {
    // Desde (px, py) en metros, a distancia d y ángulo a respecto de la dirección (sx, sy).
    const ex = sx * Math.cos(a) - sy * Math.sin(a);
    const ey = sy * Math.cos(a) + sx * Math.sin(a);
    ring.push([Math.round((x1 + (px + d * ex) / kx) * 1e6) / 1e6, Math.round((y1 + (py + d * ey) / ky) * 1e6) / 1e6]);
  };
  const arc = (px: number, py: number, d: number, from: number, to: number, sx: number, sy: number, steps: number) => {
    for (let i = 0; i <= steps; i++) at(px, py, d, from + ((to - from) * i) / steps, sx, sy);
  };
  // Cabecera B (hacia u) y después A (hacia -u), cada una de +90° a -90°: los lados largos quedan como las rectas entre las dos.
  for (const [px, py, sx, sy] of [[len * ux, len * uy, ux, uy], [0, 0, -ux, -uy]] as const) {
    if (R > r) {
      arc(px, py, r, Math.PI / 2, HALF_WEDGE, sx, sy, 6);
      arc(px, py, R, HALF_WEDGE, -HALF_WEDGE, sx, sy, 6);
      arc(px, py, r, -HALF_WEDGE, -Math.PI / 2, sx, sy, 6);
    } else arc(px, py, r, Math.PI / 2, -Math.PI / 2, sx, sy, 16);
  }
  ring.push(ring[0]!);
  return ring;
}

export const AIRSPACE_FILES_BY_COUNTRY: Record<string, string> = { AR: 'airspace-AR.json', BO: 'airspace-BO.json', BR: 'airspace-BR.json', CL: 'airspace-CL.json', PE: 'airspace-PE.json', PY: 'airspace-PY.json', UY: 'airspace-UY.json' };

const NM = 1852;
/** Radios de la subcapa, en metros. */
/** adU: aeródromos no controlados, 3 km aproximados de las superficies de aproximación y despegue (RAAC 100.17 a). */
export const DRONE_RADII = { ad: 5000, adU: 3000, hp1: NM, hp2: 2 * NM } as const;
/** Radios de la subcapa Antenas (RAAC 77), en metros. */
export const ANTENNA_RADII = { ad: 3000, hp: 250, nav: 1000 } as const;
export type RestrictedKind = 'drones' | 'antennas' | 'military';

/**
 * Subcapa «Militares» (etapa 4): instalaciones de las Fuerzas Armadas y unidades penitenciarias de OpenStreetMap (tools/airspace-data/
 * military.mjs, ODbL) y la franja de 1 NM donde los drones no operan (RAAC 100.17 g). No hay lista oficial abierta: es parcial.
 */
export interface MilitaryInstallation {
  n: string | null;
  k: 'mil' | 'prison' | 'sec';
  /** Tipo de OSM: military (landuse), barracks, base, airfield, naval_base, office, range, danger_area…, prison, o la fuerza de seguridad (gna, pna, psa). */
  t: string;
  o?: string;
  /** Punto [lon, lat] (se dibuja un círculo chico) o polígonos (anillos exteriores). */
  pt?: [number, number];
  polys?: [number, number][][];
}
export interface MilitaryPack {
  country: string;
  generatedAt: string;
  source: { name: string; url: string; license: string; date: string };
  /** Cárceles federales que faltan en OSM, de las fichas del SPF. */
  spfSource?: { name: string; license: string; date: string };
  bufferM: number;
  installations: MilitaryInstallation[];
  /** La franja de 1 NM, ya unida: polígonos [borde, …huecos]. */
  buffer: [number, number][][][];
}
export const MILITARY_FILES_BY_COUNTRY: Record<string, string> = { AR: 'military-AR.json', BO: 'military-BO.json', CL: 'military-CL.json', UY: 'military-UY.json' };

/** Norma de Parques Nacionales (Argentina) sobre drones. */
/**
 * Reglas provinciales de drones (investigación del 2026-12-20, ~/vikarg-airspace-work/apn-drones.md):
 * - rn: Río Negro prohíbe el uso recreativo y deportivo en todas sus Áreas Naturales Protegidas; lo científico o de difusión, con
 *   autorización (reglamento actualizado el 02/07/2026, sin número en la nota). Rojo.
 * - aconcagua: volar sin autorización es infracción del reglamento del parque. Amarillo.
 */
export const PROVINCIAL_DRONE_RULES = {
  rn: { level: 'red', z: 'provBan', name: 'Gobierno de Río Negro, Secretaría de Ambiente y Cambio Climático: drones en Áreas Naturales Protegidas (24/02/2026; reglamento actualizado el 02/07/2026)', url: 'https://rionegro.gov.ar/articulo/57995/rio-negro-refuerza-el-control-del-uso-de-drones-en-areas-naturales-protegidas' },
  aconcagua: { level: 'yellow', z: 'provAuth', name: 'Parque Provincial Aconcagua, reglamento de uso (Res. DRNR 462/18) y de temporada', url: 'https://www.mendoza.gov.ar/wp-content/uploads/sites/71/2022/11/Reglamento-–-Parque-Provincial-Aconcagua-2022-23.pdf' },
} as const;

export const APN_DRONE_RULE = {
  name: 'Res. APN D N° 9/2021 (Reglamento para el uso de VANT/drones en áreas protegidas de la APN), 20/01/2021',
  url: 'https://argentina.gob.ar/sites/default/files/anexo_res._d_ndeg_9-2021_reglamento_vant_drone_if-2020-90042230-apn-dncapnac.pdf',
};

/** z: ad = 5 km de un aeródromo controlado; hp1 / hp2 = 1 y 2 NM de un helipuerto; park = área protegida. level: red o yellow. */
export interface DroneZoneProps {
  z: 'ad' | 'adU' | 'hp1' | 'hp2' | 'park' | 'provBan' | 'provAuth' | 'aip' | 'antAd' | 'antHp' | 'antNav' | 'milNm' | 'mil' | 'prison' | 'sec' | 'fx';
  level: 'red' | 'yellow';
  name: string;
  /** Código OACI o local, para la ficha. */
  code?: string;
  /** Norma del área protegida (nombre y enlace), si la hay. */
  rule?: string;
  url?: string;
  /** Zona de la AIP: tipo, límites («GND – 3000 FT»), observaciones y si el borde es aproximado. */
  aip?: 'P' | 'R' | 'D';
  limits?: string;
  remarks?: string;
  approx?: boolean;
  osm?: boolean;
  /** Instalación de OSM: su tipo (para la ficha). */
  milType?: string;
  /** Regla de otro país (`restricted.foreign.<fk>`, p. ej. «BO.ad»): reemplaza al texto argentino de z. */
  fk?: string;
  /** Dónde se tocó el mapa (lo agrega MapsPage): para buscar la instalación más cercana en la franja de 1 NM. */
  at?: { lat: number; lon: number };
}

/** Círculo geodésico aproximado (64 lados) de `r` metros alrededor de un punto, como anillo [lon, lat] cerrado. */
export function circle(lat: number, lon: number, r: number, sides = 64): [number, number][] {
  const dLat = r / 111_320;
  const dLon = r / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = (2 * Math.PI * i) / sides;
    ring.push([Math.round((lon + dLon * Math.cos(a)) * 1e6) / 1e6, Math.round((lat + dLat * Math.sin(a)) * 1e6) / 1e6]);
  }
  ring.push(ring[0]!);
  return ring;
}

type DroneFeature = Feature<Polygon | MultiPolygon, DroneZoneProps>;

/**
 * Las zonas de la subcapa Drones. Los helipuertos van como anillo (2 NM con hueco de 1 NM) más el círculo de 1 NM, así los colores no
 * se pisan. Los parques: los de la APN (Argentina) en rojo.
 */
export function droneZones(packs: AirspacePack[], parks: ParksData | null): FeatureCollection<Polygon | MultiPolygon, DroneZoneProps> {
  const features: DroneFeature[] = [];
  for (const park of parks?.parks ?? []) {
    if (!park.area.length) continue;
    features.push({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: park.area }, properties: { z: 'park', level: 'red', name: park.name, rule: APN_DRONE_RULE.name, url: APN_DRONE_RULE.url } });
  }
  for (const a of packs.flatMap((p) => p.areas ?? [])) {
    const r = PROVINCIAL_DRONE_RULES[a.rule];
    if (r) features.push({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: a.area }, properties: { z: r.z, level: r.level, name: a.n, rule: r.name, url: r.url } });
  }
  for (const a of packs.flatMap((p) => p.aerodromes)) {
    const code = a.icao ?? a.id;
    if (a.t === 'hp') {
      const inner = circle(a.lat, a.lon, DRONE_RADII.hp1);
      features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circle(a.lat, a.lon, DRONE_RADII.hp2), [...inner].reverse()] }, properties: { z: 'hp2', level: 'yellow', name: a.n, code } });
      features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [inner] }, properties: { z: 'hp1', level: 'red', name: a.n, code } });
    } else {
      // Controlado: 43 m a 5 km (100.15 g). Cualquier otro: no volar en sus superficies de aproximación y despegue sin coordinar con el
      // aeródromo (100.17 a); sin las cabeceras en el Madhel, 3 km alrededor del punto, aproximado.
      const z = a.c ? 'ad' : 'adU';
      features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circle(a.lat, a.lon, DRONE_RADII[z])] }, properties: { z, level: 'yellow', name: a.n, code } });
    }
  }
  for (const p of packs) {
    for (const c of p.circles ?? []) {
      const frz = p.frz?.[c.k];
      if (frz) {
        // Cada figura de la tabla, con la anterior como hueco (la de adentro ya está dibujada con su color).
        // 24 lados (error de ~15 m en 1740 m): Brasil son miles de círculos y con 64 la capa pasaba de 30 MB.
        const shape = (f: { r: number; R?: number }) => (c.seg ? frzShape(c.seg, f.r, f.R) : circle(c.lat!, c.lon!, f.r, 24));
        frz.forEach((f, i) => {
          const coordinates = i ? [shape(f), [...shape(frz[i - 1]!)].reverse()] : [shape(f)];
          features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates }, properties: { z: 'fx', fk: `${p.country}.${f.k}`, level: f.l === 'r' ? 'red' : 'yellow', name: c.n, ...(c.c && { code: c.c }) } });
        });
        continue;
      }
      const outer = c.ring ?? circle(c.lat!, c.lon!, c.r!);
      features.push({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: c.r0 ? [outer, [...circle(c.lat!, c.lon!, c.r0)].reverse()] : [outer] },
        properties: { z: 'fx', fk: `${p.country}.${c.k}`, level: c.l === 'r' ? 'red' : 'yellow', name: c.n, ...(c.c && { code: c.c }), ...(c.i && { remarks: c.i }), ...(c.h && { limits: `${c.h} m` }) },
      });
    }
  }
  // Las de la AIP al final: se dibujan encima de los círculos y los parques.
  for (const z of packs.flatMap((p) => p.zones ?? [])) {
    if (z.lowerFt !== null && z.lowerFt > DRONE_CEILING_FT) continue;
    const ring = z.circle ? circle(z.circle[1], z.circle[0], z.circle[2]) : z.ring;
    if (!ring) continue;
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring] },
      properties: { z: 'aip', level: 'red', name: z.n, code: z.id, aip: z.t, limits: [z.lower, z.upper].filter(Boolean).join(' – '), remarks: z.remarks, approx: !!z.approx, osm: !!z.osm },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Subcapa Antenas: 3 km en cada aeródromo civil (público o privado) y 250 m en cada helipuerto, en amarillo (con autorización). */
export function antennaZones(packs: AirspacePack[]): FeatureCollection<Polygon | MultiPolygon, DroneZoneProps> {
  const features: DroneFeature[] = [];
  for (const a of packs.flatMap((p) => p.aerodromes)) {
    // Desde la Res. ANAC 330/2026 (77.001 b.4), la Parte 77 se refiere a los aeródromos abiertos al uso público (antes, «o privados»).
    if (!a.p) continue;
    const hp = a.t === 'hp';
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [circle(a.lat, a.lon, hp ? ANTENNA_RADII.hp : ANTENNA_RADII.ad, hp ? 32 : 64)] },
      properties: { z: hp ? 'antHp' : 'antAd', level: 'yellow', name: a.n, code: a.icao ?? a.id },
    });
  }
  // Radioayudas: 1000 m alrededor (RAAC 77.110 a.1).
  for (const v of packs.flatMap((p) => p.navaids ?? [])) {
    features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circle(v.lat, v.lon, ANTENNA_RADII.nav, 32)] }, properties: { z: 'antNav', level: 'yellow', name: `${v.n} (${v.t})`, code: v.id } });
  }
  return { type: 'FeatureCollection', features };
}

/** Subcapa Militares: la franja de 1 NM y encima cada instalación (los puntos, como un círculo de 120 m), todo en rojo. */
export function militaryZones(packs: MilitaryPack[]): FeatureCollection<Polygon | MultiPolygon, DroneZoneProps> {
  const features: DroneFeature[] = [];
  // Otros países: la regla (y la distancia) de su norma, con su texto.
  const fk = (p: MilitaryPack, z: string) => (p.country === 'AR' ? {} : { fk: `${p.country}.${z === 'milNm' ? 'milNm' : 'mil'}` });
  for (const p of packs) {
    if (p.buffer.length) features.push({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: p.buffer }, properties: { z: 'milNm', level: 'red', name: '', ...fk(p, 'milNm') } });
  }
  for (const p of packs) {
    for (const i of p.installations) {
      const coordinates = i.pt ? [[circle(i.pt[1], i.pt[0], 120, 24)]] : (i.polys ?? []).map((r) => [r]);
      if (!coordinates.length) continue;
      features.push({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates }, properties: { z: i.k, level: 'red', name: i.n ?? '', milType: i.t, ...(i.o ? { code: i.o } : {}), ...fk(p, i.k) } });
    }
  }
  return { type: 'FeatureCollection', features };
}

/**
 * La instalación militar, de seguridad o penitenciaria más cercana a un punto, con la distancia en metros al borde (0 adentro) o al
 * punto: la franja de 1 NM es una sola figura unida y no dice de cuál sale. null si no hay ninguna a menos de 1 NM (y un poco más).
 */
export function militaryNear(packs: MilitaryPack[], lat: number, lon: number): { i: MilitaryInstallation; m: number } | null {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const ky = 110_574;
  // Metros en un plano local alrededor del punto: alcanza para distancias de pocos kilómetros.
  const xy = ([x, y]: [number, number]): [number, number] => [(x - lon) * kx, (y - lat) * ky];
  const toSegment = ([ax, ay]: [number, number], [bx, by]: [number, number]) => {
    const [dx, dy] = [bx - ax, by - ay];
    const t = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  };
  let best: { i: MilitaryInstallation; m: number } | null = null;
  for (const i of packs.flatMap((p) => p.installations)) {
    let m: number;
    if (i.pt) m = Math.hypot(...xy(i.pt));
    else if (inPark({ area: (i.polys ?? []).map((r) => [r]) }, lat, lon)) m = 0;
    else m = Math.min(...(i.polys ?? []).flatMap((r) => r.slice(1).map((p, k) => toSegment(xy(r[k]!), xy(p)))));
    if (m <= 2 * NM && (!best || m < best.m)) best = { i, m };
  }
  return best;
}

/**
 * Aviso de antenas para un punto (ficha del waypoint): el aeródromo civil a menos de 3 km o el helipuerto a menos de 250 m más cercano
 * (mismos radios que la subcapa Antenas), con la distancia en metros; null si no hay ninguno.
 */
export function antennaNear(packs: AirspacePack[], lat: number, lon: number): { a: Aerodrome; m: number } | null {
  let best: { a: Aerodrome; m: number } | null = null;
  for (const a of packs.flatMap((p) => p.aerodromes)) {
    if (!a.p) continue;
    const m = distanceMeters({ lat, lon }, a);
    if (m <= (a.t === 'hp' ? ANTENNA_RADII.hp : ANTENNA_RADII.ad) && (!best || m < best.m)) best = { a, m };
  }
  return best;
}

/** La radioayuda más cercana a menos de 1000 m. Aparte de antennaNear: suelen estar dentro del aeropuerto y rigen las dos reglas. */
export function navaidNear(packs: AirspacePack[], lat: number, lon: number): { nav: Navaid; m: number } | null {
  let best: { nav: Navaid; m: number } | null = null;
  for (const nav of packs.flatMap((p) => p.navaids ?? [])) {
    const m = distanceMeters({ lat, lon }, nav);
    if (m <= ANTENNA_RADII.nav && (!best || m < best.m)) best = { nav, m };
  }
  return best;
}

/**
 * Zonas de drones que contienen un punto (aviso en la ficha del waypoint): las de droneZones y militaryZones juntas, primero las
 * rojas, sin repetir. La franja de 1 NM no se repite si el punto ya está dentro de la instalación.
 */
export function zonesAt(fc: FeatureCollection<Polygon | MultiPolygon, DroneZoneProps>, lat: number, lon: number): DroneZoneProps[] {
  const hits = fc.features
    .filter((f) => inPark({ area: (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as [number, number][][][] }, lat, lon))
    .map((f) => f.properties);
  const inside = hits.some((z) => z.z === 'mil' || z.z === 'prison' || z.z === 'sec');
  const seen = new Set<string>();
  return hits
    .filter((z) => !(inside && z.z === 'milNm'))
    .filter((z) => {
      const k = `${z.z}:${z.code ?? ''}:${z.name}`;
      return !seen.has(k) && !!seen.add(k);
    })
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'red' ? -1 : 1));
}

/** Solo se cargan las zonas del país activo (Ajustes): todas juntas pesaban de más en el mapa (Brasil solo, ~8 MB de figuras). */
const activeCountry = () => useSettings.getState().settings.country;
const filesFor = (byCountry: Record<string, string>, country: string) => (byCountry[country] ? [byCountry[country]] : []);
let militaryCountry = '';
let airspaceCountry = '';

let militaryPending: Promise<MilitaryPack[]> | null = null;
/** Las instalaciones de OSM (Argentina, ~300 KB): con los datos del país o leídas de la app. */
export function loadMilitary(): Promise<MilitaryPack[]> {
  if (militaryCountry !== activeCountry()) [militaryCountry, militaryPending] = [activeCountry(), null];
  militaryPending ??= Promise.all(filesFor(MILITARY_FILES_BY_COUNTRY, militaryCountry).map((f) => loadDataFile<MilitaryPack>(f).catch(() => null))).then((packs) => {
    const ok = packs.filter((p): p is MilitaryPack => !!p);
    if (!ok.length) militaryPending = null;
    return ok;
  });
  return militaryPending;
}

let pending: Promise<AirspacePack[]> | null = null;
/** Los paquetes de aeródromos (Argentina, ~60 KB): guardados con los datos del país o leídos de la app. Vacío sin conexión y sin bajar. */
export function loadAirspace(): Promise<AirspacePack[]> {
  if (airspaceCountry !== activeCountry()) [airspaceCountry, pending] = [activeCountry(), null];
  pending ??= Promise.all(filesFor(AIRSPACE_FILES_BY_COUNTRY, airspaceCountry).map((f) => loadDataFile<AirspacePack>(f).catch(() => null))).then((packs) => {
    const ok = packs.filter((p): p is AirspacePack => !!p);
    if (!ok.length) pending = null;
    return ok;
  });
  return pending;
}

/** Crédito de la ANAC (y de Transporte, que dice cuáles son helipuertos). */
export function airspaceCredit(packs: AirspacePack[]): string {
  return packs
    .flatMap((p) => [p.source, p.heliSource, p.enr51, p.osmSource, p.navaidSource].filter((s): s is NonNullable<typeof s> => !!s))
    .map((s) => `${s.name} (${s.license}, ${s.date}), ${s.url}`)
    .join('; ');
}

/**
 * Aeródromos y helipuertos de la ANAC para Cercanos (Transporte → Aeropuertos y Helipuertos), como lugares oficiales: «Aeródromo SAAR»
 * o «Helipuerto», con la condición en la nota (como los tipos de los demás archivos de servicios, en castellano).
 */
export function airspaceNearby(packs: AirspacePack[], lat: number, lon: number): NearbyPlace[] {
  return packs.flatMap((p) =>
    p.aerodromes.map((a) => ({
      key: `anac-${p.country}-${a.id}`,
      kind: 'transport' as const,
      name: a.n,
      phone: '',
      address: '',
      lat: a.lat,
      lon: a.lon,
      distance: distanceMeters({ lat, lon }, a),
      source: 'official' as const,
      detail: a.t === 'hp' ? 'Helipuerto' : `Aeródromo ${a.icao ?? a.id}`,
      note: [a.p ? 'Público' : 'Privado', a.c ? 'controlado' : 'no controlado', a.m && 'militar', a.a && 'uso agroaéreo'].filter(Boolean).join(', '),
    })),
  );
}

/** Los aeropuertos de OpenStreetMap a menos de 3 km de uno de la ANAC son el mismo (el punto de OSM suele caer en el medio del predio). */
export function withoutAirportTwins(places: NearbyPlace[], anac: NearbyPlace[]): NearbyPlace[] {
  if (!anac.length) return places;
  return places.filter((p) => p.kind !== 'transport' || !p.detail.startsWith('Aeropuerto') || !anac.some((a) => distanceMeters(a, p) < 3000));
}
