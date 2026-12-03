import { describe, expect, it, vi } from 'vitest';
import { cyanoDataDate, cyanoMapAlerts, cyanoPoints, cyanoStale, isAlert, loadSavedCyano, nearbyCyano, saveCyano, type CyanoPoint, type CyanoState } from './cyano';

const p = (punto: string, lat: number, lon: number, level: CyanoPoint['level'], date: string | null = '2026-11-26'): CyanoPoint => ({ municipio: 'X', punto, lat, lon, level, text: `${date} texto`, date });

describe('cianobacterias', () => {
  // Quilmes (Pejerrey Club) y la laguna La Saladita de Avellaneda, de la muestra real del 2026-11-26.
  const pts = [p('Pejerrey Club', -34.70894, -58.221, 'AMARILLO'), p('La Saladita', -34.67242, -58.34047, 'NARANJA'), p('Lejos', -37.9, -57.7, 'ROJO')];

  it('busca alrededor del lugar, con el de más riesgo primero', () => {
    const near = nearbyCyano(pts, -34.72, -58.25);
    expect(near.map((n) => n.point.punto)).toEqual(['La Saladita', 'Pejerrey Club']);
    expect(near[1]!.km).toBeLessThan(5);
  });

  it('naranja y rojo son alerta; amarillo no', () => {
    expect([isAlert('NARANJA'), isAlert('ROJO'), isAlert('AMARILLO'), isAlert('SIN DATOS')]).toEqual([true, true, false, false]);
  });

  it('avisa si el dato tiene más de 7 días', () => {
    const st: CyanoState = { source: '', viewer: '', fetchedAt: '2026-12-02T10:00:00Z', modifiedAt: '2026-11-27T12:12:45Z', points: pts };
    expect(cyanoDataDate(st)).toBe('2026-11-26');
    expect(cyanoStale(st, Date.parse('2026-12-02T10:00:00Z'))).toBe(false);
    expect(cyanoStale(st, Date.parse('2026-12-05T10:00:00Z'))).toBe(true);
    expect(cyanoDataDate({ ...st, points: [p('a', 0, 0, 'VERDE', null)] })).toBe('2026-11-27');
  });

  it('junta las dos fuentes con su origen y el mapa muestra solo naranja y rojo con dato de hasta 14 días', () => {
    const state = (points: CyanoPoint[]): CyanoState => ({ source: 's', viewer: 'v', fetchedAt: '2026-12-02T00:00:00Z', modifiedAt: null, points });
    const all = cyanoPoints({ pba: state(pts), montevideo: state([p('Pocitos en Barreiro', -34.91, -56.14, 'ROJO', '2026-11-30'), p('Brava', -34.92, -56.16, 'ROJO', '2026-11-01')]) });
    expect(all.map((x) => `${x.src}:${x.punto}`)).toEqual(['pba:Pejerrey Club', 'pba:La Saladita', 'pba:Lejos', 'montevideo:Pocitos en Barreiro', 'montevideo:Brava']);
    const map = cyanoMapAlerts(all, Date.parse('2026-12-02T12:00:00Z'));
    // Amarillo también (precaución); Brava tiene un mes.
    expect(map.map((x) => x.punto)).toEqual(['Pejerrey Club', 'La Saladita', 'Lejos', 'Pocitos en Barreiro']);
    expect(cyanoPoints(null)).toEqual([]);
  });

  it('lo guardado con la versión anterior (solo la PBA) se sigue leyendo', () => {
    const st: CyanoState = { source: 's', viewer: 'v', fetchedAt: '2026-12-02T00:00:00Z', modifiedAt: null, points: pts };
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    localStorage.setItem('vikarg.cyano.pba.last', JSON.stringify(st));
    expect(loadSavedCyano()).toEqual({ pba: st });
    saveCyano({ pba: st, montevideo: null });
    expect(localStorage.getItem('vikarg.cyano.pba.last')).toBeNull();
    expect(loadSavedCyano()).toEqual({ pba: st, montevideo: null });
    vi.unstubAllGlobals();
  });
});
