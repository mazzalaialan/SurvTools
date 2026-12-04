import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deptState, fieldText, locateDept, mergeFauna, provinceBySlug, STATUSES, whereHunted, type FaunaCatalog, type FaunaCountryPack } from './fauna';
import type { LimitsData } from '@/modules/regions/limits';

const read = <T,>(f: string) => JSON.parse(readFileSync(new URL(`../../../public/data/${f}`, import.meta.url), 'utf8')) as T;
const catalog = read<FaunaCatalog>('fauna-especies.json');
const pack = read<FaunaCountryPack>('fauna-AR.json');
const limits = read<LimitsData>('limites-AR.json');
const data = mergeFauna(catalog, pack, limits);

describe('fauna separada en catálogo común, paquete del país y límites', () => {
  it('cada especie del paquete tiene su ficha en el catálogo, y el paquete no repite la ficha', () => {
    const ids = new Set(catalog.species.map((s) => s.id));
    for (const s of pack.species) expect(ids.has(s.id), s.id).toBe(true);
    expect(data.species).toHaveLength(pack.species.length);
    for (const s of pack.species) for (const f of ['nombre', 'image', 'imageCredit']) expect(f in s, `${s.id}.${f}`).toBe(false);
    // Un texto de la ficha solo va en el paquete cuando es la versión del país de un texto neutro del catálogo (etapa 3c de
    // docs/investigaciones/chile-fauna.md): nunca una copia igual a la común.
    const byId = new Map(catalog.species.map((c) => [c.id, c as unknown as Record<string, unknown>]));
    for (const s of pack.species as unknown as Record<string, unknown>[]) for (const f of ['como_reconocerla', 'peligro', 'en_supervivencia', 'aprovechamiento']) if (f in s) expect(s[f], `${String(s.id)}.${f}`).not.toBe(byId.get(String(s.id))?.[f]);
  });
  it('el catálogo no trae lo del país (presencia, nombres locales, amenaza nacional)', () => {
    for (const s of catalog.species) {
      for (const f of ['presence', 'otros_nombres', 'threatened', 'protectedOnly']) expect(f in s, `${s.id}.${f}`).toBe(false);
      const ec = s.estado_conservacion;
      if (ec && typeof ec === 'object') expect(Object.keys(ec).every((k) => k === 'uicn'), s.id).toBe(true);
    }
  });
  it('los límites van aparte y la unión se los devuelve a cada provincia', () => {
    expect(pack.provinces.some((p) => 'departments' in p)).toBe(false);
    expect(limits.regions.length).toBeGreaterThan(20);
    expect(data.provinces.find((p) => p.name === 'Buenos Aires')?.departments?.length).toBe(135);
  });
  it('Chile: cada especie con su hábitat en el país, y las fuentes del país al final de las comunes', () => {
    const cl = read<FaunaCountryPack>('fauna-CL.json');
    const merged = mergeFauna(catalog, cl, null);
    for (const s of merged.species) expect(typeof s.habitat_distribucion === 'string' && s.habitat_distribucion.length > 50, s.id).toBe(true);
    const puma = merged.species.find((s) => s.id === 'puma')!;
    const fuentes = puma.fuentes as { uso?: string }[];
    const comunes = (catalog.species.find((s) => s.id === 'puma')!.fuentes as unknown[]).length;
    expect(fuentes.length).toBeGreaterThan(comunes);
    expect(fuentes.slice(comunes).every((f) => f.uso === 'hábitat en Chile')).toBe(true);
  });
  it('el estado de conservación une la UICN (común) y lo nacional (del país), en ese orden', () => {
    const sp = data.species.find((s) => s.id === 'antilope-negro')!;
    expect(Object.keys(sp.estado_conservacion as object).slice(0, 2)).toEqual(['uicn', 'nacional_argentina']);
  });
});

