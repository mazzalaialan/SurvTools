import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nearestStations, NEAR_KM, tideCurve, tideExtremes, tideLevelAt, tideName, type TidesData } from './tides';

const data = JSON.parse(readFileSync(new URL('../../../public/data/tides.json', import.meta.url), 'utf8')) as TidesData;
const byName = (name: string) => data.stations.find((s) => s.name === name)!;

describe('mareas sin conexión', () => {
  it('el archivo trae estaciones de Argentina, Brasil, Chile y Perú con sus constantes y la fuente', () => {
    expect(data.stations.length).toBeGreaterThanOrEqual(40);
    expect(new Set(data.stations.map((s) => s.country))).toEqual(new Set(['AR', 'BR', 'CL', 'PE']));
    expect(data.source).toContain('CC BY 4.0');
    for (const s of data.stations) {
      expect(s.constituents.length).toBeGreaterThanOrEqual(8);
      expect(s.constituents.some(([n]) => n === 'M2')).toBe(true);
      expect(Number.isFinite(s.lat) && Number.isFinite(s.lon)).toBe(true);
    }
  });

  it('la estación más cercana de un punto', () => {
    // Puerto Madryn, Valparaíso y El Callao.
    expect(nearestStations(data.stations, -42.77, -65.04)[0]!.station.name).toBe('Puerto Madryn');
    expect(nearestStations(data.stations, -33.0, -71.6)[0]!.station.name).toBe('Valparaíso');
    expect(nearestStations(data.stations, -12.06, -77.15)[0]!.station.name).toBe('Callao');
    expect(nearestStations(data.stations, -42.77, -65.04, 3)).toHaveLength(3);
  });

  it('Brasil: 19 puertos del Amapá a Rio Grande, con su nombre en portugués y sin series repetidas del mismo puerto', () => {
    const br = data.stations.filter((s) => s.country === 'BR');
    expect(br.length).toBeGreaterThanOrEqual(18);
    for (const s of br) expect(s.name).not.toMatch(/USCGS|SSN| CG$|Fer-de|Peter and Paul/);
    for (const a of br) for (const b of br) if (a !== b) expect(Math.hypot(a.lat - b.lat, a.lon - b.lon)).toBeGreaterThan(0.05);
    expect(nearestStations(data.stations, -22.95, -43.2)[0]!.station.name).toBe('Rio de Janeiro (Ilha Fiscal)');
    expect(nearestStations(data.stations, -2.53, -44.3)[0]!.station.name).toBe('São Luís (Porto da Madeira)');
    expect(nearestStations(data.stations, -8.06, -34.87)[0]!.station.name).toBe('Recife');
  });

  it('el nombre cambia según el idioma de la app, y si no hay uno propio queda el del lugar', () => {
    const sp = byName('Arquipélago de São Pedro e São Paulo');
    expect(tideName(sp, 'es')).toBe('Archipiélago de San Pedro y San Pablo');
    expect(tideName(sp, 'en')).toBe('Saint Peter and Saint Paul Archipelago');
    expect(tideName(sp, 'pt-BR')).toBe('Arquipélago de São Pedro e São Paulo');
    const pascua = byName('Isla de Pascua');
    expect([tideName(pascua, 'es'), tideName(pascua, 'en'), tideName(pascua, 'pt')]).toEqual(['Isla de Pascua', 'Easter Island', 'Ilha de Páscoa']);
    expect(tideName(byName('Puerto Madryn'), 'en')).toBe('Puerto Madryn');
    // Sin nombres en inglés ni sin tildes heredados de la base.
    for (const s of data.stations) expect(s.name).not.toMatch(/^(Easter|Valparaiso|San Felix|Diego Ramirez|Juan Fernandez|Mar Del Plata|San Martin|Lobos-de-Afuera)$/);
  });

  it('Montevideo (Uruguay no tiene estación): la más cercana está más lejos que el límite de «cercana»', () => {
    const [near] = nearestStations(data.stations, -34.9, -56.2);
    expect(near!.station.name).toBe('Buenos Aires');
    expect(near!.km).toBeGreaterThan(100);
    expect(NEAR_KM).toBe(100);
  });

  it('las pleamares y bajamares se alternan, con la amplitud propia de cada costa', () => {
    const start = new Date('2026-11-14T00:00:00Z');
    const end = new Date('2026-11-17T00:00:00Z');
    const range = (name: string) => {
      const ex = tideExtremes(byName(name), start, end);
      expect(ex.length).toBeGreaterThanOrEqual(8);
      for (let i = 1; i < ex.length; i++) expect(ex[i]!.high).toBe(!ex[i - 1]!.high);
      return Math.max(...ex.map((e) => e.level)) - Math.min(...ex.map((e) => e.level));
    };
    // Golfo Nuevo (macromareal) contra el Callao (micromareal): la diferencia es enorme.
    expect(range('Puerto Madryn')).toBeGreaterThan(2.5);
    expect(range('Callao')).toBeLessThan(1.2);
    // Brasil: São Luís, de las mareas más grandes del país (más de 4 m en sicigias), contra Rio Grande, casi sin marea.
    expect(range('São Luís (Porto da Madeira)')).toBeGreaterThan(4);
    expect(range('Rio de Janeiro (Ilha Fiscal)')).toBeLessThan(1.6);
    // En Rio Grande y Rio el predictor daba dos bajamares o dos pleamares seguidas: queda la más marcada.
    expect(range('Rio Grande')).toBeLessThan(0.8);
  });

  it('el gráfico trae un punto cada 20 minutos y la altura en un instante coincide con la curva', () => {
    const s = byName('Valparaíso');
    const start = new Date('2026-11-14T00:00:00Z');
    const curve = tideCurve(s, start, new Date(start.getTime() + 24 * 3600_000), 20);
    expect(curve.length).toBeGreaterThanOrEqual(72);
    expect(tideLevelAt(s, curve[10]!.time)).toBeCloseTo(curve[10]!.level, 2);
  });
});

describe('estuario del Río de la Plata', () => {
  it('Buenos Aires y los lugares dentro del estuario avisan que el viento cambia la marea real', async () => {
    const { isEstuary } = await import('./tides');
    expect(isEstuary({ name: 'Buenos Aires' }, -34.6, -58.4)).toBe(true);
    // Montevideo, Colonia y el Delta (estación más cercana: Buenos Aires u otra).
    expect(isEstuary({ name: 'Mar Del Plata' }, -34.9, -56.2)).toBe(true);
    expect(isEstuary({ name: 'Mar Del Plata' }, -34.2, -58.6)).toBe(true);
    // La costa abierta o el Pacífico no.
    expect(isEstuary({ name: 'Mar Del Plata' }, -38.0, -57.55)).toBe(false);
    expect(isEstuary({ name: 'Valparaiso' }, -33.0, -71.6)).toBe(false);
    expect(isEstuary({ name: 'Puerto Madryn' }, -42.77, -65.04)).toBe(false);
  });
});
