import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { groupResults } from './search';
import { parseStreetQuery, searchStreets } from './streetSearch';
import type { StreetPack } from './streets';

const e5 = (x: number) => Math.round(x * 1e5);

// Mendoza de juguete: San Martín pasa por Mendoza y por Godoy Cruz; Belgrano la cruza en las dos.
const PACK: StreetPack = {
  country: 'AR',
  region: 'AR-M',
  regionName: 'Mendoza',
  generatedAt: '2026-12-06',
  places: ['Mendoza', 'Godoy Cruz', 'Malargüe'],
  names: ['San Martín', 'Belgrano', 'Ortiz y Herrera', 'Avenida San Martín Sur', 'Rivadavia'],
  streets: [
    0, e5(-32.889), e5(-68.838), 0, // San Martín, Mendoza
    0, e5(-32.927), e5(-68.845), 1, // San Martín, Godoy Cruz
    1, e5(-32.89), e5(-68.85), 0,
    2, e5(-32.9), e5(-68.84), 0,
    3, e5(-32.95), e5(-68.85), 1,
    0, e5(-35.47), e5(-69.585), 2, // San Martín, Malargüe
  ],
  crossings: [
    1, 0, e5(-32.8895), e5(-68.8445), 0, // Belgrano y San Martín, Mendoza (al revés en el archivo)
    0, 1, e5(-32.928), e5(-68.846), 1, // Godoy Cruz
    0, 4, e5(-32.888), e5(-68.839), 0,
  ],
};
const MENDOZA = { lat: -32.89, lon: -68.84 };

describe('buscador de calles y cruces', () => {
  it('reconoce los cruces con «y», «e», «esquina», «esq.» y «&», y la localidad después de la coma', () => {
    expect(parseStreetQuery('San Martín')).toEqual({ street: 'San Martín' });
    expect(parseStreetQuery('San Martín, Godoy Cruz')).toEqual({ street: 'San Martín', place: 'Godoy Cruz' });
    for (const sep of [' y ', ' Y ', ' e ', ' esquina ', ' esq. ', ' & ', '&'])
      expect(parseStreetQuery(`San Martín${sep}Belgrano`)).toEqual({ street: 'San Martín', cross: 'Belgrano' });
    expect(parseStreetQuery('San Martín y Belgrano, Godoy Cruz')).toEqual({ street: 'San Martín', cross: 'Belgrano', place: 'Godoy Cruz' });
    // «y» sin otra calle no es un cruce.
    expect(parseStreetQuery('San Martín y')).toEqual({ street: 'San Martín y' });
  });

  it('una calle: todas las que coinciden, la más cercana primero, con la localidad y la provincia', () => {
    const r = groupResults(searchStreets([PACK], 'san martin', MENDOZA));
    const streets = r.filter((x) => x.kind === 'street');
    expect(streets[0]).toMatchObject({ name: 'San Martín', detail: 'Mendoza', score: 0 });
    expect(streets.map((x) => x.detail)).toContain('Godoy Cruz, Mendoza');
    expect(streets.map((x) => x.detail)).toContain('Malargüe, Mendoza');
    // Los exactos van antes que «Avenida San Martín Sur» (contiene la frase).
    expect(streets.at(-1)!.name).toBe('Avenida San Martín Sur');
  });

  it('con la localidad, solo las de esa localidad; con la provincia, todas', () => {
    const r = searchStreets([PACK], 'San Martín, Godoy Cruz', MENDOZA).filter((x) => x.kind === 'street');
    expect(r.map((x) => x.detail)).toEqual(['Godoy Cruz, Mendoza', 'Godoy Cruz, Mendoza']);
    expect(searchStreets([PACK], 'San Martín, Mendoza', MENDOZA).filter((x) => x.kind === 'street' && x.name === 'San Martín')).toHaveLength(3);
    expect(searchStreets([PACK], 'San Martín, Ushuaia', MENDOZA)).toEqual([]);
  });

  it('un cruce: en el orden en que se escribió, con coordenadas en grados', () => {
    const r = searchStreets([PACK], 'san martin y belgrano', MENDOZA).filter((x) => x.kind === 'crossing');
    expect(r.map((x) => x.name)).toEqual(['San Martín y Belgrano', 'San Martín y Belgrano']);
    expect(r[0]).toMatchObject({ lat: -32.8895, lon: -68.8445, detail: 'Mendoza', score: 0 });
    const back = searchStreets([PACK], 'Belgrano & San Martín, Godoy Cruz', MENDOZA, ' and ').filter((x) => x.kind === 'crossing');
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ name: 'Belgrano and San Martín', detail: 'Godoy Cruz, Mendoza' });
  });

  it('un nombre con «y» sigue apareciendo como calle', () => {
    const r = searchStreets([PACK], 'Ortiz y Herrera', MENDOZA);
    expect(r.filter((x) => x.kind === 'street').map((x) => x.name)).toEqual(['Ortiz y Herrera']);
  });

  it('sin provincias bajadas o con menos de dos letras, nada', () => {
    expect(searchStreets([], 'San Martín', MENDOZA)).toEqual([]);
    expect(searchStreets([PACK], 's', MENDOZA)).toEqual([]);
  });

  // Con los datos de la corrida de prueba (tools/osm-index/streets.sh), si están en este equipo.
  const real = join(homedir(), 'vikarg-streets-work/out-AR/streets/streets-AR-M.json');
  it.skipIf(!existsSync(real))('datos reales de Mendoza: San Martín en Godoy Cruz y su cruce con Belgrano', () => {
    const pack = JSON.parse(readFileSync(real, 'utf8')) as StreetPack;
    const t0 = performance.now();
    const streets = searchStreets([pack], 'San Martín, Godoy Cruz', MENDOZA);
    const crossings = searchStreets([pack], 'San Martín y Belgrano', MENDOZA).filter((x) => x.kind === 'crossing');
    const ms = performance.now() - t0;
    expect(streets.some((x) => x.kind === 'street' && x.detail?.startsWith('Godoy Cruz'))).toBe(true);
    expect(crossings.length).toBeGreaterThan(0);
    expect(crossings[0]!.name).toMatch(/San Martín.* y .*Belgrano/);
    expect(ms).toBeLessThan(1500);
  });
});
