import { describe, expect, it } from 'vitest';
import raw from './hydro-AR.json';
import { CROP_BY_ID } from '../crops';
import { withoutNonCommercial, type HydroData } from './hydroData';

const data = raw as unknown as HydroData;

describe('datos de hidroponía', () => {
  it('sistemas, cultivos de la huerta, fuentes que existen y rangos con sentido', () => {
    expect(data.systems.length).toBeGreaterThanOrEqual(8);
    const ids = new Set(data.sources.map((s) => s.id));
    for (const s of data.systems) for (const x of s.src) expect(ids.has(x), `${s.id}: ${x}`).toBe(true);
    for (const c of data.crops) {
      expect(CROP_BY_ID.has(c.cropId), c.cropId).toBe(true);
      const [lo, hi] = c.ph;
      if (lo !== null && hi !== null) expect(lo, c.cropId).toBeLessThanOrEqual(hi);
      expect(c.slotsPerPlant, c.cropId).toBeGreaterThanOrEqual(1);
    }
    // Los sistemas con bomba dicen qué pasa si se corta la luz.
    for (const s of data.systems.filter((x) => x.needsPower)) expect(s.emergencyPlan.length, s.id).toBeGreaterThan(0);
  });

  it('en una copia paga sale lo que se apoya solo en fuentes no comerciales', () => {
    const d = {
      sources: [{ id: 'nc' }, { id: 'libre' }],
      items: [
        { text: 'a', src: ['nc'] },
        { text: 'b', src: ['nc', 'libre'] },
        { text: 'c', src: ['libre'] },
      ],
    };
    const out = withoutNonCommercial(d, new Set(['nc']));
    expect(out.items.map((i) => i.text)).toEqual(['b', 'c']);
    expect(out.sources.map((s) => s.id)).toEqual(['libre']);
  });
});
