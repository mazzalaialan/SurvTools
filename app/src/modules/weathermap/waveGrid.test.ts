import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWaveGrid, gridUrl, loadSavedGrid, parseGrid, saveGrid, waveSegments, WAVE_COASTS, WAVE_GRID } from './waveGrid';

const cell = (lat: number, lon: number, h: number | null, extra: Record<string, number | null> = {}) => ({
  latitude: lat,
  longitude: lon,
  current: { time: 1_800_000_000, wave_height: h, wave_period: 8, wave_direction: 200, swell_wave_height: 1.2, swell_wave_period: 11, ...extra },
});

describe('oleaje en el mapa', () => {
  it('la grilla tiene unos 80 puntos de mar, sin repetir, dentro de Sudamérica, y entra en una consulta', () => {
    expect(WAVE_GRID.length).toBeGreaterThanOrEqual(75);
    // Open-Meteo acepta hasta 1000 coordenadas por pedido; cada punto pesa una llamada (cada 30 min, debajo de las 10.000 diarias).
    expect(WAVE_GRID.length * 48).toBeLessThan(5000);
    expect(new Set(WAVE_GRID.map((p) => p.join(','))).size).toBe(WAVE_GRID.length);
    for (const [lat, lon] of WAVE_GRID) {
      expect(lat).toBeGreaterThan(-56);
      expect(lat).toBeLessThan(5);
      expect(lon).toBeGreaterThan(-83);
      expect(lon).toBeLessThan(-34);
    }
  });

  it('el Atlántico arranca frente al Oiapoque, pasa por el Chuí sin cortarse y sigue a Uruguay; Brasil cada ~150-220 km', () => {
    const atl = WAVE_COASTS[0]!;
    expect(atl[0]![0]).toBeGreaterThan(3.5);
    const km = (a: [number, number], b: [number, number]) => {
      const r = Math.PI / 180;
      const h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
      return 2 * 6371 * Math.asin(Math.sqrt(h));
    };
    const chui = atl.findIndex(([lat]) => lat < -33.5);
    expect(atl[chui + 1]).toEqual([-35.3, -53.2]);
    for (let i = 1; i <= chui + 1; i++) expect(km(atl[i - 1]!, atl[i]!)).toBeLessThanOrEqual(220);
  });

  it('la grilla son tres costas ordenadas de norte a sur, y cada punto sabe qué lugar ocupa', () => {
    expect(WAVE_COASTS).toHaveLength(3);
    for (const coast of WAVE_COASTS.slice(0, 2)) for (let i = 1; i < coast.length; i++) if (coast[i]![0] > coast[i - 1]![0] + 0.01) throw new Error('la cadena no va de norte a sur');
    expect(WAVE_GRID).toEqual(WAVE_COASTS.flat());
  });

  it('une de a dos los puntos vecinos con dato; los que quedan sin vecino van solos', () => {
    const spot = (index: number) => ({ index, lat: -1, lon: -1, height: 1, period: null, direction: null, swellHeight: null, swellPeriod: null });
    // 0-1-2 seguidos; el 4 tiene vacío al 3 y al 5; el último del Atlántico y el primero del Pacífico son de costas distintas y no se unen.
    const last = WAVE_COASTS[0]!.length - 1;
    const segs = waveSegments([spot(0), spot(1), spot(2), spot(4), spot(last), spot(last + 1)]);
    expect(segs.map((x) => [x.a.index, x.b?.index ?? null])).toEqual([[0, 1], [1, 2], [4, null], [last, null], [last + 1, null]]);
  });

  it('una sola consulta con todas las coordenadas, al servidor marino (o al propio si la base no es la pública)', () => {
    const url = gridUrl('https://api.open-meteo.com/');
    expect(url.startsWith('https://marine-api.open-meteo.com/v1/marine?latitude=')).toBe(true);
    const lat = new URL(url).searchParams.get('latitude')!.split(',');
    const lon = new URL(url).searchParams.get('longitude')!.split(',');
    expect(lat).toHaveLength(WAVE_GRID.length);
    expect(lon).toHaveLength(WAVE_GRID.length);
    expect(new URL(url).searchParams.get('current')).toContain('wave_height');
    expect(gridUrl('https://clima.mi-servidor.test').startsWith('https://clima.mi-servidor.test/v1/marine')).toBe(true);
  });

  it('lee los puntos con ola y descarta los que el modelo no cubre', () => {
    const g = parseGrid([cell(-38.8, -57, 2.3), cell(-34.6, -58.4, null), cell(-23.7, -71, 1.1, { swell_wave_height: null })], 5)!;
    expect(g.spots).toHaveLength(2);
    expect(g.spots.map((x) => x.index)).toEqual([0, 2]);
    expect(g.spots[0]).toMatchObject({ lat: -38.8, lon: -57, height: 2.3, period: 8, direction: 200, swellHeight: 1.2 });
    expect(g.spots[1]!.swellHeight).toBeNull();
    expect(g.at).toBe(1_800_000_000_000);
    expect(g.fetchedAt).toBe(5);
    expect(parseGrid([cell(-1, -1, null)])).toBeNull();
    expect(parseGrid(null)).toBeNull();
    expect(parseGrid('x')).toBeNull();
  });

  describe('la última grilla guardada', () => {
    // El entorno de pruebas es `node`: sin localStorage, uno mínimo en memoria.
    beforeEach(() => {
      const mem = new Map<string, string>();
      vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
    });
    const spotAt = (index: number, dLat = 0.04) => ({ index, lat: WAVE_GRID[index]![0] + dLat, lon: WAVE_GRID[index]![1], height: 1, period: null, direction: null, swellHeight: null, swellPeriod: null });

    it('se lee si es de la grilla actual', () => {
      saveGrid({ fetchedAt: 1, at: 1, spots: [spotAt(0), spotAt(40)] });
      expect(loadSavedGrid()!.spots).toHaveLength(2);
    });

    it('se descarta si es de otra grilla (los índices ya no caen en sus puntos), para no unir puntos que no son vecinos', () => {
      // Antes de sumar Brasil, el 0 era el punto frente a Rocha (Uruguay).
      saveGrid({ fetchedAt: 1, at: 1, spots: [{ ...spotAt(0), lat: -35.3, lon: -53.2 }] });
      expect(loadSavedGrid()).toBeNull();
      saveGrid({ fetchedAt: 1, at: 1, spots: [{ ...spotAt(0), index: 9999 }] });
      expect(loadSavedGrid()).toBeNull();
    });
  });

  it('con una sola coordenada la respuesta es un objeto y también se lee', () => {
    expect(parseGrid(cell(-38.8, -57, 2.3))!.spots).toHaveLength(1);
  });

  it('un error del servidor se informa', async () => {
    const fake = (async () => new Response('x', { status: 500 })) as unknown as typeof fetch;
    await expect(fetchWaveGrid('https://api.open-meteo.com', fake)).rejects.toThrow('500');
    const ok = (async () => new Response(JSON.stringify([cell(-38.8, -57, 2.3)]))) as unknown as typeof fetch;
    expect((await fetchWaveGrid('https://api.open-meteo.com', ok))!.spots).toHaveLength(1);
  });
});
