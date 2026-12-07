import { describe, expect, it } from 'vitest';
import { etaLevel, fetchTsunami, liveTsunami, threatenedEtas, tsunamiMaxLevel, TSUNAMI_SHOW_MS } from './tsunami';
import { tsunamiPlaceName } from '@/core/notifications/format';
// Lo que da GET /api/tsunami con los mensajes 1 y 2 reales del sismo de Panamá del 2026-10-09 (leídos de tsunami.gov por server/src/tsunami/ptwc.ts).
import sample from './fixtures/ptwc-panama-2026-10-09.sample.json';

const fetcher = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('boletín de tsunami del PTWC en el mapa', () => {
  it('baja los boletines del servidor propio', async () => {
    const list = await fetchTsunami('https://srv.example/', fetcher(sample));
    expect(list.map((b) => b.number)).toEqual([1, 2]);
    await expect(fetchTsunami('https://srv.example', fetcher({}, 500))).rejects.toThrow();
    await expect(fetchTsunami('https://srv.example', fetcher({ nada: 1 }))).rejects.toThrow();
  });

  it('muestra solo los vigentes: ni el final ni los de más de un día (también lo guardado sin conexión)', async () => {
    const [m1, m2] = await fetchTsunami('https://srv.example', fetcher(sample));
    const at = m2!.issuedAt + 3_600_000;
    expect(liveTsunami([m1!, m2!], at)).toHaveLength(2);
    expect(liveTsunami([{ ...m2!, final: true }], at)).toEqual([]);
    expect(liveTsunami([m2!], m2!.issuedAt + TSUNAMI_SHOW_MS + 1)).toEqual([]);
    expect(liveTsunami(null, at)).toEqual([]);
  });

  it('colorea por la amenaza más alta y dibuja solo las llegadas de los países amenazados', async () => {
    const [m1, m2] = await fetchTsunami('https://srv.example', fetcher(sample));
    // Mensaje 2: Panamá de 1 a 3 m y Ecuador de 0,3 a 1 m.
    expect(tsunamiMaxLevel(m2!)).toBe(2);
    const etas = threatenedEtas(m2!);
    expect(etas.length).toBeGreaterThan(0);
    expect(new Set(etas.map((e) => e.region))).toEqual(new Set(['PANAMA', 'ECUADOR'].filter((c) => m2!.etas.some((e) => e.region === c))));
    expect(etaLevel(m2!, etas.find((e) => e.region === 'PANAMA')!)).toBe(2);
    // Mensaje 1: nueve países con «olas peligrosas posibles», sin altura (nivel 1).
    expect(tsunamiMaxLevel(m1!)).toBe(1);
    expect(m1!.threats.every((t) => t.possible)).toBe(true);
    expect(threatenedEtas(m1!).length).toBeLessThanOrEqual(m1!.etas.length);
  });

  it('nombra los países y lugares en el idioma de la app', () => {
    expect(tsunamiPlaceName('PERU', 'es')).toBe('Perú');
    expect(tsunamiPlaceName('ECUADOR', 'pt')).toBe('Equador');
    expect(tsunamiPlaceName('PUNTA MALA', 'en')).toBe('Punta Mala');
    expect(tsunamiPlaceName('COSTA RICA', 'xx')).toBe('Costa Rica');
  });
});
