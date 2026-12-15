import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FeatureCollection, MultiLineString } from 'geojson';
import { boxOf, boxView, buildIndex, fromPlaces, fromTrails, groupResults, scoreIndex, searchIndex, type SearchItem } from './search';
import type { TrailProps } from './trails';

const bariloche = { lat: -41.13, lon: -71.3 };

describe('buscador del mapa', () => {
  const items: SearchItem[] = [
    { kind: 'place', name: 'El Chaltén', lat: -49.333, lon: -72.886, detail: 'Santa Cruz, AR' },
    { kind: 'place', name: 'Córdoba', lat: -31.417, lon: -64.184 },
    { kind: 'place', name: 'Córdoba', lat: -31.415, lon: -64.179 },
    { kind: 'park', name: 'Parque Nacional Torres del Paine', lat: -51, lon: -73 },
    { kind: 'trail', name: 'Circuito O', lat: -50.95, lon: -72.95, ref: 'r1' },
    { kind: 'trail', name: 'Circuito Lagunas de la Overa', lat: -32, lon: -69, ref: 'r2' },
    { kind: 'shelter', name: 'Refugio Frey', lat: -41.2, lon: -71.45 },
    { kind: 'shelter', name: 'Refugio Otto Meiling', lat: -41.17, lon: -71.84 },
    { kind: 'waypoint', name: 'Frey auto', lat: -41.1, lon: -71.4, ref: 'w1' },
  ];
  const index = buildIndex(items);

  it('busca sin tildes ni mayúsculas', () => {
    expect(searchIndex(index, 'chalten', bariloche)[0]?.name).toBe('El Chaltén');
    expect(searchIndex(index, 'EL CHALTÉN', bariloche)[0]?.score).toBe(0);
  });

  it('encuentra por palabras del medio y en cualquier orden', () => {
    expect(searchIndex(index, 'torres del paine', bariloche).map((r) => r.name)).toEqual(['Parque Nacional Torres del Paine']);
    expect(searchIndex(index, 'paine torres', bariloche)[0]?.score).toBe(3);
  });

  it('el nombre exacto va antes que los que solo empiezan igual', () => {
    const r = searchIndex(index, 'Circuito O', bariloche);
    expect(r.map((x) => x.name)).toEqual(['Circuito O', 'Circuito Lagunas de la Overa']);
  });

  it('un lugar repetido a pocos metros aparece una sola vez', () => {
    expect(searchIndex(index, 'cordoba', bariloche)).toHaveLength(1);
  });

  it('dentro de cada tipo, el más cercano primero; los grupos por su mejor coincidencia', () => {
    const r = searchIndex(index, 'refugio', bariloche);
    expect(r.map((x) => x.name)).toEqual(['Refugio Frey', 'Refugio Otto Meiling']);
    const frey = searchIndex(index, 'frey', bariloche);
    // «Frey auto» (waypoint) empieza con «frey»; «Refugio Frey» solo lo contiene: el waypoint va primero.
    expect(frey.map((x) => x.kind)).toEqual(['waypoint', 'shelter']);
  });

  it('un refugio cercano que contiene el nombre va antes que un pueblo lejano que empieza igual', () => {
    const idx = buildIndex([
      { kind: 'place', name: 'Freyre', lat: -31.16, lon: -62.1 },
      { kind: 'shelter', name: 'Refugio Frey', lat: -41.2, lon: -71.45 },
    ]);
    expect(searchIndex(idx, 'frey', bariloche).map((r) => r.name)).toEqual(['Refugio Frey', 'Freyre']);
  });

  it('una localidad y su comisaría en el mismo lugar: primero la localidad', () => {
    const idx = buildIndex([
      { kind: 'police', name: 'Comisaría El Chaltén', lat: -49.331, lon: -72.886 },
      { kind: 'place', name: 'El Chaltén', lat: -49.333, lon: -72.886 },
      { kind: 'health', name: 'Puesto Sanitario El Chaltén', lat: -49.332, lon: -72.887 },
    ]);
    expect(searchIndex(idx, 'chalten', bariloche).map((r) => r.kind)).toEqual(['place', 'police', 'health']);
  });

  it('con menos de dos letras no busca', () => {
    expect(searchIndex(index, 'c', bariloche)).toEqual([]);
  });

  it('limita los resultados por tipo', () => {
    const many = buildIndex(Array.from({ length: 20 }, (_, i) => ({ kind: 'place' as const, name: `San Pedro ${i}`, lat: -30 - i, lon: -60 })));
    expect(searchIndex(many, 'san pedro', bariloche, 5)).toHaveLength(5);
  });

  it('senderos: solo los que tienen nombre, con su caja', () => {
    const fc: FeatureCollection<MultiLineString, TrailProps> = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { id: 'r1', n: 'Circuito O', km: 110, k: 'route' }, geometry: { type: 'MultiLineString', coordinates: [[[-73, -51], [-72.9, -50.9]]] } },
        { type: 'Feature', properties: { id: 'w2', km: 1, k: 'path' }, geometry: { type: 'MultiLineString', coordinates: [[[-71, -41], [-71.1, -41.1]]] } },
      ],
    };
    const out = fromTrails(fc);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: 'trail', ref: 'r1', box: [-51, -73, -50.9, -72.9], km: 110 });
  });

  it('localidades del paquete: las de siempre y el resto de GeoNames (`towns`), con provincia y país', () => {
    const out = fromPlaces({ provinces: ['Aysén', 'Magallanes'], places: [['Coyhaique', 0, -45.57, -72.07, 60000]], towns: [['Villa Cerro Castillo', 0, -46.12, -72.15], ['Sin provincia', -1, -50, -70]] }, 'CL');
    expect(out.map((p) => [p.name, p.detail])).toEqual([['Coyhaique', 'Aysén, CL'], ['Villa Cerro Castillo', 'Aysén, CL'], ['Sin provincia', 'CL']]);
    expect(fromPlaces({ provinces: ['Aysén'], places: [['Coyhaique', 0, -45.57, -72.07, 60000]] }, 'CL')).toHaveLength(1);
  });

  it('la vista de una caja la muestra entera', () => {
    const box = boxOf([[-73, -51], [-72.9, -50.9]])!;
    const v = boxView(box);
    expect(v.lat).toBeCloseTo(-50.95);
    expect(v.lon).toBeCloseTo(-72.95);
    expect(v.zoom).toBeGreaterThan(8);
    expect(v.zoom).toBeLessThan(12);
  });
});

