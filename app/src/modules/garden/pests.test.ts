import { describe, expect, it } from 'vitest';
import { CROPS } from './crops';
import { fold, forCommercial, pestsOfCrop, type PestData } from './pests';
import raw from './pests.json';

const data = raw as unknown as PestData;
const CROP_IDS = new Set(CROPS.map((c) => c.id));

describe('plagas y enfermedades (datos)', () => {
  it('cada plaga nombra cultivos, remedios y fuentes que existen', () => {
    const srcIds = new Set(data.sources.map((s) => s.id));
    expect(Object.keys(data.pests).length).toBeGreaterThan(20);
    for (const [id, p] of Object.entries(data.pests)) {
      expect(p.name.es, id).toBeTruthy();
      expect(p.look.es.length, id).toBeGreaterThan(10);
      for (const c of p.crops) expect(CROP_IDS.has(c), `${id}: ${c}`).toBe(true);
      for (const r of p.remedies) expect(data.remedies[r], `${id}: ${r}`).toBeTruthy();
      for (const s of p.src) expect(srcIds.has(s), `${id}: ${s}`).toBe(true);
      // Sin ninguna fuente leída, tiene que decir que no está confirmada.
      if (!p.src.length) expect(p.confidence, id).toBe('low');
    }
    for (const [id, r] of Object.entries(data.remedies)) {
      expect(r.for.length, id).toBeGreaterThan(0);
      for (const s of r.src) expect(srcIds.has(s), `${id}: ${s}`).toBe(true);
    }
  });
  it('solo control agroecológico: ningún agroquímico de síntesis ni tabaco', () => {
    const all = JSON.stringify(data.remedies).toLowerCase();
    for (const bad of ['clorpirifos', 'cipermetrina', 'glifosato', 'imidacloprid', 'tabaco', 'nicotina', 'carbaril', 'deltametrina']) expect(all.includes(bad), bad).toBe(false);
  });
  it('todos los cultivos tienen al menos una plaga', () => {
    for (const c of CROPS) expect(pestsOfCrop(data, c.id).length, c.id).toBeGreaterThan(0);
  });
  it('pestsOfCrop pone primero las de la lista del cultivo', () => {
    const list = pestsOfCrop(data, 'tomate');
    expect(list.slice(0, (data.byCrop.tomate ?? []).length)).toEqual(data.byCrop.tomate);
    expect(new Set(list).size).toBe(list.length);
  });
  it('copia paga: sin fuentes no comerciales ni lo que se apoya solo en ellas', () => {
    const d: PestData = {
      sources: [
        { id: 'a', name: '', url: '', license: 'CC BY', date: '' },
        { id: 'nc', name: '', url: '', license: 'CC BY-NC-SA 4.0', date: '', nc: true },
      ],
      pests: {
        p1: { ...data.pests[Object.keys(data.pests)[0]!]!, src: ['a', 'nc'], remedies: ['r1', 'r2'] },
        p2: { ...data.pests[Object.keys(data.pests)[0]!]!, src: ['nc'], remedies: [] },
      },
      remedies: {
        r1: { ...data.remedies[Object.keys(data.remedies)[0]!]!, for: ['p1', 'p2'], src: ['a'] },
        r2: { ...data.remedies[Object.keys(data.remedies)[0]!]!, for: ['p1'], src: ['nc'] },
      },
      byCrop: { tomate: ['p1', 'p2'] },
    };
    const c = forCommercial(d);
    expect(c.sources.map((s) => s.id)).toEqual(['a']);
    expect(Object.keys(c.pests)).toEqual(['p1']);
    expect(c.pests.p1!.src).toEqual(['a']);
    expect(c.pests.p1!.remedies).toEqual(['r1']);
    expect(c.remedies.r1!.for).toEqual(['p1']);
    expect(c.byCrop.tomate).toEqual(['p1']);
  });
  it('fold saca tildes', () => {
    expect(fold('Pulgón ÁCARO')).toBe('pulgon acaro');
  });
});
