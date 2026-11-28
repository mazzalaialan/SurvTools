import { describe, expect, it } from 'vitest';
import type { FarmHerd, FarmPen, Location, Waypoint } from '@/core/model/types';
import { gardenNotification } from '@/core/notifications/format';
import { COW_ITH, farmServerBody } from './serverSync';

const pen = (id: string, fields: Partial<FarmPen>) => ({ id, name: id, waypointId: null, locationId: null, notes: '', ...fields }) as FarmPen;
const herd = (speciesId: string, penId: string, count = 3) => ({ id: `${speciesId}-${penId}`, speciesId, penId, count, name: speciesId }) as FarmHerd;
const wp = { id: 'w1', lat: -34.9213, lon: -57.9544, name: 'Casa' } as Waypoint;
const loc = { id: 'campo', parentId: null, waypointId: 'w1', depth: 1, name: 'Campo' } as unknown as Location;

describe('granja al servidor', () => {
  it('manda solo corrales con lugar (propio o de la ubicación), redondeado, con nombre y límites por especie; vaca con ITH', () => {
    const pens = new Map([pen('Gallinero', { waypointId: 'w1' }), pen('Establo', { locationId: 'campo' }), pen('Sin lugar', {})].map((p) => [p.id, p]));
    const herds = new Map([herd('gallina', 'Gallinero'), herd('vaca', 'Establo'), herd('conejo', 'Sin lugar'), herd('cerdo', 'Gallinero', 0)].map((h) => [h.id, h]));
    const body = farmServerBody(pens, herds, new Map([['campo', loc]]), new Map([['w1', wp]]), { gallina: { heat: { value: 36 } }, vaca: { heat: { value: 28 }, cold: { value: 7 } }, cerdo: { heat: { value: 27 } } }, (s) => s.toUpperCase());
    expect(body.places.map((p) => p.id).sort()).toEqual(['Establo', 'Gallinero']);
    const g = body.places.find((p) => p.id === 'Gallinero')!;
    expect(g).toMatchObject({ lat: -34.92, lon: -57.95, heat: [{ name: 'GALLINA', threshold: 36 }], cold: [], ith: [] }); // el cerdo con 0 animales no cuenta
    expect(body.places.find((p) => p.id === 'Establo')!.ith).toEqual([{ name: 'VACA', threshold: COW_ITH }]);
  });

  it('la notificación dice el lugar, la temperatura y que es informativa', () => {
    const n = gardenNotification({ kind: 'farmHeat', placeId: 'x', label: 'Gallinero', date: '2026-12-02', temp: 38, species: ['Gallina'] }, 'es');
    expect(n.title).toBe('Calor mañana en Gallinero: 38 °C');
    expect(n.body).toContain('Aviso informativo');
    expect(gardenNotification({ kind: 'farmIth', placeId: 'x', label: null, date: '2026-12-02', ith: 80, species: ['Vaca'] }, 'es').title).toBe('Estrés por calor mañana: ITH 80');
  });
});
