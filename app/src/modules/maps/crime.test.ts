import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CRIME_MIN_LEVEL, crimeCellById, crimeCells, crimeLayer, crimeLevel, hexAt, hexPolygon, type CrimePack } from './crime';

const pack = JSON.parse(readFileSync(new URL('../../../public/data/crime-AR-CABA.json', import.meta.url), 'utf8')) as CrimePack;
const toolPath = new URL('../../../../tools/crime-data/caba.mjs', import.meta.url).href;
const tool = (await import(/* @vite-ignore */ toolPath)) as { hexAt: (lat: number, lon: number) => [number, number] };

/** La celda de un lugar y su ficha para un grupo. */
function cellAt(lat: number, lon: number, kind: 'violent' | 'street') {
  const [q, r] = hexAt(pack.grid, lat, lon);
  const i = pack.cells.findIndex((c) => c[0] === q && c[1] === r);
  return i < 0 ? null : crimeCells(pack, kind).features[i]!.properties;
}

describe('delitos por hexágono (CABA)', () => {
  it('la app cuenta los hexágonos igual que la herramienta', () => {
    const pts: [number, number][] = [[-34.6277, -58.381], [-34.583, -58.379], [-34.646, -58.444], [-34.55, -58.49], [-34.68, -58.5]];
    for (const [lat, lon] of pts)
      expect(hexAt(pack.grid, lat, lon)).toEqual(tool.hexAt(lat, lon));
  });

  it('cada punto del hexágono vuelve a caer en el mismo hexágono', () => {
    const cells: [number, number][] = [[0, 0], [5, -3], [-12, 7], [20, 20]];
    for (const [q, r] of cells) {
      const ring = hexPolygon(pack.grid, q, r);
      expect(ring).toHaveLength(7);
      expect(ring[0]).toEqual(ring[6]);
      const lon = ring.slice(0, 6).reduce((s, p) => s + p[0], 0) / 6;
      const lat = ring.slice(0, 6).reduce((s, p) => s + p[1], 0) / 6;
      expect(hexAt(pack.grid, lat, lon)).toEqual([q, r]);
      // Un poco hacia adentro de cada vértice.
      for (const [x, y] of ring.slice(0, 6)) expect(hexAt(pack.grid, lat + (y - lat) * 0.9, lon + (x - lon) * 0.9)).toEqual([q, r]);
    }
  });

  it('escalones: menos de 5 es 0; después por veces el promedio', () => {
    expect(crimeLevel(0, 0)).toBe(0);
    expect(crimeLevel(6, 0.3)).toBe(1);
    expect(crimeLevel(6, 0.5)).toBe(2);
    expect(crimeLevel(6, 1.5)).toBe(3);
    expect(crimeLevel(6, 2)).toBe(4);
    expect(crimeLevel(6, 9)).toBe(5);
  });

  it('el paquete no trae puntos, fechas ni cuentas chicas', () => {
    expect(Object.keys(pack).sort()).toEqual(['barrios', 'cells', 'cityAreaKm2', 'dataUntil', 'generatedAt', 'grid', 'minCount', 'name', 'region', 'source', 'totals', 'years']);
    for (const c of pack.cells) {
      expect(c).toHaveLength(5);
      expect(c.slice(0, 2).every(Number.isInteger)).toBe(true);
      for (const n of c.slice(2, 4)) expect(n === 0 || n >= pack.minCount).toBe(true);
    }
    expect(pack.source.license).toBe('CC BY');
    expect(pack.years).toHaveLength(3);
  });

  it('con los datos reales: Constitución arriba en las dos capas; Bajo Flores y la 21-24 en la de violentos', () => {
    const constitucion = cellAt(-34.6277, -58.381, 'street');
    expect(constitucion?.level).toBe(5);
    expect(constitucion?.barrio).toBe('Constitución');
    expect(cellAt(-34.6277, -58.381, 'violent')?.level).toBe(5);
    expect(cellAt(-34.649, -58.392, 'violent')!.level).toBeGreaterThanOrEqual(4);
    expect(cellAt(-34.646, -58.444, 'violent')!.level).toBeGreaterThanOrEqual(4);
    // En Palermo Soho los robos en la calle son muchos, pero los violentos no tanto.
    const soho = cellAt(-34.588, -58.43, 'violent')!;
    expect(soho.level).toBeLessThan(cellAt(-34.588, -58.43, 'street')!.level);
  });

  it('el mapa pinta solo los puntos calientes (2 veces el promedio o más): unas pocas zonas, no toda la Ciudad', () => {
    for (const kind of ['violent', 'street'] as const) {
      const fc = crimeLayer([pack], kind)!;
      expect(fc.features.every((f) => f.properties.level >= CRIME_MIN_LEVEL)).toBe(true);
      expect(fc.features.length).toBeGreaterThan(30);
      expect(fc.features.length).toBeLessThan(pack.cells.length / 5);
    }
  });

  it('la misma zona en el otro grupo trae su propia cuenta', () => {
    const v = cellAt(-34.6277, -58.381, 'violent')!;
    const s = crimeCellById([pack], 'street', v.id)!;
    expect(s.id).toBe(v.id);
    expect(s.n).toBe(v.other);
    expect(s.other).toBe(v.n);
  });
});

describe('homicidios del país (SNIC, modo count)', () => {
  const hd = JSON.parse(readFileSync(new URL('../../../public/data/crime-AR-HD.json', import.meta.url), 'utf8')) as CrimePack;

  it('usa la misma grilla que la Ciudad y trae solo hexágonos con minCount o más', () => {
    expect(hd.grid).toEqual(pack.grid);
    expect(hd.kinds).toEqual(['homicide']);
    expect(hd.cells.every((c) => c[2]! >= hd.minCount)).toBe(true);
  });

  it('todos se pintan, con el escalón por cuenta, y sin otro grupo en la ficha', () => {
    const f = crimeCells(hd, 'homicide').features;
    expect(f).toHaveLength(hd.cells.length);
    for (const { properties: p } of f) {
      expect(p.level).toBe(p.n >= 2 * hd.minCount ? 5 : 4);
      expect(p.other).toBeNull();
      expect(p.barrio).toMatch(/\(.+\)$/);
    }
    expect(f.some((x) => x.properties.barrio === 'Rosario (Santa Fe)')).toBe(true);
  });

  it('cada paquete aporta solo sus grupos', () => {
    expect(crimeCells(hd, 'violent').features).toHaveLength(0);
    expect(crimeCells(pack, 'homicide').features).toHaveLength(0);
    expect(crimeLayer([pack, hd], 'homicide')!.features).toHaveLength(hd.cells.length);
  });
});