describe('los ejemplos del dueño con los datos reales', () => {
  const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
  const places = read('../emergency/places-ar.json') as { provinces: string[]; places: [string, number, number, number, number][] };
  const parks = read('../../../public/data/parks-CL.json') as { parks: { name: string; lat: number; lon: number }[] };
  const trails = read('../../../public/data/trails-CL.json') as FeatureCollection<MultiLineString, TrailProps>;
  const index = buildIndex([
    ...places.places.map(([name, , lat, lon]) => ({ kind: 'place' as const, name, lat, lon })),
    ...parks.parks.map((p) => ({ kind: 'park' as const, name: p.name, lat: p.lat, lon: p.lon })),
    ...fromTrails(trails),
  ]);

  it('El Chaltén, Torres del Paine y Circuito O', () => {
    expect(searchIndex(index, 'El Chaltén', bariloche)[0]).toMatchObject({ kind: 'place', name: 'El Chaltén' });
    expect(searchIndex(index, 'Torres del Paine', bariloche).some((r) => r.kind === 'park' && r.name === 'Parque Nacional Torres del Paine')).toBe(true);
    expect(searchIndex(index, 'Circuito O', bariloche)[0]).toMatchObject({ kind: 'trail', name: 'Circuito O', score: 0 });
  });
  it('los waypoints propios van primero aunque haya lugares más parecidos', () => {
    const idx = buildIndex([
      { kind: 'shelter', name: 'Casa abandonada', lat: -41.2, lon: -71.4 },
      { kind: 'locality', name: 'Casa de Piedra', lat: -38.2, lon: -67.2 },
      { kind: 'waypoint', name: 'Mi casa de Juan', lat: -34.6, lon: -58.4, ref: 'w9' },
    ] as SearchItem[]);
    expect(groupResults(scoreIndex(idx, 'casa', { lat: -41.1, lon: -71.4 }))[0]!.kind).toBe('waypoint');
  });
});
