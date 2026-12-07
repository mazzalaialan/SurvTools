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

  it('descarta lo que no es una clase conocida', () => {
    const bad = { ...ar, items: [['X', 'river', 0, 0]] } as unknown as GeoPack;
    expect(mergeGeoPacks([bad])).toEqual([]);
  });
});
