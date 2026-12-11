import { describe, expect, it } from 'vitest';
import { BANDS, drapAt, hfForecast, lowestUsable, nearStations, openness, stationAt, type HfData, type HfStation } from './hfPropagation';

// Lecturas reales del 2026-12-11 20:00 UTC (GET /api/hf con el servidor recién instalado: sin ciclo del día todavía).
const empty = () => Array<number | null>(24).fill(null);
const st = (code: string, name: string, lat: number, lon: number, at: string, fof2: number, mufd: number): HfStation => ({
  code, name, lat, lon, last: { at, fof2, mufd }, fof2: empty(), mufd: empty(), days: Array<number>(24).fill(0),
});
const BB = st('BBJ3R', 'Bahia Blanca, Argentina', -38.7, -62.3, '2026-12-11T20:00:00.000Z', 10.5, 33.6);
const TU = st('TUJ2O', 'Tucuman, Argentina TUJ2O', -26.9, -65.4, '2026-12-11T20:00:00.000Z', 11.9, 34.5);
const data: HfData = { generatedAt: '2026-12-11T20:10:00Z', credits: '', stations: [BB, TU], drap: null };
const NOW = Date.parse('2026-12-11T20:10:00Z');
const BSAS = { lat: -34.6, lon: -58.4 };
const band = (id: string) => BANDS.findIndex((b) => b.id === id);

describe('propagación de HF', () => {
  it('usa las dos ionosondas más cercanas, con más peso la más cerca', () => {
    const n = nearStations(BSAS, [TU, BB, st('BVJ03', 'Boa Vista', 2.8, -60.7, '2026-12-11T19:50:00Z', 10, 30)]);
    expect(n.map((x) => x.station.code)).toEqual(['BBJ3R', 'TUJ2O']);
    expect(n[0]!.w).toBeGreaterThan(n[1]!.w);
    expect(nearStations({ lat: 40, lon: -3 }, [BB, TU])).toEqual([]);
  });

  it('cerca abre debajo de la foF2; lejos, debajo del 85 % de la MUF', () => {
    const ion = { fof2: 10.5, mufd: 33.6 };
    expect(openness(7.1, ion, 0, 'near')).toBe(2);
    expect(openness(11.5, ion, 0, 'near')).toBe(1);
    expect(openness(14.2, ion, 0, 'near')).toBe(0);
    expect(openness(14.2, ion, 0, 'far')).toBe(2);
    expect(openness(30, ion, 0, 'far')).toBe(1);
    expect(openness(34, ion, 0, 'far')).toBe(0);
    // La absorción de día cierra 160 m y deja dudosa la banda apenas arriba.
    expect(openness(1.9, ion, 3, 'near')).toBe(0);
    expect(openness(3.65, ion, 3, 'near')).toBe(1);
  });

  it('la capa D solo absorbe de día, más en el camino oblicuo, y el D-RAP solo si es reciente', () => {
    expect(lowestUsable(-5, 0, 'near')).toBe(0);
    expect(lowestUsable(80, 0, 'far')).toBeGreaterThan(lowestUsable(80, 0, 'near'));
    const drap = { validAt: '2026-12-11T20:00:00Z', lats: [-34, -36], lons: [-62, -58], mhz: [[5, 6], [7, 8]] };
    expect(drapAt(drap, BSAS, NOW)).toBe(6);
    expect(drapAt(drap, BSAS, NOW + 2 * 3_600_000)).toBe(0);
  });

  it('con el ciclo del día propio, la hora sigue la mediana con el ajuste de hoy, que se pierde en 12 h', () => {
    const s = { ...BB, fof2: Array<number | null>(24).fill(8), mufd: Array<number | null>(24).fill(28), days: Array<number>(24).fill(10) };
    s.fof2[20] = 7; // la mediana de las 20 UTC: hoy midió 10,5, un 50 % arriba
    s.fof2[4] = 4;
    expect(stationAt(s, Date.parse('2026-12-11T20:00:00Z'))!.fof2).toBeCloseTo(10.5);
    expect(stationAt(s, Date.parse('2026-12-12T02:00:00Z'))!.fof2).toBeCloseTo(8 * (1 + (10.5 / 7 - 1) * 0.5));
    expect(stationAt(s, Date.parse('2026-12-12T08:00:00Z'))!.fof2).toBeCloseTo(8);
    expect(stationAt(s, Date.parse('2026-12-12T04:00:00Z'))!.measured).toBe(true);
  });

  it('en Buenos Aires, a la tarde y a la madrugada, con las lecturas reales', () => {
    const f = hfForecast(data, BSAS, NOW, 12, 2)!;
    expect(f.stations[0]!.name).toMatch(/Bahia Blanca/);
    expect(f.measured).toBe(false);
    expect(f.hours).toHaveLength(12);
    const tarde = f.hours[0]!;
    expect(tarde.near[band('40')]).toBe(2);
    expect(tarde.near[band('20')]).toBe(0);
    expect(tarde.far[band('20')]).toBe(2);
    expect(tarde.far[band('160')]).toBe(0);
    // 06 UTC (03 en Buenos Aires): sin sol, la foF2 baja y abren las bandas bajas.
    const noche = f.hours.find((h) => new Date(h.at).getUTCHours() === 6)!;
    expect(noche.foF2).toBeLessThan(tarde.foF2);
    expect(noche.near[band('160')]).toBe(2);
    expect(noche.near[band('80')]).toBe(2);
    expect(noche.near[band('15')]).toBe(0);
  });
});
