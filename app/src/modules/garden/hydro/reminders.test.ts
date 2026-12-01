import { describe, expect, it } from 'vitest';
import type { GardenBed, Waypoint } from '@/core/model/types';
import type { HydroData } from './hydroData';
import { HYDRO_PLACE_PREFIX, hydroFarmPlaces, hydroTasks } from './reminders';

const data = { systems: [{ id: 'kratky', measureEveryDays: 7, changeEveryDays: 21 }], waterTempC: { ok: [18, 24], danger: [10, 30] } } as unknown as HydroData;
const bed = (fields: Partial<GardenBed>): GardenBed =>
  ({ id: 'b1', name: 'Bandeja', kind: 'hydro', createdAt: '2026-11-01T10:00:00Z', greenhouse: false, waypointId: 'w1', hydro: { system: 'kratky', towers: 1, levels: 1, slotsPerLevel: 8, tankLiters: 20, log: [] }, ...fields }) as GardenBed;
const t = (k: string, o?: Record<string, unknown>) => `${k}:${String(o?.name)}`;

describe('recordatorios de hidroponía (con la app cerrada)', () => {
  it('medir y cambiar la solución como tareas, con la fecha que toca según la última anotación', () => {
    expect(hydroTasks([bed({})], data, t)).toEqual([
      { id: 'hydro-b1-measure-2026-11-08', text: 'hydro.push.measure:Bandeja', date: '2026-11-08' },
      { id: 'hydro-b1-change-2026-11-22', text: 'hydro.push.change:Bandeja', date: '2026-11-22' },
    ]);
    const withLog = bed({ hydro: { system: 'kratky', towers: 1, levels: 1, slotsPerLevel: 8, tankLiters: 20, log: [{ id: 'x', on: '2026-11-20', kind: 'change', notes: '' }] } });
    expect(hydroTasks([withLog], data, t).map((x) => x.date)).toEqual(['2026-11-27', '2026-12-11']);
    // Los canteros comunes no cuentan.
    expect(hydroTasks([bed({ kind: 'bed', hydro: undefined })], data, t)).toEqual([]);
  });

  it('calor y helada del agua por el aviso de la Granja: solo con lugar, y sin helada bajo techo', () => {
    const wps = new Map([['w1', { id: 'w1', lat: -34.6037, lon: -58.3816 } as Waypoint]]);
    const [p] = hydroFarmPlaces([bed({})], wps, data, 'agua');
    expect(p).toEqual({ id: `${HYDRO_PLACE_PREFIX}b1`, label: 'Bandeja', lat: -34.6, lon: -58.38, heat: [{ name: 'agua', threshold: 30 }], cold: [{ name: 'agua', threshold: 0 }], ith: [] });
    expect(hydroFarmPlaces([bed({ greenhouse: true })], wps, data, 'agua')[0]!.cold).toEqual([]);
    expect(hydroFarmPlaces([bed({ waypointId: null })], wps, data, 'agua')).toEqual([]);
  });
});
