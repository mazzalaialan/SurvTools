import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DRY_RESET_MS, nextEpisode } from './rainEpisode';
import { loadEpisodes, saveEpisode } from './rainEpisodeStore';

describe('episodios de lluvia guardados (reabrir la app no repite el aviso)', () => {
  beforeEach(() => {
    // El entorno de pruebas es `node`: sin localStorage.
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
  });

  it('al reabrir durante la misma lluvia no vuelve a avisar', () => {
    const rain = { state: 'raining' as const, mm: 1, peakMmH: 1 };
    const first = nextEpisode(null, rain, 0);
    expect(first.notify).toBe('new');
    saveEpisode('w1', first.episode, 0);
    const reopened = loadEpisodes(20 * 60_000);
    expect(nextEpisode(reopened.get('w1') ?? null, rain, 20 * 60_000).notify).toBeNull();
  });

  it('un episodio sin revisar por 3 horas se descarta: la lluvia de otro día avisa', () => {
    saveEpisode('w1', { level: 2, drySince: null }, 0);
    saveEpisode('w2', { level: 1, drySince: null }, 2 * 3_600_000); // revisar otro lugar no renueva el primero
    expect([...loadEpisodes(DRY_RESET_MS).keys()]).toEqual(['w2']);
  });

  it('sin episodios no queda nada guardado, y algo roto no rompe', () => {
    saveEpisode('w1', { level: 1, drySince: null }, 0);
    saveEpisode('w1', null, 0);
    expect(localStorage.getItem('vikarg.rainEpisodes')).toBeNull();
    localStorage.setItem('vikarg.rainEpisodes', '{roto');
    expect(loadEpisodes(0).size).toBe(0);
  });
});
