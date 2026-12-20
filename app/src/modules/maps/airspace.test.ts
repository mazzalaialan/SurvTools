import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distanceMeters } from '@/core/geo/geo';
import { airspaceNearby, circle, droneZones, withoutAirportTwins, type AirspacePack } from './airspace';
import { transportIdOf } from '@/modules/emergency/osm';
import type { NearbyPlace } from '@/modules/emergency/data';

const pack: AirspacePack = {
  country: 'AR',
  generatedAt: '2026-12-20',
  source: { name: 'ANAC', url: 'https://ais.anac.gob.ar/madhel/', license: 'con crédito', date: '2026-06-01' },
  aerodromes: [
    { id: 'ROS', n: 'Rosario', lat: -32.9036, lon: -60.7844, t: 'ad', icao: 'SAAR', c: 1, p: 1 },
    { id: 'ACB', n: 'Coronel Bogado', lat: -33.27, lon: -60.57, t: 'ad', a: 1 },
    { id: 'HNB', n: 'Tigre / Nordelta', lat: -34.4, lon: -58.64, t: 'hp' },
  ],
};

describe('zonas restringidas: drones', () => {
  it('el círculo queda al radio pedido', () => {
    const ring = circle(-32.9, -60.78, 5000);
    expect(ring[0]).toEqual(ring.at(-1));
    for (const [lon, lat] of ring) expect(Math.abs(distanceMeters({ lat: -32.9, lon: -60.78 }, { lat, lon }) - 5000)).toBeLessThan(40);
  });

  it('5 km en los controlados, 1 y 2 NM en los helipuertos, nada en los no controlados; parques en rojo', () => {
    const parks = { source: '', parks: [{ name: 'Parque Nacional Lanín', url: '', address: '', phone: '', phones: '', lat: -40, lon: -71, area: [[[[-71, -40], [-71.1, -40], [-71.1, -40.1], [-71, -40]]]] as [number, number][][][] }] };
    const zones = droneZones([pack], parks).features.map((f) => f.properties);
    expect(zones.map((z) => `${z.z}:${z.level}:${z.name}`)).toEqual(['park:red:Parque Nacional Lanín', 'ad:yellow:Rosario', 'hp2:yellow:Tigre / Nordelta', 'hp1:red:Tigre / Nordelta']);
    expect(zones[0]!.url).toMatch(/^https:\/\/argentina\.gob\.ar\//);
  });

  it('Cercanos: aeródromos y helipuertos van a su opción y reemplazan al aeropuerto de OSM del mismo lugar', () => {
    const anac = airspaceNearby([pack], -32.9, -60.78);
    expect(anac.map((p) => transportIdOf(p.detail))).toEqual(['airport', 'airport', 'heliport']);
    expect(anac[0]!.detail).toBe('Aeródromo SAAR');
    expect(anac[0]!.note).toBe('Público, controlado');
    const osm = { ...anac[0]!, key: 'osm', detail: 'Aeropuerto ROS', lat: -32.91, lon: -60.79, source: 'osm' } as NearbyPlace;
    const bus = { ...osm, key: 'bus', detail: 'Terminal de ómnibus' };
    expect(withoutAirportTwins([osm, bus], anac).map((p) => p.key)).toEqual(['bus']);
  });

  it('el paquete real de Argentina tiene los controlados y los helipuertos', () => {
    const real = JSON.parse(readFileSync('public/data/airspace-AR.json', 'utf8')) as AirspacePack;
    expect(real.aerodromes.filter((a) => a.c).length).toBeGreaterThan(40);
    expect(real.aerodromes.filter((a) => a.t === 'hp').length).toBeGreaterThan(80);
    expect(real.aerodromes.find((a) => a.icao === 'SAEZ')?.c).toBe(1);
  });
});
