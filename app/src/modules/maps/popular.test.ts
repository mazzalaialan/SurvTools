import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { popularCredit, popularLayer, type PopularPack } from './popular';

const pack = JSON.parse(readFileSync(new URL('../../../public/data/popular-AR.json', import.meta.url), 'utf8')) as PopularPack;
const named = (re: RegExp) => pack.features.filter((f) => re.test(f.properties.n ?? '') || re.test(f.properties.a ?? ''));

describe('barrios populares (paquete real de tools/crime-data/barrios-populares.mjs)', () => {
  it('trae las tres fuentes con licencia y fecha, y solo nombre, clase, lugar y fuente de cada barrio', () => {
    expect(pack.sources.renabap.license).toBe('CC BY');
    expect(pack.sources.caba.license).toBe('CC BY 2.5 AR');
    expect(pack.sources.osm.license).toBe('ODbL');
    for (const f of pack.features) {
      for (const k of Object.keys(f.properties)) expect(['n', 'a', 'c', 't', 'l', 's']).toContain(k);
      expect(['villa', 'asentamiento', 'conjunto', 'otro']).toContain(f.properties.c);
    }
    expect(pack.features.length).toBeGreaterThan(6000);
    expect(popularLayer([pack])!.features).toHaveLength(pack.features.length);
    expect(popularCredit(pack, 'osm')).toContain('OpenStreetMap');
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
