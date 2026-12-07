import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POPULAR_PACKS, popularCredit, popularCredits, popularFilesNear, popularLayer, type PopularPack } from './popular';

const pack = JSON.parse(readFileSync(new URL('../../../public/data/popular-AR.json', import.meta.url), 'utf8')) as PopularPack;
const named = (re: RegExp) => pack.features.filter((f) => re.test(f.properties.n ?? '') || re.test(f.properties.a ?? ''));

describe('barrios populares (paquete real de tools/crime-data/barrios-populares.mjs)', () => {
  it('trae las tres fuentes con licencia y fecha, y solo nombre, clase, lugar y fuente de cada barrio', () => {
    expect(pack.sources.renabap?.license).toBe('CC BY');
    expect(pack.sources.caba?.license).toBe('CC BY 2.5 AR');
    expect(pack.sources.osm?.license).toBe('ODbL');
    for (const f of pack.features) {
      for (const k of Object.keys(f.properties)) expect(['n', 'a', 'c', 't', 'l', 's']).toContain(k);
      expect(['villa', 'asentamiento', 'conjunto', 'otro']).toContain(f.properties.c);
    }
    expect(pack.features.length).toBeGreaterThan(6000);
    expect(popularLayer([pack])!.features).toHaveLength(pack.features.length);
    expect(popularCredit([pack], 'osm')).toContain('OpenStreetMap');
  });

  it('las villas de la Ciudad salen de BA Data y no se repiten con el RENABAP', () => {
    const caba = pack.features.filter((f) => f.properties.s === 'caba');
    expect(caba.length).toBeGreaterThan(100);
    expect(pack.features.some((f) => f.properties.s === 'renabap' && /Ciudad Autónoma/.test(f.properties.l ?? ''))).toBe(false);
    expect(named(/Padre Mugica/).some((f) => f.properties.s === 'caba')).toBe(true);
    expect(named(/21-24/).length).toBeGreaterThan(0);
  });

  it('Fuerte Apache y Carlos Gardel, conjuntos habitacionales de OSM; y del conurbano, las villas del RENABAP', () => {
    // Hay asentamientos homónimos en Chaco y Río Negro (RENABAP); el de Ciudadela es el de OSM.
    const apache = named(/Fuerte Apache/).filter((f) => f.properties.s === 'osm');
    expect(apache).toHaveLength(1);
    expect(apache[0]!.properties).toMatchObject({ n: 'Barrio Ejército de los Andes', c: 'conjunto', s: 'osm' });
    // Carlos Gardel: el de El Palomar (OSM, en partes); hay un asentamiento homónimo en Bahía Blanca (RENABAP).
    const gardel = named(/Carlos Gardel/).filter((f) => f.properties.s === 'osm');
    expect(gardel.length).toBeGreaterThan(0);
    expect(gardel.every((f) => f.properties.c === 'conjunto')).toBe(true);
    // El «Ejército de los Andes» de San Juan es un barrio común: no entra.
    expect(named(/Ejército de los Andes/)).toHaveLength(1);
    expect(named(/^Paredón$/)[0]?.properties.l).toContain('Tres de Febrero');
  });
});

describe('barrios populares de Chile y Uruguay (un paquete por país)', () => {
  const load = (cc: string) => JSON.parse(readFileSync(new URL(`../../../public/data/popular-${cc}.json`, import.meta.url), 'utf8')) as PopularPack;
  it('Chile: campamentos del MINVU y conjuntos de OSM, con su crédito', () => {
    const cl = load('CL');
    expect(cl.country).toBe('CL');
    expect(Object.keys(cl.sources).sort()).toEqual(['minvu', 'osm']);
    expect(cl.features.filter((f) => f.properties.s === 'minvu').length).toBeGreaterThan(1000);
    expect(cl.features.every((f) => f.properties.s !== 'minvu' || f.properties.t === 'Campamento')).toBe(true);
    expect(popularCredit([cl], 'minvu')).toContain('MINVU');
  });
  it('Uruguay: asentamientos del MVOT (Montevideo incluido) y la leyenda junta las fuentes de los países leídos', () => {
    const uy = load('UY');
    expect(uy.features.filter((f) => f.properties.s === 'mvot' && f.properties.l === 'Montevideo').length).toBeGreaterThan(100);
    const credits = popularCredits([pack, uy]);
    expect(credits).toContain('RENABAP');
    expect(credits).toContain('MVOT');
    expect(credits.match(/OpenStreetMap/g)).toHaveLength(1);
  });
});

describe('qué paquete se lee según dónde se mira', () => {
  it('cada paquete real entra en su caja', () => {
    for (const { file, box: [w, s, e, n] } of POPULAR_PACKS) {
      const p = JSON.parse(readFileSync(new URL(`../../../public/data/${file}`, import.meta.url), 'utf8')) as PopularPack;
      for (const f of p.features) {
        const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
        for (const poly of polys) for (const [x = NaN, y = NaN] of poly[0]!) expect(x >= w && x <= e && y >= s && y <= n, `${file} ${x},${y}`).toBe(true);
      }
    }
  });
  it('Santiago lee Chile (y Argentina por la cordillera); Montevideo, Uruguay; el Obelisco, Argentina y Uruguay', () => {
    expect(popularFilesNear(-33.45, -70.66)).toEqual(['popular-AR.json', 'popular-CL.json']);
    expect(popularFilesNear(-34.9, -56.16)).toContain('popular-UY.json');
    expect(popularFilesNear(-34.6, -58.38)).toEqual(['popular-AR.json', 'popular-UY.json', 'popular-BR-sul.json']);
    expect(popularFilesNear(-12.05, -77.04)).toEqual(['popular-PE.json']);
    expect(popularFilesNear(-22.9, -43.2)).toEqual(['popular-BR-sudeste.json']);
    expect(popularFilesNear(-25.3, -57.6)).toEqual(expect.arrayContaining(['popular-AR.json', 'popular-PY.json', 'popular-BR-sul.json']));
  });
});

describe('Brasil, Perú, Paraguay y Bolivia', () => {
  const load = (f: string) => JSON.parse(readFileSync(new URL(`../../../public/data/popular-${f}.json`, import.meta.url), 'utf8')) as PopularPack;
  it('Brasil: favelas del IBGE repartidas por sector (Rocinha en el Sudeste)', () => {
    const se = load('BR-sudeste');
    expect(Object.keys(se.sources)).toEqual(['ibge']);
    expect(se.features.length).toBeGreaterThan(5000);
    expect(se.features.some((f) => /Rocinha/.test(f.properties.n ?? '') && /Rio de Janeiro/.test(f.properties.l ?? ''))).toBe(true);
    for (const s of ['sul', 'centro-oeste', 'nordeste', 'norte']) expect(load(`BR-${s}`).features.length).toBeGreaterThan(100);
  });
  it('Perú, Paraguay y Bolivia: solo OSM, con su crédito', () => {
    for (const cc of ['PE', 'PY', 'BO']) {
      const p = load(cc);
      expect(Object.keys(p.sources)).toEqual(['osm']);
      expect(p.features.length).toBeGreaterThan(10);
    }
    expect(load('PE').features.some((f) => /^(Asentamiento Humano|Pueblo Joven)/.test(f.properties.n ?? ''))).toBe(true);
  });
});
