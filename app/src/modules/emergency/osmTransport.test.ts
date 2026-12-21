import { describe, expect, it } from 'vitest';
import { isRailStop, osmKind, transportIdOf, transportType } from './osm';

describe('transporte: trenes y subte', () => {
  it('estaciones, apeaderos y bocas, cada uno con su tipo y su opción', () => {
    const cases: [Record<string, string>, string, string][] = [
      [{ railway: 'station', name: 'Retiro' }, 'Estación de tren', 'train'],
      [{ railway: 'halt', name: 'Apeadero Km 5' }, 'Estación de tren', 'train'],
      [{ railway: 'station', station: 'subway', name: 'Catedral' }, 'Estación de subte', 'subway'],
      [{ railway: 'subway_entrance' }, 'Boca de subte', 'subway'],
      [{ amenity: 'bus_station', name: 'Retiro' }, 'Terminal de ómnibus', 'busTerminal'],
      [{ aeroway: 'aerodrome', iata: 'AEP', name: 'Aeroparque' }, 'Aeropuerto AEP', 'airport'],
    ];
    for (const [tags, type, id] of cases) {
      expect(osmKind(tags)).toBe('transport');
      expect(transportType(tags)).toBe(type);
      expect(transportIdOf(type)).toBe(id);
    }
  });

  it('aeródromos sin código y helipuertos (los archivos de los otros países): opción Aeropuertos y Helipuertos', () => {
    expect(transportType({ aeroway: 'aerodrome', name: 'Aeródromo Pucón' })).toBe('Aeródromo');
    expect(transportIdOf('Aeródromo')).toBe('airport');
    expect(transportType({ aeroway: 'heliport' })).toBe('Helipuerto');
    expect(transportType({ aeroway: 'helipad', name: 'Hospital' })).toBe('Helipuerto');
    expect(transportIdOf('Helipuerto')).toBe('heliport');
  });

  it('sin las abandonadas ni las estaciones sin nombre', () => {
    expect(isRailStop({ railway: 'station', name: 'Vieja', disused: 'yes' })).toBe(false);
    expect(isRailStop({ railway: 'station' })).toBe(false);
    expect(osmKind({ railway: 'station' })).toBeNull();
  });
});
