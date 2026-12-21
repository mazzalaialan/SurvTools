import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distanceMeters } from '@/core/geo/geo';
import { airspaceCredit, airspaceNearby, antennaNear, zonesAt, antennaZones, circle, droneZones, militaryNear, militaryZones, navaidNear, withoutAirportTwins, type AirspacePack, type MilitaryPack } from './airspace';
import { transportIdOf } from '@/modules/emergency/osm';
import type { NearbyPlace } from '@/modules/emergency/data';

const pack: AirspacePack = {
  country: 'AR',
  generatedAt: '2026-12-20',
  source: { name: 'ANAC', url: 'https://ais.anac.gob.ar/madhel/', license: 'con crédito', date: '2026-06-01' },
  aerodromes: [
    { id: 'ROS', n: 'Rosario', lat: -32.9036, lon: -60.7844, t: 'ad', icao: 'SAAR', c: 1, p: 1 },
    { id: 'ACB', n: 'Coronel Bogado', lat: -33.27, lon: -60.57, t: 'ad', a: 1 },
    { id: 'HNB', n: 'Tigre / Nordelta', lat: -34.4, lon: -58.64, t: 'hp' },
  ],
};

describe('zonas restringidas: drones', () => {
  it('el círculo queda al radio pedido', () => {
    const ring = circle(-32.9, -60.78, 5000);
    expect(ring[0]).toEqual(ring.at(-1));
    for (const [lon, lat] of ring) expect(Math.abs(distanceMeters({ lat: -32.9, lon: -60.78 }, { lat, lon }) - 5000)).toBeLessThan(40);
  });

  it('5 km en los controlados, 3 km en los no controlados (100.17 a), 1 y 2 NM en los helipuertos; parques en rojo', () => {
    const parks = { source: '', parks: [{ name: 'Parque Nacional Lanín', url: '', address: '', phone: '', phones: '', lat: -40, lon: -71, area: [[[[-71, -40], [-71.1, -40], [-71.1, -40.1], [-71, -40]]]] as [number, number][][][] }] };
    const zones = droneZones([pack], parks).features.map((f) => f.properties);
    expect(zones.map((z) => `${z.z}:${z.level}:${z.name}`)).toEqual(['park:red:Parque Nacional Lanín', 'ad:yellow:Rosario', 'adU:yellow:Coronel Bogado', 'hp2:yellow:Tigre / Nordelta', 'hp1:red:Tigre / Nordelta']);
    expect(zones[0]!.url).toMatch(/^https:\/\/argentina\.gob\.ar\//);
  });

  it('paquete real: la SAR 64 Córdoba (descrita por la Circunvalación) entra con el contorno de OSM, desde el suelo y con crédito', () => {
    const real = JSON.parse(readFileSync('public/data/airspace-AR.json', 'utf8')) as AirspacePack;
    const sar = droneZones([real], null).features.find((f) => f.properties.code === 'SAR 64');
    expect(sar?.properties).toMatchObject({ level: 'red', osm: true, approx: true, limits: 'GND – 2500 FT' });
    expect(airspaceCredit([real])).toContain('OpenStreetMap');
  });

  it('paquete real: áreas provinciales de Río Negro en rojo y el Aconcagua en amarillo, con su regla', () => {
    const real = JSON.parse(readFileSync('public/data/airspace-AR.json', 'utf8')) as AirspacePack;
    const zones = droneZones([real], null).features.map((f) => f.properties);
    const rn = zones.filter((z) => z.z === 'provBan');
    expect(rn.length).toBeGreaterThan(8);
    expect(rn.every((z) => z.level === 'red' && z.url?.includes('rionegro.gov.ar'))).toBe(true);
    expect(rn.map((z) => z.name)).toContain('Área Natural Protegida Punta Bermeja - La Lobería');
    expect(zones.find((z) => z.name === 'Parque Provincial Aconcagua')).toMatchObject({ z: 'provAuth', level: 'yellow' });
  });

  it('paquete real: SAR 114 con la frontera de OSM (límite FIR) pero desde FL 245, fuera de la capa de drones; La Luisa (franja angosta) entra', () => {
    const real = JSON.parse(readFileSync('public/data/airspace-AR.json', 'utf8')) as AirspacePack;
    const sar = real.zones?.find((z) => z.id === 'SAR 114');
    expect(sar).toMatchObject({ osm: 1, approx: 1, lower: 'FL 245' });
    expect(sar?.ring?.length).toBeGreaterThan(20);
    expect(droneZones([real], null).features.some((f) => f.properties.code === 'SAR 114')).toBe(false);
    expect(zonesAt(droneZones([real], null), -40.177865, -64.260465).map((z) => z.name)).toContain('Paisaje Protegido Camino Colonia La Luisa');
  });

  it('paquete real militar: Gendarmería, Prefectura y PSA como fuerzas de seguridad, Devoto, y las cárceles del SPF con su crédito', () => {
    const real = JSON.parse(readFileSync('public/data/military-AR.json', 'utf8')) as MilitaryPack;
    const types = new Set(real.installations.filter((i) => i.k === 'sec').map((i) => i.t));
    expect([...types].sort()).toEqual(['gna', 'pna', 'psa']);
    expect(real.installations.some((i) => i.k === 'prison' && /Complejo Penitenciario Federal de la Ciudad/.test(i.n ?? ''))).toBe(true);
    expect(real.spfSource?.license).toBe('CC BY 4.0');
    expect(real.installations.some((i) => i.o === 'Servicio Penitenciario Federal' && i.pt)).toBe(true);
  });

  // Desde la Res. ANAC 330/2026 la Parte 77 se refiere a los aeródromos de uso público: los privados y los militares no.
  const publicPack = { ...pack, aerodromes: [...pack.aerodromes, { id: 'HPU', n: 'Helipuerto público', lat: -34.5, lon: -58.5, t: 'hp' as const, p: 1 as const }] };
  it('antenas: 3 km en los aeródromos públicos y 250 m en los helipuertos públicos; privados y militares no', () => {
    const mil = { id: 'ESC', n: 'Escuela de Aviación Militar', lat: -31.4, lon: -64.3, t: 'ad' as const, c: 1 as const, m: 1 as const };
    const zones = antennaZones([{ ...publicPack, aerodromes: [...publicPack.aerodromes, mil] }]).features;
    expect(zones.map((f) => `${f.properties.z}:${f.properties.code}`)).toEqual(['antAd:SAAR', 'antHp:HPU']);
    const [lon, lat] = zones[1]!.geometry.coordinates[0]![0] as [number, number];
    expect(Math.abs(distanceMeters({ lat: -34.5, lon: -58.5 }, { lat, lon }) - 250)).toBeLessThan(5);
  });

  it('aviso de antenas en un punto: el público más cercano dentro de 3 km (aeródromo) o 250 m (helipuerto); lejos o privado, nada', () => {
    expect(antennaNear([publicPack], -32.91, -60.79)).toMatchObject({ a: { icao: 'SAAR' } });
    expect(antennaNear([publicPack], -34.5, -58.502)).toMatchObject({ a: { id: 'HPU' } });
    expect(antennaNear([publicPack], -34.5, -58.52)).toBeNull();
    // Privados: sin aviso (Coronel Bogado, el helipuerto de Nordelta).
    expect(antennaNear([publicPack], -33.27, -60.57)).toBeNull();
    expect(antennaNear([publicPack], -34.4, -58.642)).toBeNull();
    expect(antennaNear([pack], -36, -62)).toBeNull();
  });

  it('radioayudas: círculo de 1000 m en Antenas y aviso a menos de 1000 m (RAAC 77.110)', () => {
    const vor = { id: 'EZE', n: 'Ezeiza', t: 'VOR-DME', lat: -34.8, lon: -58.5 };
    const withNav = { ...pack, aerodromes: [], navaids: [vor] };
    expect(antennaZones([withNav]).features.map((f) => `${f.properties.z}:${f.properties.code}`)).toEqual(['antNav:EZE']);
    expect(navaidNear([withNav], -34.8, -58.509)).toMatchObject({ nav: { id: 'EZE' } });
    expect(navaidNear([withNav], -34.8, -58.52)).toBeNull();
    const ar = JSON.parse(readFileSync('public/data/airspace-AR.json', 'utf8')) as AirspacePack;
    expect(ar.navaids!.length).toBeGreaterThan(100);
  });

  it('zonas en un punto: rojas primero, sin la franja de 1 NM si ya está adentro de la instalación; lejos, ninguna', () => {
    const fc = droneZones([pack], null);
    expect(zonesAt(fc, -34.4, -58.64).map((z) => z.z)).toEqual(['hp1']);
    expect(zonesAt(fc, -34.4, -58.665).map((z) => z.z)).toEqual(['hp2']);
    expect(zonesAt(fc, -32.91, -60.79).map((z) => `${z.z}:${z.code}`)).toEqual(['ad:SAAR']);
    expect(zonesAt(fc, -36, -62)).toEqual([]);
    const mil = militaryZones([
      { country: 'AR', generatedAt: '', source: { name: '', url: '', license: '', date: '' }, bufferM: 1852,
        installations: [{ n: 'Cuartel', k: 'mil', t: 'barracks', polys: [[[-60, -30], [-59.99, -30], [-59.99, -29.99], [-60, -29.99], [-60, -30]]] }],
        buffer: [[[[-60.03, -30.03], [-59.96, -30.03], [-59.96, -29.96], [-60.03, -29.96], [-60.03, -30.03]]]] },
    ]);
    expect(zonesAt(mil, -29.995, -59.995).map((z) => z.z)).toEqual(['mil']);
    expect(zonesAt(mil, -30.02, -60.02).map((z) => z.z)).toEqual(['milNm']);
  });

  it('militares: la franja de 1 NM abajo y cada instalación encima, todo en rojo; los puntos como un círculo chico', () => {
    const zones = militaryZones([
      {
        country: 'AR',
        generatedAt: '2026-12-20',
        source: { name: 'OSM', url: '', license: 'ODbL', date: '2026-12-06' },
        bufferM: 1852,
        installations: [
          { n: 'Campo de Mayo', k: 'mil', t: 'garrison', polys: [[[-58.7, -34.57], [-58.6, -34.57], [-58.6, -34.5], [-58.7, -34.57]]] },
          { n: null, k: 'prison', t: 'prison', pt: [-58.5, -34.6] },
        ],
        buffer: [[[[-58.72, -34.59], [-58.58, -34.59], [-58.58, -34.48], [-58.72, -34.59]]]],
      },
    ]).features;
    expect(zones.map((f) => `${f.properties.z}:${f.properties.level}:${f.properties.milType ?? ''}`)).toEqual(['milNm:red:', 'mil:red:garrison', 'prison:red:prison']);
    expect(zones[2]!.geometry.type).toBe('MultiPolygon');
  });

  it('franja de 1 NM: la instalación más cercana, con la distancia al borde (0 adentro) o al punto; lejos, ninguna', () => {
    const mil: MilitaryPack = {
      country: 'AR',
      generatedAt: '2026-12-20',
      source: { name: 'OSM', url: '', license: 'ODbL', date: '2026-12-06' },
      bufferM: 1852,
      installations: [
        { n: 'Cuartel', k: 'mil', t: 'barracks', polys: [[[-60, -30], [-59.99, -30], [-59.99, -29.99], [-60, -29.99], [-60, -30]]] },
        { n: 'Gendarmería', k: 'sec', t: 'gna', pt: [-59.97, -30] },
      ],
      buffer: [],
    };
    // 0,001° al sur del borde sur del cuartel: unos 110 m.
    expect(militaryNear([mil], -30.001, -59.995)).toMatchObject({ i: { n: 'Cuartel' } });
    expect(militaryNear([mil], -30.001, -59.995)!.m).toBeCloseTo(110.6, 0);
    expect(militaryNear([mil], -29.995, -59.995)!.m).toBe(0);
    expect(militaryNear([mil], -30, -59.971)).toMatchObject({ i: { t: 'gna' } });
    expect(militaryNear([mil], -31, -60)).toBeNull();
  });

  it('otros países: los círculos de su norma con su texto (Bolivia: 6 km rojo y anillo de 6 a 9 km amarillo; Paraguay: zonas de la DINAC)', () => {
    const bo = JSON.parse(readFileSync('public/data/airspace-BO.json', 'utf8')) as AirspacePack;
    const py = JSON.parse(readFileSync('public/data/airspace-PY.json', 'utf8')) as AirspacePack;
    const fc = droneZones([bo, py], null);
    // Aeropuerto de El Alto (SLLP).
    const lp = zonesAt(fc, -16.5133, -68.1923);
    expect(lp[0]).toMatchObject({ z: 'fx', fk: 'BO.ad', level: 'red' });
    const ring = fc.features.find((f) => f.properties.fk === 'BO.adAuth')!;
    expect(ring.geometry.coordinates).toHaveLength(2);
    // Silvio Pettirossi (SGAS): zona restringida de 8,5 km; el Palacio de López, prohibida.
    expect(zonesAt(fc, -25.24, -57.519).map((z) => z.fk)).toContain('PY.R');
    expect(zonesAt(fc, -25.2871, -57.6549)).toContainEqual(expect.objectContaining({ fk: 'PY.P', remarks: 'PODER JUDICIAL', limits: '1500 m' }));
    // Perú: 4 km del Jorge Chávez (SPJC) en rojo; a 5 km mar adentro, nada.
    const pe = droneZones([JSON.parse(readFileSync('public/data/airspace-PE.json', 'utf8')) as AirspacePack], null);
    expect(zonesAt(pe, -12.0194, -77.1179)).toContainEqual(expect.objectContaining({ fk: 'PE.ad', level: 'red', code: 'SPJC' }));
    expect(zonesAt(pe, -12.0194, -77.1179 - 5000 / 108_900)).toHaveLength(0);
    // Uruguay: la Torre Ejecutiva (SU P41) en rojo dentro de los 9 km de referencia de Carrasco (SUMU), en amarillo.
    const uy = droneZones([JSON.parse(readFileSync('public/data/airspace-UY.json', 'utf8')) as AirspacePack], null);
    expect(zonesAt(uy, -34.9072, -56.2)).toContainEqual(expect.objectContaining({ fk: 'UY.P', level: 'red', code: 'SU P41', limits: '450 m' }));
    expect(zonesAt(uy, -34.8384, -56.0308)).toContainEqual(expect.objectContaining({ fk: 'UY.ad', level: 'yellow', code: 'SUMU' }));
    const milUy = JSON.parse(readFileSync('public/data/military-UY.json', 'utf8')) as MilitaryPack;
    expect(milUy.buffer).toHaveLength(0);
    expect(militaryZones([milUy]).features.every((f) => f.properties.fk === 'UY.mil')).toBe(true);
    // Chile: el rectángulo de una pista de Pudahuel (SCEL).
    const cl = droneZones([JSON.parse(readFileSync('public/data/airspace-CL.json', 'utf8')) as AirspacePack], null);
    expect(zonesAt(cl, -33.393, -70.7858)).toContainEqual(expect.objectContaining({ fk: 'CL.rwy', level: 'red', code: 'SCEL' }));
    // Brasil: Guarulhos (SBGR) con su pista; en el centro, rojo; a 3 km de costado, amarillo (techo); a 3 km sobre el eje, rojo (sector).
    const br = droneZones([JSON.parse(readFileSync('public/data/airspace-BR.json', 'utf8')) as AirspacePack], null);
    const gr = (JSON.parse(readFileSync('public/data/airspace-BR.json', 'utf8')) as AirspacePack).circles!.find((c) => c.c === 'SBGR' && c.seg)!;
    const [x1, y1, x2, y2] = gr.seg!;
    const len = Math.hypot((x2 - x1) * Math.cos((y1 * Math.PI) / 180), y2 - y1);
    const [ex, ey] = [(x2 - x1) / len, (y2 - y1) / len];
    const along = 3000 / 111_320;
    expect(zonesAt(br, (y1 + y2) / 2, (x1 + x2) / 2)[0]).toMatchObject({ fk: 'BR.ad', level: 'red', code: 'SBGR' });
    expect(zonesAt(br, y2 + ey * along, x2 + ex * along)).toContainEqual(expect.objectContaining({ fk: 'BR.ad', code: 'SBGR' }));
    // Al costado (perpendicular al eje, desde el centro de la pista): fuera del sector, solo el anillo con techo.
    expect(zonesAt(br, (y1 + y2) / 2 + ex * along, (x1 + x2) / 2 - ey * along).filter((z) => z.code === 'SBGR').map((z) => z.fk)).toEqual(['BR.adLim']);
    const mil = JSON.parse(readFileSync('public/data/military-BO.json', 'utf8')) as MilitaryPack;
    expect(mil.bufferM).toBe(2000);
    // Bases y unidades de policía (no los módulos ni las estaciones).
    expect(mil.installations.filter((i) => i.t === 'policeBase').length).toBeGreaterThan(20);
    expect(mil.installations.some((i) => i.t === 'policeBase' && /^(m[oó]dulo|estaci[oó]n)/i.test(i.n ?? ''))).toBe(false);
    expect(militaryZones([mil]).features.every((f) => f.properties.fk === 'BO.milNm' || f.properties.fk === 'BO.mil')).toBe(true);
  });

  it('zonas de la AIP: en rojo solo las que empiezan en el suelo (o hasta 400 ft), con límites y observaciones', () => {
    const withZones: AirspacePack = {
      ...pack,
      aerodromes: [],
      zones: [
        { id: 'SAP 4', t: 'P', n: 'TERMOELÉCTRICA', upper: '3000 FT', lower: 'GND', lowerFt: 0, circle: [-60.28, -33.45, 800], remarks: 'Prohibido el sobrevuelo.' },
        { id: 'SAR 7', t: 'R', n: 'CACHARI', upper: 'UNL', lower: '2000 FTAGL', lowerFt: 2000, ring: [[-59, -36], [-59.5, -36], [-59.5, -36.5], [-59, -36]], remarks: '' },
        { id: 'SAR 1', t: 'R', n: 'CAPITAL FEDERAL', upper: 'FL 95', lower: 'GND', lowerFt: 0, ring: [[-58.46, -34.53], [-58.3, -34.65], [-58.45, -34.7], [-58.46, -34.53]], approx: 1, remarks: 'Zona densamente poblada.' },
      ],
    };
    const zones = droneZones([withZones], null).features.map((f) => f.properties);
    expect(zones.map((z) => `${z.code}:${z.level}:${z.limits}:${z.approx}`)).toEqual(['SAP 4:red:GND – 3000 FT:false', 'SAR 1:red:GND – FL 95:true']);
  });

  it('Cercanos: aeródromos y helipuertos van a su opción y reemplazan al aeropuerto de OSM del mismo lugar', () => {
    const anac = airspaceNearby([pack], -32.9, -60.78);
    expect(anac.map((p) => transportIdOf(p.detail))).toEqual(['airport', 'airport', 'heliport']);
    expect(anac[0]!.detail).toBe('Aeródromo SAAR');
    expect(anac[0]!.note).toBe('Público, controlado');
    const osm = { ...anac[0]!, key: 'osm', detail: 'Aeropuerto ROS', lat: -32.91, lon: -60.79, source: 'osm' } as NearbyPlace;
    const bus = { ...osm, key: 'bus', detail: 'Terminal de ómnibus' };
    expect(withoutAirportTwins([osm, bus], anac).map((p) => p.key)).toEqual(['bus']);
  });

  it('el paquete real de Argentina tiene los controlados y los helipuertos', () => {
    const real = JSON.parse(readFileSync('public/data/airspace-AR.json', 'utf8')) as AirspacePack;
    expect(real.aerodromes.filter((a) => a.c).length).toBeGreaterThan(40);
    expect(real.aerodromes.filter((a) => a.t === 'hp').length).toBeGreaterThan(80);
    expect(real.aerodromes.find((a) => a.icao === 'SAEZ')?.c).toBe(1);
    // ENR 5.1: unas 80 zonas, cada una con círculo o anillo cerrado dentro de la Argentina.
    expect(real.zones!.length).toBeGreaterThan(70);
    for (const z of real.zones!) {
      const pts = z.circle ? [z.circle] : z.ring!;
      expect(pts.length).toBeGreaterThan(0);
      for (const [lon, lat] of pts) expect(lon > -74 && lon < -53 && lat > -56 && lat < -21).toBe(true);
    }
  });
});
