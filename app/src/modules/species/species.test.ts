import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mergeSpecies } from './shared';
import { mergeFish, shellfishPhoto, type FishCountryPack } from '@/modules/fishing/fishing';
import { mergePlants, type PlantsCountryPack } from '@/modules/plants/plants';
import { mergeFungi, type FungiCountryPack } from '@/modules/fungi/fungi';

const data = (f: string) => JSON.parse(readFileSync(new URL(`../../../public/data/${f}`, import.meta.url), 'utf8'));
const photo = (dir: string, name: string) => existsSync(new URL(`../../../public/${dir}/${name}`, import.meta.url));

describe('especies compartidas: catálogo común y paquete del país', () => {
  it('une por id, con lo del país encima, los objetos por clave y las listas al final', () => {
    const cat = [{ id: 'a', n: 1, st: { uicn: 'LC' }, f: [['x', '1']] }, { id: 'b', n: 2 }];
    const own = [{ id: 'a', st: { nac: 'VU' }, f: [['prov', 'Salta']], aka: ['A'] }, { id: 'zz' }];
    expect(mergeSpecies(cat, own, { nested: ['st'], append: ['f'] })).toEqual([{ id: 'a', n: 1, st: { uicn: 'LC', nac: 'VU' }, f: [['x', '1'], ['prov', 'Salta']], aka: ['A'] }]);
  });

  for (const [section, dir, cc] of [['fauna', 'fauna', 'AR'], ['fish', 'fish', 'AR'], ['fish', 'fish', 'CL'], ['plants', 'plants', 'AR'], ['fungi', 'fungi', 'AR']] as const)
    it(`${section}: cada especie del paquete de ${cc} tiene ficha común con foto, y el paquete no repite la ficha`, () => {
      const pack = data(`${section}-${cc}.json`);
      const catalog = new Map((data(`${section}-especies.json`).species as { id: string; image?: string | { file: string } }[]).map((s) => [s.id, s]));
      expect(pack.version).toBe(2);
      expect(pack.catalog).toBe(`${section}-especies.json`);
      for (const s of pack.species as Record<string, unknown>[]) {
        const c = catalog.get(s.id as string);
        expect(c, String(s.id)).toBeTruthy();
        for (const k of ['image', 'scientific', 'cientifico', 'name', 'nombre']) expect(k in s, `${s.id}.${k}`).toBe(false);
        const img = typeof c!.image === 'string' ? c!.image : c!.image?.file;
        if (img) expect(photo(dir, img), `${dir}/${img}`).toBe(true);
      }
    });

  for (const cc of ['AR', 'CL'])
    it(`los mariscos de Pesca (${cc}) usan la ficha y la foto de Fauna: no hay copias shellfish-* en la carpeta de Pesca`, () => {
      const pack = data(`fish-${cc}.json`) as FishCountryPack;
      const fish = mergeFish(data('fish-especies.json').species, data('fauna-especies.json').species, pack);
      expect(pack.shellfish?.catalog).toBe('fauna-especies.json');
      expect(fish.shellfish!.species.length).toBe(pack.shellfish!.species.length);
      for (const sp of fish.shellfish!.species) {
        expect(sp.nombre.es, sp.id).toBeTruthy();
        expect(shellfishPhoto(sp.image!)).toMatch(new RegExp(`fauna/${sp.id}\\.webp$`));
        expect(photo('fauna', sp.image!), sp.image).toBe(true);
        expect(photo('fish', `shellfish-${sp.id}.webp`)).toBe(false);
      }
      // Lo propio de Pesca queda en el paquete (reglas, marea roja, agua).
      expect(fish.shellfish!.species.every((s) => s.grupo && s.agua)).toBe(true);
    });

  it('plantas: las provincias del Catálogo del Cono Sur (uso no comercial) van con el país y vuelven al final de los campos', () => {
    const catalog = data('plants-especies.json').species as { fields: [string, string][] }[];
    expect(catalog.some((p) => p.fields.some(([k]) => k === 'provincias'))).toBe(false);
    const plants = mergePlants(data('plants-especies.json').species, data('plants-AR.json') as PlantsCountryPack).species;
    const withProv = plants.filter((p) => p.nonCommercialFields?.includes('provincias'));
    expect(withProv.length).toBeGreaterThan(10);
    for (const p of withProv) expect(p.fields.at(-1)![0]).toBe('provincias');
  });

  it('hongos: los puntos generales (con los teléfonos del país) van en el paquete del país', () => {
    const pack = data('fungi-AR.json') as FungiCountryPack;
    expect(pack.general.length).toBeGreaterThan(5);
    expect('general' in data('fungi-especies.json')).toBe(false);
    expect(mergeFungi(data('fungi-especies.json').species, pack).species).toHaveLength(pack.species.length);
  });
});
