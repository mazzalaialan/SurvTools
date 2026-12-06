import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/core/settings/settings';
import { currentDays, fetchOzoneMap, fetchOzonePoint, offlineMap, polarXY, uvCategory } from './ozone';
import { quickRows } from './quickReference';

// Respuesta de /api/ozone del servidor propio con la corrida real del 2026-12-05 a las 12 UTC (ver server/test/ozone.test.ts).
const META = {
  enabled: true,
  run: '2026-12-05T12:00:00Z',
  fetchedAt: '2026-12-06T02:09:00.000Z',
  bounds: { west: -82.2, east: -33.8, north: -9.8, south: -56.2 },
  holeDu: 220,
  days: [
    { date: '2026-12-06', ozone: '/api/ozone/ozone/2026-12-06.png?r=2026-12-05T12', uv: '/api/ozone/uv/2026-12-06.png?r=2026-12-05T12' },
    { date: '2026-12-07', ozone: '/api/ozone/ozone/2026-12-07.png?r=2026-12-05T12', uv: '/api/ozone/uv/2026-12-07.png?r=2026-12-05T12' },
  ],
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('capa de ozono y UV', () => {
  it('lee los metadatos y arma las direcciones completas', async () => {
    const map = await fetchOzoneMap('https://srv.example/', async () => json(META));
    expect(map?.run).toBe('2026-12-05T12:00:00Z');
    expect(map?.days[0]!.uv).toBe('https://srv.example/api/ozone/uv/2026-12-06.png?r=2026-12-05T12');
  });

  it('el gráfico del agujero: dirección de la imagen polar, mínimo, superficie y la vista (servidor desde la 0.149)', async () => {
    const meta = {
      ...META,
      days: [{ ...META.days[0]!, polar: '/api/ozone/polar/2026-12-06.png?r=x', polarMinDu: 142, holeMkm2: 18.4 }, META.days[1]!],
      polarView: { edgeLat: -30, upLon: -60 },
    };
    const map = (await fetchOzoneMap('https://srv.example', async () => json(meta)))!;
    expect(map.days[0]).toMatchObject({ polar: 'https://srv.example/api/ozone/polar/2026-12-06.png?r=x', polarMinDu: 142, holeMkm2: 18.4 });
    expect(map.days[1]!.polar).toBeUndefined();
    expect(map.polarView).toEqual({ edgeLat: -30, upLon: -60 });
    // La misma proyección que el servidor: polo al centro, América del Sur arriba, África a la derecha.
    expect(polarXY(map.polarView!, -90, 0)).toEqual({ x: 0.5, y: 0.5 });
    expect(polarXY(map.polarView!, -30, -60).y).toBeCloseTo(0, 9);
    expect(polarXY(map.polarView!, -35, 20).x).toBeGreaterThan(0.9);
    const offline = await offlineMap(map, async () => new Response(new Uint8Array([137, 80, 78, 71])));
    expect(offline.days[0]!.polar).toMatch(/^data:image\/png;base64,/);
  });

  it('sin la clave de CAMS en el servidor, o sin corrida, no hay capa', async () => {
    expect(await fetchOzoneMap('https://srv.example', async () => json({ enabled: false, run: null, bounds: null, days: [] }))).toBeNull();
    expect(await fetchOzoneMap('https://srv.example', async () => json({ enabled: true, run: null, bounds: null, days: [] }))).toBeNull();
    expect(await fetchOzoneMap('https://srv.example', async () => json({ message: 'Route GET:/api/ozone not found' }, 404))).toBeNull();
    await expect(fetchOzoneMap('https://srv.example', async () => json({}, 500))).rejects.toThrow();
  });

  it('el dato del lugar: fuera del Cono Sur no hay', async () => {
    const days = [{ date: '2026-12-06', uvMax: 12.8, uvClearMax: 13, ozoneDu: 263 }];
    const p = await fetchOzonePoint('https://srv.example', -34.6, -58.4, async (url) => {
      expect(String(url)).toBe('https://srv.example/api/ozone/point?lat=-34.600&lon=-58.400');
      return json({ run: META.run, days });
    });
    expect(p).toEqual({ lat: -34.6, lon: -58.4, run: META.run, days });
    expect(await fetchOzonePoint('https://srv.example', 40, 0, async () => json({ error: 'outside' }, 404))).toBeNull();
  });

  it('guarda las imágenes como data URL para verlas sin conexión (si una falla, queda su dirección)', async () => {
    const map = (await fetchOzoneMap('https://srv.example', async () => json(META)))!;
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const saved = await offlineMap(map, async (url) => (String(url).includes('2026-12-07.png') && String(url).includes('/uv/') ? new Response('', { status: 404 }) : new Response(png)));
    expect(saved.days[0]!.uv).toBe('data:image/png;base64,iVBORw==');
    expect(saved.days[0]!.ozone.startsWith('data:image/png')).toBe(true);
    expect(saved.days[1]!.uv).toBe(map.days[1]!.uv);
  });

  it('los días que ya pasaron no se muestran', () => {
    expect(currentDays(META.days, '2026-12-07').map((d) => d.date)).toEqual(['2026-12-07']);
  });

  it('categorías de la OMS sobre el valor redondeado', () => {
    expect([0, 2.4, 2.5, 5.4, 6, 7.4, 7.5, 10.4, 10.5, 15].map(uvCategory)).toEqual([
      'low', 'low', 'moderate', 'moderate', 'high', 'high', 'veryHigh', 'veryHigh', 'extreme', 'extreme',
    ]);
  });

  it('apagada por defecto; la tabla de referencia explica UV u ozono según lo elegido', () => {
    expect(DEFAULT_SETTINGS.weatherMapLayers.ozone).toBe(false);
    expect(DEFAULT_SETTINGS.weatherMapOzone).toBe('uv');
    const layers = { ...DEFAULT_SETTINGS.weatherMapLayers, rings: false, official: false, regionWeather: false, satellite: false, satRain: false, lightning: false, earthquakes: false, hazards: false, volcanoes: false, bio: false, ozone: true };
    const base = { zoneValue: 'temp' as const, windUnit: 'km/h', firmsFires: false, satNoaa: false };
    const uv = quickRows(layers, base);
    expect(uv.map((r) => r.layer)).toEqual(['ozone']);
    expect(uv[0]!.entries.map((e) => e.text)).toEqual(['ozone.uv.low', 'ozone.uv.moderate', 'ozone.uv.high', 'ozone.uv.veryHigh', 'ozone.uv.extreme']);
    expect(quickRows(layers, { ...base, ozoneMode: 'ozone' })[0]!.entries.map((e) => e.text)).toEqual(['ozone.du', 'ozone.hole']);
  });
});
