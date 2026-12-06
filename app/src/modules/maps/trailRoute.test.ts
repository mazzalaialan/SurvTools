import { describe, expect, it } from 'vitest';
import { lengthM, longestRoute, type Pt } from './trailRoute';

describe('recorrido de un sendero', () => {
  it('encadena tramos desordenados y en cualquier sentido', () => {
    const a: Pt[] = [[-72.9, -49.3], [-72.91, -49.3]];
    const b: Pt[] = [[-72.92, -49.3], [-72.91, -49.3]]; // al revés
    const c: Pt[] = [[-72.89, -49.3], [-72.9, -49.3]]; // antes de a
    const r = longestRoute([b, c, a]);
    expect(r.pieces).toBe(1);
    const lons = r.route.map((p) => p[0]);
    // El sentido da igual (al seguirlo se elige): tiene que ser continuo, de una punta a la otra.
    expect([lons, [...lons].reverse()]).toContainEqual([-72.89, -72.9, -72.91, -72.92]);
    expect(r.routeM).toBeCloseTo(r.totalM, 0);
  });

  it('un tramo que llega a la mitad de otro (en T) se empalma y el recorrido sigue por el más largo', () => {
    // Principal de oeste a este sin vértice en el medio; el ramal llega al medio desde el norte, a 10 m (un hueco de OSM).
    const main: Pt[] = [[-72.0, -49.3], [-71.98, -49.3]];
    const branch: Pt[] = [[-71.99, -49.25], [-71.99, -49.29991]];
    const r = longestRoute([main, branch]);
    expect(r.pieces).toBe(1);
    // El más largo es el ramal (5,5 km) más la mitad del principal (~730 m), no el principal solo (1,46 km).
    expect(r.routeM).toBeGreaterThan(lengthM(branch) + 700);
    expect(r.routeM).toBeLessThan(r.totalM);
  });

  it('un hueco chico de OSM entre dos partes se cruza en recta; uno grande, no', () => {
    const a: Pt[] = [[-72.9, -49.3], [-72.89, -49.3]];
    const b: Pt[] = [[-72.8885, -49.3], [-72.87, -49.3]]; // ~110 m después
    expect(longestRoute([a, b]).pieces).toBe(1);
    expect(longestRoute([a, b]).routeM).toBeGreaterThan(lengthM(a) + lengthM(b));
    expect(longestRoute([a, b], 25, 50).pieces).toBe(2); // sin puente quedan partidas y se sigue la más larga
    expect(longestRoute([a, b], 25, 50).routeM).toBeCloseTo(lengthM(b), 0);
  });

  it('las partes que no se tocan quedan aparte y se sigue la más larga', () => {
    const long: Pt[] = [[-72.9, -49.3], [-72.8, -49.3]];
    const far: Pt[] = [[-72.0, -49.0], [-72.001, -49.0]];
    const r = longestRoute([far, long]);
    expect(r.pieces).toBe(2);
    expect(r.route).toEqual(r.route[0]![0] === -72.9 ? long : [...long].reverse());
  });
});
