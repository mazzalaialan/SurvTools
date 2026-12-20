import { readFileSync } from 'node:fs';
import type { MultiPolygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { CRIME_MIN_LEVEL, crimeCellById, crimeCells, crimeLayer, crimeLevel, hexAt, hexPolygon, type CrimePack } from './crime';

const pack = JSON.parse(readFileSync(new URL('../../../public/data/crime-AR-CABA.json', import.meta.url), 'utf8')) as CrimePack;
const grid = pack.grid!;
const toolPath = new URL('../../../../tools/crime-data/caba.mjs', import.meta.url).href;
const tool = (await import(/* @vite-ignore */ toolPath)) as { hexAt: (lat: number, lon: number) => [number, number] };

/** La celda de un lugar y su ficha para un grupo. */
function cellAt(lat: number, lon: number, kind: 'violent' | 'street') {
  const [q, r] = hexAt(grid, lat, lon);
  const i = pack.cells.findIndex((c) => c[0] === q && c[1] === r);
  return i < 0 ? null : crimeCells(pack, kind).features[i]!.properties;
}

describe('delitos por hexágono (CABA)', () => {
  it('la app cuenta los hexágonos igual que la herramienta', () => {
    const pts: [number, number][] = [[-34.6277, -58.381], [-34.583, -58.379], [-34.646, -58.444], [-34.55, -58.49], [-34.68, -58.5]];
    for (const [lat, lon] of pts)
      expect(hexAt(grid, lat, lon)).toEqual(tool.hexAt(lat, lon));
  });

  it('cada punto del hexágono vuelve a caer en el mismo hexágono', () => {
    const cells: [number, number][] = [[0, 0], [5, -3], [-12, 7], [20, 20]];
    for (const [q, r] of cells) {
      const ring = hexPolygon(grid, q, r);
      expect(ring).toHaveLength(7);
      expect(ring[0]).toEqual(ring[6]);
      const lon = ring.slice(0, 6).reduce((s, p) => s + p[0], 0) / 6;
      const lat = ring.slice(0, 6).reduce((s, p) => s + p[1], 0) / 6;
      expect(hexAt(grid, lat, lon)).toEqual([q, r]);
      // Un poco hacia adentro de cada vértice.
      for (const [x, y] of ring.slice(0, 6)) expect(hexAt(grid, lat + (y - lat) * 0.9, lon + (x - lon) * 0.9)).toEqual([q, r]);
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

describe('Montevideo por barrio y seccional (zonas, sin hexágonos)', () => {
  const load = (f: string) => JSON.parse(readFileSync(new URL(`../../../public/data/${f}`, import.meta.url), 'utf8')) as CrimePack;
  const mvd = load('crime-UY-MVD.json');
  const hd = load('crime-UY-HD.json');

  it('62 barrios y 25 seccionales, sin cuentas chicas ni datos de eventos', () => {
    expect(mvd.zones).toHaveLength(62);
    expect(hd.zones).toHaveLength(25);
    for (const z of [...mvd.zones!, ...hd.zones!]) {
      expect(Object.keys(z).sort()).toEqual(['km2', 'n', 'name', 'rings']);
      for (const n of z.n) expect(n === 0 || n >= mvd.minCount).toBe(true);
    }
    expect(mvd.cells).toEqual([]);
    expect(mvd.source.license).toBe('Licencia de Datos Abiertos - Uruguay');
  });

  it('pinta pocos barrios (el centro en los dos grupos) y las seccionales del Cerro y Casavalle en homicidios', () => {
    const painted = (p: CrimePack, k: 'violent' | 'street' | 'homicide') => crimeLayer([p], k)!.features.map((f) => f.properties.barrio);
    for (const k of ['violent', 'street'] as const) {
      expect(painted(mvd, k)).toContain('Centro');
      expect(painted(mvd, k).length).toBeLessThan(10);
    }
    expect(painted(hd, 'homicide')).toEqual(expect.arrayContaining(['Seccional 24', 'Seccional 17']));
    // La Seccional 1 (Ciudad Vieja) tuvo 4: «menos de 5», sin pintar.
    expect(painted(hd, 'homicide')).not.toContain('Seccional 1');
  });

  it('la zona es un MultiPolygon cerrado y la ficha cruza los dos grupos por nombre', () => {
    const f = crimeCells(mvd, 'violent').features.find((x) => x.properties.barrio === 'Centro')!;
    expect(f.geometry.type).toBe('MultiPolygon');
    expect(f.properties.zone).toBe(true);
    const ring = (f.geometry as MultiPolygon).coordinates[0]![0]!;
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    const s = crimeCellById([pack, mvd], 'street', f.properties.id)!;
    expect(s.n).toBe(f.properties.other);
  });
});

describe('Estado de Rio de Janeiro por área de delegacia (tools/crime-data/rio.mjs)', () => {
  const rj = JSON.parse(readFileSync(new URL('../../../public/data/crime-BR-RJ.json', import.meta.url), 'utf8')) as CrimePack;
  const painted = (k: 'violent' | 'street' | 'homicide') => crimeLayer([rj], k)!.features.map((f) => f.properties.barrio ?? '');

  it('137 áreas con los tres grupos, sin cuentas chicas ni datos de eventos', () => {
    expect(rj.kinds).toEqual(['violent', 'street', 'homicide']);
    expect(rj.zoneUnit).toBe('delegacia');
    expect(rj.zones).toHaveLength(137);
    for (const z of rj.zones!) {
      expect(Object.keys(z).sort()).toEqual(['km2', 'n', 'name', 'rings']);
      expect(z.n).toHaveLength(3);
      for (const n of z.n) expect(n === 0 || n >= rj.minCount).toBe(true);
    }
  });

  it('pinta una parte (contra el vecino promedio, no contra el estado, que es casi todo campo): el Centro, y la zona norte en homicidios', () => {
    for (const k of ['violent', 'street', 'homicide'] as const) expect(painted(k).length).toBeLessThan(40);
    expect(painted('violent').some((n) => n.includes('(1ª DP)'))).toBe(true);
    expect(painted('homicide').some((n) => n.includes('Pavuna'))).toBe(true);
    // Con tres grupos la ficha no cruza con «el otro»: no hay uno solo.
    expect(crimeCells(rj, 'homicide').features[0]!.properties.other).toBeNull();
  });
});
