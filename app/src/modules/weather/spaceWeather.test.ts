import { describe, expect, it } from 'vitest';
import kp from './fixtures/swpc-kp-forecast.sample.json';
import scales from './fixtures/swpc-scales.sample.json';
import { fetchSpaceWeather, gOfKp, parseSpaceWeather } from './spaceWeather';

// Respuestas reales del SWPC (NOAA) del 2026-12-06 a las ~03 UTC: día tranquilo.
const now = new Date('2026-12-06T03:00:00Z');

describe('clima espacial (SWPC)', () => {
  it('escala G de cada Kp', () => {
    expect([4.67, 5, 5.67, 6.33, 7, 8, 9].map(gOfKp)).toEqual([0, 1, 1, 2, 3, 4, 5]);
  });

  it('lee las respuestas reales: escalas, último Kp, máximo pronosticado y probabilidades de mañana', () => {
    const sw = parseSpaceWeather(scales, kp, now);
    expect(sw.now).toEqual({ g: 0, s: 0, r: 0 });
    expect(sw.kp!.at < '2026-12-06T03:00:01Z').toBe(true);
    expect(sw.kp?.value).toBeTypeOf('number');
    expect(sw.kpMax!.at >= '2026-12-06T03').toBe(true);
    expect(sw.kpMax?.g).toBe(gOfKp(sw.kpMax!.value));
    expect(sw.tomorrow).toEqual({ rMinor: 10, rMajor: 1, s: 1, g: 0 });
  });

  it('una tormenta con el mismo formato', () => {
    const s = structuredClone(scales) as Record<string, { G: { Scale: string | null }; R: { Scale: string | null } }>;
    s['0']!.G.Scale = '4';
    s['0']!.R.Scale = '3';
    const k = (kp as { time_tag: string; kp: number; observed: string }[]).map((r) => (r.observed === 'predicted' ? { ...r, kp: 8.33 } : r));
    const sw = parseSpaceWeather(s, k, now);
    expect(sw.now).toMatchObject({ g: 4, r: 3 });
    expect(sw.kpMax).toMatchObject({ value: 8.33, g: 4 });
  });

  it('sin el Kp igual muestra las escalas; sin las escalas, falla', async () => {
    const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    const sw = await fetchSpaceWeather(async (u) => (String(u).includes('scales') ? ok(scales) : new Response('', { status: 500 })), now);
    expect(sw.kp).toBeNull();
    expect(sw.now.g).toBe(0);
    await expect(fetchSpaceWeather(async () => new Response('', { status: 503 }), now)).rejects.toThrow();
  });
});
