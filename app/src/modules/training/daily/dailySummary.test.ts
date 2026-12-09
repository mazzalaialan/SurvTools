import { describe, expect, it } from 'vitest';
import type { Forecast } from '@/modules/weather/forecast';
import { forecastCache, homeForecastUrls } from './dailySummary';

describe('Mañana en casa (resumen del día, etapa 4)', () => {
  const home = { lat: -34.60372, lon: -58.38159, alt: 25 };

  it('primero el servidor propio y después Open-Meteo, con la casa redondeada a ~1 km y su altura', () => {
    const { forecast, alerts } = homeForecastUrls(home, 'https://api.open-meteo.com/', 'https://srv.example/');
    expect(forecast).toHaveLength(2);
    expect(forecast[0]).toMatch(/^https:\/\/srv\.example\/api\/om\/v1\/forecast\?/);
    expect(forecast[1]).toMatch(/^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/);
    const q = new URL(forecast[1]!).searchParams;
    expect(q.get('latitude')).toBe('-34.60');
    expect(q.get('longitude')).toBe('-58.38');
    expect(q.get('elevation')).toBe('25');
    expect(q.get('daily')).toBe('temperature_2m_max,temperature_2m_min');
    expect(alerts).toBe('https://srv.example/api/alerts/at?lat=-34.60&lon=-58.38');
  });

  it('con una dirección de clima propia o sin servidor, solo esa y sin alertas', () => {
    const { forecast, alerts } = homeForecastUrls({ ...home, alt: null }, 'https://om.mio.ar', '');
    expect(forecast).toEqual([expect.stringMatching(/^https:\/\/om\.mio\.ar\/v1\/forecast\?/)]);
    expect(new URL(forecast[0]!).searchParams.has('elevation')).toBe(false);
    expect(alerts).toBe('');
  });

  it('el respaldo sin red lleva mínima y máxima por día y la fecha en que se bajó', () => {
    const f = {
      fetchedAt: '2026-12-07T15:00:00.000Z',
      daily: [
        { date: '2026-12-07', min: 12, max: 25 },
        { date: '2026-12-08', min: 14.5, max: 28 },
      ],
    } as Forecast;
    const c = JSON.parse(forecastCache(f, 'es')) as { fetchedLabel: string; days: Record<string, number[]> };
    expect(c.days['2026-12-08']).toEqual([14.5, 28]);
    expect(c.fetchedLabel).toBe('7/12');
    expect(forecastCache(null, 'es')).toBe('');
  });
});
