import { describe, expect, it } from 'vitest';
import type { Waypoint } from '@/core/model/types';
import { nearEvent, placeEvent, placeFor } from './places';

const wp = (id: string, lat: number, lon: number) => ({ id, name: id, lat, lon }) as Waypoint;
const casa = wp('casa', -34.6, -58.4);
const club = wp('club', -34.6, -58.3985); // a ~137 m de casa

describe('lugares propios de los compañeros', () => {
  it('el más cercano a menos de 100 m; se queda en el de antes hasta los 150 m', () => {
    expect(placeFor({ lat: -34.6005, lon: -58.4 }, undefined, [casa, club])?.id).toBe('casa'); // 55 m
    expect(placeFor({ lat: -34.6012, lon: -58.4 }, undefined, [casa, club])).toBeNull(); // 133 m: no llegó
    expect(placeFor({ lat: -34.6012, lon: -58.4 }, 'casa', [casa, club])?.id).toBe('casa'); // todavía no se fue
    expect(placeFor({ lat: -34.6015, lon: -58.4 }, 'casa', [casa, club])).toBeNull(); // 167 m: se fue
    // Entre los dos, más cerca del club pero sin pasar los 150 m de casa: sigue en casa.
    expect(placeFor({ lat: -34.6, lon: -58.399 }, 'casa', [casa, club])?.id).toBe('casa');
    expect(placeFor({ lat: -34.6, lon: -58.399 }, undefined, [casa, club])?.id).toBe('club');
    expect(placeFor({ lat: -34.6, lon: -58.4 }, 'borrado', [club])).toBeNull();
  });

  it('avisa al llegar y al irse; la primera vez que se lo ve, no', () => {
    expect(placeEvent({}, casa)).toBeNull();
    expect(placeEvent({ placeChecked: true }, casa)).toBe('arrived');
    expect(placeEvent({ placeChecked: true, placeId: 'casa' }, casa)).toBeNull();
    expect(placeEvent({ placeChecked: true, placeId: 'casa' }, null)).toBe('left');
    expect(placeEvent({ placeChecked: true, placeId: 'casa' }, club)).toBe('arrived');
    expect(placeEvent({ placeChecked: true }, null)).toBeNull();
  });

  it('cerca de un compañero: avisa al acercarse a 300 m y otra vez solo después de alejarse a más de 500 m', () => {
    expect(nearEvent(undefined, 50)).toEqual({ near: true, notify: false }); // salieron juntos
    expect(nearEvent(true, 400)).toEqual({ near: true, notify: false });
    expect(nearEvent(true, 600)).toEqual({ near: false, notify: false });
    expect(nearEvent(false, 400)).toEqual({ near: false, notify: false });
    expect(nearEvent(false, 290)).toEqual({ near: true, notify: true });
    expect(nearEvent(true, 100)).toEqual({ near: true, notify: false });
    expect(nearEvent(undefined, 400)).toEqual({ near: false, notify: false });
  });
});
