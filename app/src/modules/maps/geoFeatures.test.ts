import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mergeGeoPacks, type GeoPack } from './geoFeatures';
import { buildIndex, fromGeo, searchIndex } from './search';

const pack = (cc: string): GeoPack => JSON.parse(readFileSync(new URL(`../../../public/data/geo-${cc}.json`, import.meta.url), 'utf8')) as GeoPack;
const bariloche = { lat: -41.13, lon: -71.3 };

describe('cerros, pasos, glaciares y lagos del buscador (paquetes reales de OSM)', () => {
  const ar = pack('AR');
  const cl = pack('CL');
  const items = mergeGeoPacks([ar, cl]);
  const index = buildIndex(fromGeo(items));

  it('los paquetes traen las cinco clases, con la licencia de OSM', () => {
    for (const p of [ar, cl]) {
      expect(p.license).toContain('OpenStreetMap');
      expect(p.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const kinds = new Set(p.items.map((i) => i[1]));
      expect([...kinds].sort()).toEqual(['glacier', 'lake', 'pass', 'peak', 'volcano']);
      expect(p.items.length).toBeGreaterThan(5000);
    }
  });

  it('el Aconcagua sale primero, con su altura', () => {
    const r = searchIndex(index, 'aconcagua', bariloche)[0];
    expect(r?.kind).toBe('peak');
    expect(r?.ele).toBe(6961);
  });

  it('lo de la frontera queda una sola vez (Lanín está en los dos paquetes)', () => {
    expect(ar.items.some((i) => i[0] === 'Volcán Lanín')).toBe(true);
    expect(cl.items.some((i) => i[0] === 'Volcán Lanín')).toBe(true);
    expect(items.filter((i) => i[0] === 'Volcán Lanín' && i[1] === 'volcano')).toHaveLength(1);
  });

  it('un lago trae su caja para encuadrarlo y el punto cae adentro', () => {
    const r = searchIndex(index, 'lago nahuel huapi', bariloche).find((x) => x.kind === 'lake');
    expect(r?.box).toBeDefined();
    const [s, w, n, e] = r!.box!;
    expect(r!.lat).toBeGreaterThan(s);
    expect(r!.lat).toBeLessThan(n);
    expect(r!.lon).toBeGreaterThan(w);
    expect(r!.lon).toBeLessThan(e);
  });

  it('pasos internacionales y glaciares', () => {
    expect(searchIndex(index, 'samore', bariloche).some((r) => r.kind === 'pass')).toBe(true);
    expect(searchIndex(index, 'glaciar perito moreno', bariloche)[0]?.kind).toBe('glacier');
  });

  it('los demás países y los sectores de Brasil (Huascarán, Sajama, Pico da Bandeira)', () => {
    const others = buildIndex(fromGeo(mergeGeoPacks(['PE', 'BO', 'UY', 'PY', 'BR-sudeste'].map(pack))));
    const lima = { lat: -12.05, lon: -77.04 };
    expect(searchIndex(others, 'huascaran norte', lima)[0]?.ele).toBe(6768);
    expect(searchIndex(others, 'sajama', lima).some((r) => r.kind === 'volcano' && r.ele === 6542)).toBe(true);
    expect(searchIndex(others, 'pico da bandeira', { lat: -20.3, lon: -40.3 })[0]?.ele).toBe(2897); // hay varios con ese nombre: el más cercano primero
    // El Titicaca viene en Perú y en Bolivia: queda una vez.
    expect(searchIndex(others, 'lago titicaca', lima).filter((r) => r.kind === 'lake' && r.name === 'Lago Titicaca')).toHaveLength(1);
  });

  it('descarta lo que no es una clase conocida', () => {
    const bad = { ...ar, items: [['X', 'river', 0, 0]] } as unknown as GeoPack;
    expect(mergeGeoPacks([bad])).toEqual([]);
  });

  it('los pasos oficiales del Ministerio rellenan los que OSM no tiene, sin repetir los que sí', () => {
    const official = JSON.parse(readFileSync(new URL('../../../public/data/passes-AR.json', import.meta.url), 'utf8')) as GeoPack;
    expect(official.license).toContain('CC BY 4.0');
    expect(official.items.length).toBeGreaterThan(100);
    const all = mergeGeoPacks([ar, cl], [official]);
    const idx = buildIndex(fromGeo(all));
    const mendoza = { lat: -32.89, lon: -68.84 };
    expect(searchIndex(idx, 'cristo redentor', mendoza).some((r) => r.kind === 'pass' && r.name === 'Paso Cristo Redentor')).toBe(true);
    expect(searchIndex(idx, 'jama', { lat: -24.19, lon: -65.3 })[0]?.name).toBe('Paso Jama');
    // Cardenal Samoré está en OSM (el portezuelo) y en el listado (el complejo, a 11 km): queda uno.
    expect(all.filter((i) => i[0] === 'Paso Cardenal Antonio Samoré')).toHaveLength(1);
    // Chile con Perú y Bolivia (Unidad de Pasos Fronterizos): Chacalluta por su complejo, Chungará con su altura.
    const clPasses = JSON.parse(readFileSync(new URL('../../../public/data/passes-CL.json', import.meta.url), 'utf8')) as GeoPack;
    const idxCl = buildIndex(fromGeo(mergeGeoPacks([], [clPasses])));
    const arica = { lat: -18.48, lon: -70.31 };
    expect(searchIndex(idxCl, 'chacalluta', arica)[0]?.name).toBe('Paso Concordia (Complejo Chacalluta)');
    expect(searchIndex(idxCl, 'chungara', arica)[0]?.ele).toBe(4678);
    // Brasil (Receita Federal) y Perú (Migraciones) con los demás vecinos: Desaguadero, el Chuí y Pacaraima; Iñapari una sola vez.
    const extra = ['BR', 'PE'].map((c) => JSON.parse(readFileSync(new URL(`../../../public/data/passes-${c}.json`, import.meta.url), 'utf8')) as GeoPack);
    const both = mergeGeoPacks([], [clPasses, ...extra]);
    const idxBp = buildIndex(fromGeo(both));
    expect(searchIndex(idxBp, 'desaguadero', { lat: -15.84, lon: -70.02 })[0]?.name).toBe('Paso Desaguadero (CEBAF)');
    expect(searchIndex(idxBp, 'chuy', { lat: -33.5, lon: -53.5 })[0]?.name).toBe('Paso Chuí - Chuy');
    expect(searchIndex(idxBp, 'pacaraima', { lat: 2.82, lon: -60.67 })[0]?.name).toContain('Pacaraima');
    expect(both.filter((i) => i[0].includes('Iñapari'))).toHaveLength(1);
    const py = JSON.parse(readFileSync(new URL('../../../public/data/passes-PY.json', import.meta.url), 'utf8')) as GeoPack;
    expect(searchIndex(buildIndex(fromGeo(mergeGeoPacks([], [py]))), 'infante rivarola', { lat: -22.03, lon: -60.63 })[0]?.name).toBe('Paso Mayor Infante Rivarola - Cañada Oruro');
    for (const it of both) expect(it[2] > -56 && it[2] < 13 && it[3] > -82 && it[3] < -34).toBe(true);
  });
});
