import { describe, expect, it } from 'vitest';
import { cyanoDataDate, cyanoStale, isAlert, nearbyCyano, type CyanoPoint, type CyanoState } from './cyano';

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
});
