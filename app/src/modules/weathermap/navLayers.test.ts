import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BoCatalog, BoLevels } from '@/modules/navigation/bolivia';
import type { RiverReading, RiversData } from '@/modules/navigation/rivers';
import type { TidesData } from '@/modules/navigation/tides';
import type { GeoData } from './geo';
import type { UyLevels } from '@/modules/navigation/uruguayRivers';
import { boPoints, inaPoints, tidePoints, uyPoints } from './navLayers';

const read = <T,>(f: string) => JSON.parse(readFileSync(new URL(`../../../public/data/${f}`, import.meta.url), 'utf8')) as T;
const ina = read<RiversData>('rivers-AR.json');
const bo = read<BoCatalog>('rivers-BO.json');
const tides = read<TidesData>('tides.json');
const geo = JSON.parse(readFileSync(new URL('./geo-data.json', import.meta.url), 'utf8')) as GeoData;

describe('capas de Navegación del mapa', () => {
  it('cada estación del INA es un punto, con su estado según los umbrales y «sin dato» si no hay lectura', () => {
    const withAlert = ina.stations.find((s) => s.alert !== null)!;
    const readings = new Map<number, RiverReading>([[withAlert.series, { level: withAlert.alert! + 0.1, at: '2026-11-14T12:00:00Z', change: 0 } as RiverReading]]);
    const points = inaPoints(ina.stations, readings);
    expect(points).toHaveLength(ina.stations.length);
    expect(points.find((p) => p.id === `ina-${withAlert.id}`)!.state).toMatch(/alert|evac/);
    expect(points.filter((p) => p.state === 'unknown')).toHaveLength(ina.stations.length - 1);
  });

  it('en Bolivia solo se dibujan las estaciones con lectura en el reporte', () => {
    const levels: BoLevels = { reportDate: '2026-11-12', fetchedAt: 0, url: '', readings: [{ station: bo.stations[0]!.name, river: 'X', prevDate: '2026-11-11', prevCm: 10, lastDate: '2026-11-12', lastCm: 12, zeroCm: null, trend: 'rising' }] };
    const points = boPoints(bo, levels);
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ source: 'bo', level: 12, trend: 'rising', state: 'unknown' });
    expect(boPoints(bo, null)).toEqual([]);
  });

  it('en Bolivia la estación que sale en la planilla del pronóstico del SENAMHI lleva su amenaza (la peor si sale en varias tablas)', () => {
    const levels: BoLevels = { reportDate: '2026-11-12', fetchedAt: 0, url: '', readings: [{ station: 'CAMIACO', river: 'MAMORE', prevDate: '2026-11-11', prevCm: 10, lastDate: '2026-11-12', lastCm: 12, zeroCm: null, trend: 'rising' }, { station: 'SICHEZ', river: 'SICHEZ', prevDate: '2026-11-11', prevCm: 10, lastDate: '2026-11-12', lastCm: 12, zeroCm: null, trend: 'steady' }] };
    const catalog: BoCatalog = { generatedAt: '', source: '', stations: [{ name: 'CAMIACO', lat: -15, lon: -64, approx: false }, { name: 'SICHEZ', lat: -17, lon: -65, approx: false }] };
    const row = (station: string, threat: 'yellow' | 'orange' | 'red', until: number | null = null) => ({ station, river: 'x', threat, trend: 'rises' as const, untilOverflow: until, unit: until === null ? null : ('m' as const), period: '13 al 15 noviembre' });
    const points = boPoints(catalog, levels, [row('Camiaco', 'yellow', 6.54), row('Camiaco', 'orange', 1), row('Otra', 'red')]);
    expect(points.find((p) => p.name === 'CAMIACO')).toMatchObject({ threat: 'orange', forecast: { untilOverflow: 1 } });
    expect(points.find((p) => p.name === 'SICHEZ')!.threat).toBeUndefined();
    // Sin planilla (servidor viejo o sin conexión) queda como antes.
    expect(boPoints(catalog, levels, null).every((p) => p.threat === undefined)).toBe(true);
  });

  it('las estaciones de Uruguay (CARU y DINAGUA) son puntos sin umbrales, con su fuente, quién mide y cuánto cambió', () => {
    const levels: UyLevels = {
      fetchedAt: 0,
      sources: { caru: true, dinagua: true },
      stations: [
        { id: 'caru-salto', name: 'Salto', source: 'CARU', provider: 'CARU', lat: -31.39, lon: -57.96, level: 5.2, at: '2026-11-15T12:00:00-03:00', change: 0.1, trend: 'rising' },
        { id: 'dinagua-1', name: 'Paso de los Toros', source: 'DINAGUA', provider: 'UTE', lat: -32.8, lon: -56.5, level: 3, at: '2026-11-15T11:00:00-03:00', change: null, trend: null },
      ],
    };
    const points = uyPoints(levels);
    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({ id: 'uy-caru-salto', source: 'uy', state: 'unknown', level: 5.2, uySource: 'CARU', provider: 'CARU', change: 0.1, trend: 'rising', alert: null });
    expect(points[1]!.trend).toBeUndefined();
    expect(uyPoints(null)).toEqual([]);
  });

  it('una estación de mareas por punto', () => {
    expect(tidePoints(tides)).toHaveLength(tides.stations.length);
  });

  it('el mapa base trae ríos de América del Sur con sus líneas, incluidos los grandes y los brazos del Delta con estaciones de nivel', () => {
    expect(geo.rivers.length).toBeGreaterThan(100);
    const names = new Set(geo.rivers.map((r) => r.name));
    for (const n of ['Paraná', 'Uruguay', 'Colorado', 'Madeira', 'Bío-Bío']) expect(names.has(n), n).toBe(true);
    for (const n of ['Río Paraná de las Palmas', 'Río Paraná Guazú', 'Río Luján', 'Río Paraguay']) expect(names.has(n), n).toBe(true);
    expect(geo.source).toContain('OpenStreetMap');
    for (const r of geo.rivers) for (const l of r.lines) expect(l.length % 2 === 0 && l.length >= 4).toBe(true);
  });
});

describe('islas con estación de marea en el mapa base', () => {
  it('toda estación de marea tiene tierra dibujada a menos de 25 km (Fernando de Noronha, San Félix y São Pedro e São Paulo, de OpenStreetMap)', async () => {
    const tides = JSON.parse(readFileSync(new URL('../../../public/data/tides.json', import.meta.url), 'utf8')) as { stations: { name: string; lat: number; lon: number }[] };
    const area = (r: number[]) => {
      let a = 0;
      for (let i = 0; i < r.length - 2; i += 2) a += r[i]! * r[i + 3]! - r[i + 2]! * r[i + 1]!;
      return Math.abs(a / 2);
    };
    const land = [...geo.regions, ...geo.neighbors, ...geo.borders].flatMap((f) => f.rings).filter((r) => area(r) >= 0.002).concat(geo.islands ?? []);
    expect((geo.islands ?? []).length).toBeGreaterThanOrEqual(5);
    for (const s of tides.stations) {
      if (s.lon < -100) continue; // Isla de Pascua: fuera del mapa de América del Sur
      let best = Infinity;
      for (const r of land) for (let i = 0; i < r.length; i += 2) best = Math.min(best, Math.hypot((r[i]! - s.lon) * Math.cos((s.lat * Math.PI) / 180), r[i + 1]! - s.lat) * 111);
      expect(best, s.name).toBeLessThan(25);
    }
  });
});
