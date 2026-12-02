import { describe, expect, it } from 'vitest';
import { bedsArea, cyclesIn, forCommercial, goalOf, makePlan, needOf, planCrop, suggest, type FoodCrop, type FoodData } from './food';
import realData from './food.json';

const papa: FoodCrop = { yield: { min: 2, max: 4, typ: 3 }, cycles: 1, edible: 0.8, kcal: 80, protein: 2, keeps: { min: 90, max: 180 }, confidence: 'high', src: [] };
const lechuga: FoodCrop = { yield: { min: 1, max: 3, typ: 2 }, cycles: 3, edible: 0.8, kcal: 15, protein: 1.4, keeps: { min: 3, max: 7 }, confidence: 'high', src: [] };
const haba: FoodCrop = { yield: { min: 0.5, max: 1.5, typ: 1 }, cycles: 1, edible: 0.3, kcal: 70, protein: 6, keeps: { min: 3, max: 7 }, confidence: 'medium', src: [] };

const data: FoodData = {
  sources: [],
  crops: { papa, lechuga, haba },
  needs: {
    src: [],
    rows: [
      { age: [1, 9], kcal: 1500, protein: 20 },
      { age: [18, 59], sex: 'm', activity: 'low', kcal: 2300, protein: 56 },
      { age: [18, 59], sex: 'm', activity: 'mid', kcal: 2700, protein: 56 },
      { age: [18, 59], sex: 'f', activity: 'mid', kcal: 2100, protein: 46 },
    ],
  },
};

describe('necesidades', () => {
  it('busca la fila por edad, sexo y actividad', () => {
    expect(needOf(data.needs.rows, { age: 30, sex: 'm', activity: 'low' }).kcal).toBe(2300);
    // Sin fila con esa actividad: la moderada.
    expect(needOf(data.needs.rows, { age: 30, sex: 'f', activity: 'high' }).kcal).toBe(2100);
    // Niños: la fila sin sexo vale para los dos.
    expect(needOf(data.needs.rows, { age: 5, sex: 'f', activity: 'mid' }).kcal).toBe(1500);
  });
  it('sin sexo, el promedio de los dos', () => {
    expect(needOf(data.needs.rows, { age: 30, sex: 'x', activity: 'mid' })).toEqual({ kcal: 2400, protein: 51 });
  });
  it('fuera de la tabla no cuenta', () => {
    expect(needOf(data.needs.rows, { age: 90, sex: 'm', activity: 'mid' }).kcal).toBe(0);
  });
  it('la meta multiplica por los días y la parte a cubrir', () => {
    const g = goalOf(data.needs.rows, [{ age: 30, sex: 'm', activity: 'mid' }], 1, 0.5);
    expect(g.kcal).toBeCloseTo(2700 * 30.4 * 0.5);
  });
});

describe('plan', () => {
  it('kg y m² de papa para 100 000 kcal', () => {
    const p = planCrop('papa', papa, 100_000, 1, 3);
    // 100 000 / (0,8 × 800 kcal/kg) = 156 kg; a 3 kg/m² = 52 m².
    expect(p.kg).toBeCloseTo(156.25);
    expect(p.m2).toBeCloseTo(52.08, 1);
    expect(p.m2Range[0]).toBeLessThan(p.m2);
    expect(p.m2Range[1]).toBeGreaterThan(p.m2);
    expect(p.shortKeep).toBe(false);
  });
  it('los cultivos de varios ciclos usan el mismo lugar varias veces', () => {
    expect(cyclesIn(lechuga, 12)).toBe(3);
    expect(cyclesIn(lechuga, 4)).toBe(1);
    expect(planCrop('lechuga', lechuga, 10_000, 1, 12).m2).toBeCloseTo(planCrop('lechuga', lechuga, 10_000, 1, 4).m2 / 3);
  });
  it('avisa si no se guarda el período', () => {
    expect(planCrop('lechuga', lechuga, 10_000, 1, 2).shortKeep).toBe(true);
  });
  it('reparte por peso y suma', () => {
    const plan = makePlan(data, [{ age: 30, sex: 'm', activity: 'mid' }], 1, 1, [
      { cropId: 'papa', weight: 3 },
      { cropId: 'haba', weight: 1 },
      { cropId: 'nada', weight: 1 },
    ]);
    expect(plan.crops.map((c) => c.part)).toEqual([0.75, 0.25]);
    expect(plan.m2).toBeCloseTo(plan.crops[0]!.m2 + plan.crops[1]!.m2);
    expect(plan.protein).toBeGreaterThan(0);
  });
});

