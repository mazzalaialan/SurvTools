import { describe, expect, it } from 'vitest';
import { byProvince, filterStations, type CatalogStation } from './StationCatalog';

const list: CatalogStation[] = [
  { id: '1', n: 'Radio Rivadavia', u: 'https://a', t: 'news, talk', g: 'n', s: 'Buenos Aires', lat: -34.6, lon: -58.4 },
  { id: '2', n: 'Rock & Pop', u: 'https://b', t: 'rock', g: 'm', s: 'Buenos Aires' },
  { id: '3', n: 'FM Bariloche', u: 'https://c', g: 'm', s: 'Río Negro', lat: -41.13, lon: -71.31 },
];

describe('filterStations', () => {
  it('«Con dial»: solo las que tienen frecuencia, y se busca por frecuencia y localidad', () => {
    const more: CatalogStation[] = [...list, { id: '4', n: 'Radio Pueblo', f: 'FM 91.3', l: 'Chorrillos, Lima', s: 'Lima' }, { id: '5', n: 'Mitre', u: 'https://m', f: 'AM 790' }];
    expect(filterStations(more, '', 'dial', null).map((s) => s.id)).toEqual(['4', '5']);
    expect(filterStations(more, '91.3', 'all', null).map((s) => s.id)).toEqual(['4']);
    expect(filterStations(more, 'chorrillos', 'all', null).map((s) => s.id)).toEqual(['4']);
  });
  it('busca por nombre, etiqueta o provincia, sin tildes ni mayúsculas', () => {
    expect(filterStations(list, 'rio negro', 'all', null).map((s) => s.id)).toEqual(['3']);
    expect(filterStations(list, 'ROCK', 'all', null).map((s) => s.id)).toEqual(['2']);
  });
  it('filtra por género', () => {
    expect(filterStations(list, '', 'n', null).map((s) => s.id)).toEqual(['1']);
    expect(filterStations(list, '', 'm', null).map((s) => s.id)).toEqual(['2', '3']);
  });
  it('cerca: solo las que tienen lugar a menos de 100 km, de la más cercana a la más lejana; sin lugar, ninguna', () => {
    const near = filterStations(list, '', 'near', { lat: -41.1, lon: -71.3 });
    expect(near.map((s) => s.id)).toEqual(['3']);
    expect(near[0]!.d).toBeLessThan(5000);
    expect(filterStations(list, '', 'near', null)).toEqual([]);
  });
});

describe('byProvince', () => {
  it('agrupa de la provincia con más emisoras a la que menos, y las que no dicen dónde al final', () => {
    const g = byProvince([...list, { id: '4', n: 'Sin lugar', u: 'https://d' }]);
    expect(g.map((x) => [x.name, x.stations.length])).toEqual([
      ['Buenos Aires', 2],
      ['Río Negro', 1],
      ['', 1],
    ]);
  });
});
