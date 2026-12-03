import { describe, expect, it } from 'vitest';
import data from '../../../public/data/ecoregions.json';
import veg from '../../../public/data/vegetation-CL.json';
import { biomeName, distanceM, finerLookup, offsetBiomes, ecoregionAt, ecoregionName, ecoregionsAlong, ecoregionsGeoJSON, ecoregionsInView, type EcoregionData } from './ecoregions';

const d = data as unknown as EcoregionData;
const at = (lat: number, lon: number) => ecoregionAt(d, lat, lon)?.name;

describe('ecorregiones', () => {
  it('Lago Lolog (San Martín de los Andes): bosque valdiviano; hacia Junín de los Andes, estepa', () => {
    expect(at(-40.0, -71.45)).toBe('Valdivian temperate forests');
    expect(at(-39.95, -71.07)).toBe('Patagonian steppe');
  });
  it('otros lugares conocidos', () => {
    expect(at(-34.6, -58.4)).toBe('Humid Pampas'); // Buenos Aires
    expect(at(-33.45, -70.67)).toBe('Chilean Matorral'); // Santiago
    expect(at(-16.5, -68.15)).toBe('Central Andean wet puna'); // La Paz
    expect(at(-25.3, -57.6)).toBe('Humid Chaco'); // Asunción
  });
  it('en la costa el punto apenas afuera del contorno cae en la ecorregión cercana; mar adentro, ninguna', () => {
    expect(at(-34.9, -56.2)).toBe('Uruguayan savanna'); // Montevideo
    expect(at(-40, -60)).toBeUndefined();
  });
  it('nombres y biomas', () => {
    const e = ecoregionAt(d, -40.0, -71.45)!;
    expect(ecoregionName(e, 'es-AR')).toBe('Bosques templados valdivianos');
    expect(ecoregionName(e, 'en')).toBe('Valdivian temperate forests');
    expect(biomeName(d, e)).toMatch(/templados/);
  });
  it('un recorrido que cruza de bosque a estepa lista las dos con sus metros', () => {
    const line: [number, number][] = [[-71.45, -40.0], [-71.3, -39.98], [-71.15, -39.96], [-71.07, -39.95]];
    const r = ecoregionsAlong(d, line);
    expect(r.map((x) => x.ecoregion.name)).toEqual(['Valdivian temperate forests', 'Patagonian steppe']);
    expect(Math.round(r.reduce((n, x) => n + x.meters, 0))).toBe(Math.round(distanceM(line[0]!, line[1]!) + distanceM(line[1]!, line[2]!) + distanceM(line[2]!, line[3]!)));
  });
  it('GeoJSON para el mapa', () => {
    const g = ecoregionsGeoJSON(d, 'es');
    expect(g.features.length).toBe(d.ecoregions.length);
    expect((g.features[0]!.geometry as GeoJSON.MultiPolygon).coordinates[0]![0]![0]).toHaveLength(2);
  });
  it('pisos de vegetación de Chile: la fina manda donde hay y la gruesa en el resto', () => {
    const cl = offsetBiomes(veg as unknown as EcoregionData, 100);
    const { lookup, fineAt } = finerLookup(d, cl);
    // Pucón: un piso de Nothofagus; Argentina (sin dato fino) sigue con RESOLVE.
    expect(fineAt(-39.28, -71.98)?.name).toMatch(/Nothofagus/);
    expect(lookup(-39.28, -71.98)?.id).toBeLessThan(100_000);
    expect(fineAt(-34.6, -58.4)).toBeNull();
    expect(lookup(-34.6, -58.4)?.name).toBe('Humid Pampas');
    // Los biomas corridos no se pisan con los de RESOLVE y se pueden nombrar.
    const e = fineAt(-33.45, -70.67)!;
    expect(e.biome).toBeGreaterThan(100);
    expect(biomeName(cl, e)).toBeTruthy();
  });
  it('toda América del Sur y la Península Antártica', () => {
    expect(at(-3.1, -60.0)).toBeTruthy(); // Manaos: selva amazónica
    expect(ecoregionAt(d, 4.6, -74.08)).toBeTruthy(); // Bogotá
    expect(ecoregionAt(d, -22.9, -43.2)).toBeTruthy(); // Río de Janeiro
    const ant = ecoregionAt(d, -64.5, -62.5); // Isla Anvers, Península Antártica
    expect(ant?.nameEs).toMatch(/Tundra|Roca/);
    // Todo traducido: ningún nombre en español igual al original, salvo los que coinciden (Cerrado, Caatinga, Llanos, Pantanal, Espinal).
    const same = d.ecoregions.filter((e) => e.name === e.nameEs).map((e) => e.name).sort();
    expect(same).toEqual(['Caatinga', 'Cerrado', 'Espinal', 'Llanos', 'Pantanal']);
  });
});

describe('ecorregiones: leyenda de la zona del mapa', () => {
  it('lista solo las de la vista, con su color, sin repetir; también la que rodea la vista entera', () => {
    const d = data as unknown as EcoregionData;
    // Una vista chica en la pampa (alrededor de Pergamino): cae dentro de una sola ecorregión grande, sin vértices adentro.
    const pampa = ecoregionsInView([d], 'es', [-60.7, -33.95, -60.5, -33.8]);
    expect(pampa.length).toBeGreaterThan(0);
    expect(pampa.every((x) => /^#[0-9A-Fa-f]{6}$/.test(x.color))).toBe(true);
    // San Martín de los Andes y Junín: bosque valdiviano y estepa patagónica.
    const lolog = ecoregionsInView([d], 'es', [-71.6, -40.3, -70.9, -39.8]).map((x) => x.name);
    expect(lolog.length).toBeGreaterThanOrEqual(2);
    expect(new Set(lolog).size).toBe(lolog.length);
    // Una vista en medio del océano Atlántico: nada.
    expect(ecoregionsInView([d], 'es', [-30, -40, -29, -39])).toEqual([]);
  });
});