describe('datos de fauna', () => {
  it('trae las 23 provincias y CABA, cada una con un estado que el mapa sabe pintar', () => {
    expect(data.provinces).toHaveLength(24);
    for (const p of data.provinces) expect(STATUSES).toContain(p.status);
  });

  it('Entre Ríos sale judicializada (naranja en el mapa) y con aviso', () => {
    const er = provinceBySlug(data, 'entre-rios');
    expect(er?.status).toBe('judicializada');
    expect(er?.warning).toMatch(/judicializada/);
  });

  it('si la norma da una especie como cazable y protegida, manda la protección (loro barranquero en Catamarca)', () => {
    const cat = provinceBySlug(data, 'catamarca');
    expect(cat?.protectedSpecies?.map((x) => x.id)).toContain('loro-barranquero');
    expect(cat?.zones.some((z) => z.species.some((s) => s.id === 'loro-barranquero'))).toBe(false);
  });

  it('Formosa: pecarí y pato criollo (amenazados, cupo de 2012) no figuran como cazables', () => {
    const fo = provinceBySlug(data, 'formosa');
    for (const id of ['pecari-de-collar', 'pato-criollo']) {
      expect(fo?.protectedSpecies?.map((x) => x.id)).toContain(id);
      expect(whereHunted(data, id)).toEqual([]);
    }
  });

  it('las especies amenazadas (pecarí, loro barranquero, pato criollo) no se cazan en ninguna provincia', () => {
    for (const id of ['pecari-de-collar', 'loro-barranquero', 'pato-criollo']) {
      expect(data.species.find((s) => s.id === id)?.threatened).toBe('Amenazada');
      expect(whereHunted(data, id)).toEqual([]);
    }
  });

  it('mapa por departamentos: Entre Ríos pinta La Paz entera, Diamante en parte y Paraná en veda', () => {
    const er = provinceBySlug(data, 'entre-rios')!;
    expect(er.departments?.length).toBe(17);
    const z = er.zones.find((x) => x.id === 'er-menor-habilitado');
    expect(deptState(z, 'La Paz').state).toBe('total');
    expect(deptState(z, 'Diamante').state).toBe('partial');
    expect(deptState(z, 'Paraná').state).toBe('closed');
  });

  it('ubica un punto en su departamento: Paraná (Entre Ríos), Villa Gesell (Buenos Aires); fuera del país, null', () => {
    expect(locateDept(data, -31.73, -60.52)).toMatchObject({ dept: 'Paraná', province: { name: 'Entre Ríos' } });
    expect(locateDept(data, -37.26, -56.98)?.province.name).toBe('Buenos Aires');
    expect(locateDept(data, -34.9, -56.16)).toBeNull();
  });

  it('conurbano y CABA: Morón «no se caza en la práctica»; CABA prohibida (Ley 451) y ubicada por comuna', () => {
    const ba = provinceBySlug(data, 'buenos-aires')!;
    const z = ba.zones.find((x) => x.departments)!;
    expect(deptState(z, 'Morón').state).toBe('urban');
    expect(deptState(z, 'Tandil').state).toBe('total');
    const caba = provinceBySlug(data, 'ciudad-de-buenos-aires')!;
    expect(caba.status).toBe('prohibida');
    expect(caba.warning).toMatch(/Ley 451/);
    expect(locateDept(data, -34.6037, -58.3816)?.province.name).toBe('Ciudad de Buenos Aires');
  });

  it('vedas municipales de Buenos Aires 2026: Pergamino en veda para caza menor, con su nota', () => {
    const ba = provinceBySlug(data, 'buenos-aires')!;
    const z = ba.zones.find((x) => x.id === 'ba-caza-menor');
    expect(deptState(z, 'Pergamino')).toMatchObject({ state: 'closed' });
    expect(deptState(z, 'Pergamino').text).toMatch(/municipio/);
    expect(deptState(z, 'Tandil').state).toBe('total');
  });

  it('cada ficha tiene nombre y cada especie cazable aparece en alguna zona', () => {
    for (const sp of data.species) expect(sp.nombre.es).toBeTruthy();
    expect(whereHunted(data, 'jabali').length).toBeGreaterThan(3);
  });

  it('fieldText acepta texto o un objeto de textos', () => {
    expect(fieldText('a')).toEqual([{ text: 'a' }]);
    expect(fieldText({ canto: 'b', x: 1 })).toEqual([{ label: 'canto', text: 'b' }]);
    expect(fieldText(null)).toEqual([]);
  });
});