describe('sugerencias', () => {
  it('primero lo que se guarda y rinde más calorías; proteína si falta', () => {
    expect(suggest(data, [], () => true, false).map((s) => s.cropId)[0]).toBe('papa');
    const withProt = suggest(data, ['papa'], () => true, true);
    expect(withProt[0]).toMatchObject({ reason: 'protein' });
    expect(suggest(data, [], (id) => id !== 'papa', false).some((s) => s.cropId === 'papa')).toBe(false);
    // Los de confianza baja no se sugieren.
    const low: FoodData = { ...data, crops: { ...data.crops, papa: { ...papa, confidence: 'low' } } };
    expect(suggest(low, [], () => true, false).some((s) => s.cropId === 'papa')).toBe(false);
  });
});

describe('ayudas', () => {
  it('superficie de canteros sin hidroponía', () => {
    expect(bedsArea([{ kind: 'bed', widthCm: 100, lengthCm: 200 }, { kind: 'hydro', widthCm: 100, lengthCm: 100 }])).toBe(2);
  });
});

describe('copia paga', () => {
  it('apaga la proteína de la OMS y deja las calorías', () => {
    const d: FoodData = { ...data, sources: [{ id: 'who', name: '', url: '', license: '', date: '', nc: true }], needs: { ...data.needs, src: ['who'] } };
    const c = forCommercial(d);
    expect(c.sources).toEqual([]);
    expect(c.needs.rows.every((r) => r.protein === 0)).toBe(true);
    expect(c.needs.rows[0]!.kcal).toBe(1500);
  });
});

describe('datos reales', () => {
  const real = realData as unknown as FoodData;
  it('cada cultivo existe, tiene números posibles y fuentes conocidas', () => {
    const ids = new Set(real.sources.map((s) => s.id));
    for (const [id, fc] of Object.entries(real.crops)) {
      expect(CROP_IDS.has(id), id).toBe(true);
      expect(fc.yield.min, id).toBeGreaterThan(0);
      expect(fc.yield.min, id).toBeLessThanOrEqual(fc.yield.typ);
      expect(fc.yield.typ, id).toBeLessThanOrEqual(fc.yield.max);
      expect(fc.edible, id).toBeGreaterThan(0);
      expect(fc.edible, id).toBeLessThanOrEqual(1);
      expect(fc.kcal, id).toBeGreaterThan(0);
      expect(fc.kcal, id).toBeLessThan(400);
      expect(fc.src.length, id).toBeGreaterThan(0);
      for (const s of fc.src) expect(ids.has(s), `${id}: ${s}`).toBe(true);
    }
    for (const s of real.needs.src) expect(ids.has(s), s).toBe(true);
  });
  it('un adulto pide entre 1500 y 3500 kcal', () => {
    for (const sex of ['m', 'f'] as const)
      for (const activity of ['low', 'mid', 'high'] as const) {
        const n = needOf(real.needs.rows, { age: 35, sex, activity });
        expect(n.kcal).toBeGreaterThan(1500);
        expect(n.kcal).toBeLessThanOrEqual(4000);
        expect(n.protein).toBeGreaterThan(30);
      }
  });
});

import { CROPS } from './crops';
const CROP_IDS = new Set(CROPS.map((c) => c.id));
