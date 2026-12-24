import { describe, expect, it } from 'vitest';
import {
  CIPHER_OVERHEAD,
  decodeBody,
  decodeHeader,
  encodeBody,
  encodeHeader,
  HEADER_SIZE,
  headerAad,
  isUrgent,
  MAX_PACKET,
  MsgType,
  TravelMode,
  QuickCode,
  utf8Clip,
  type Body,
  type Header,
} from './wire';

const header: Header = {
  type: MsgType.text,
  groupTag: Uint8Array.of(1, 2, 3, 4),
  origin: Uint8Array.of(9, 8, 7, 6, 5, 4, 3, 2),
  counter: 4_000_000_000,
  created: 1_800_000_000,
  expires: 0,
  ttl: 3,
};

const roundTrip = (b: Body) => decodeBody(b.type, encodeBody(b));
const packetSize = (b: Body) => HEADER_SIZE + CIPHER_OVERHEAD + encodeBody(b).length;

describe('formato de los mensajes del grupo', () => {
  it('llegada de un viaje: lugar o vuelo, con los mismos bytes que TripWatch.java', () => {
    expect(roundTrip({ type: MsgType.transit, mode: TravelMode.subway })).toEqual({ type: MsgType.transit, mode: 5 });
    expect(decodeBody(MsgType.transit, Uint8Array.of(1))).toBeNull(); // «vehículo» va en la posición, no acá
    expect(decodeBody(MsgType.transit, Uint8Array.of(4, 0))).toBeNull();
    expect(roundTrip({ type: MsgType.watch })).toEqual({ type: MsgType.watch });
    expect(decodeBody(MsgType.watch, new Uint8Array(0))).toBeNull();
    // Tren y subte nunca van en la posición: las APK de antes la descartarían entera.
    expect(decodeBody(MsgType.beacon, Uint8Array.of(...new Uint8Array(17), 4))).toBeNull();
    expect(roundTrip({ type: MsgType.arrival, place: 'Hurlingham, Buenos Aires' })).toEqual({ type: MsgType.arrival, place: 'Hurlingham, Buenos Aires' });
    expect(roundTrip({ type: MsgType.arrival, from: 'EZE', to: 'MDZ' })).toEqual({ type: MsgType.arrival, from: 'EZE', to: 'MDZ' });
    expect([...encodeBody({ type: MsgType.arrival, from: 'EZE', to: 'MDZ' })]).toEqual([2, ...new TextEncoder().encode('EZE\nMDZ')]);
    expect(decodeBody(MsgType.arrival, Uint8Array.of(2, 65))).toBeNull(); // vuelo sin destino
    expect(roundTrip({ type: MsgType.arrival, airport: 'MAD', country: 'ES' })).toEqual({ type: MsgType.arrival, airport: 'MAD', country: 'ES' });
    expect(roundTrip({ type: MsgType.arrival, place: 'Valparaíso', country: 'CL' })).toEqual({ type: MsgType.arrival, place: 'Valparaíso', country: 'CL' });
    expect(encodeBody({ type: MsgType.arrival, place: 'Valparaíso', country: 'CL' })[0]).toBe(4);
    expect(roundTrip({ type: MsgType.arrival, place: 'Colonia del Sacramento', country: 'UY', boat: true })).toEqual({ type: MsgType.arrival, place: 'Colonia del Sacramento', country: 'UY', boat: true });
    expect(roundTrip({ type: MsgType.arrival, place: 'Muelle', boat: true })).toEqual({ type: MsgType.arrival, place: 'Muelle', boat: true });
    expect(roundTrip({ type: MsgType.arrival, airport: 'MAD', country: 'ES', city: 'Madrid' })).toEqual({ type: MsgType.arrival, airport: 'MAD', country: 'ES', city: 'Madrid' });
    expect([...encodeBody({ type: MsgType.arrival, airport: 'MAD', country: 'ES' })]).toEqual([3, ...new TextEncoder().encode('MAD\nES')]);
    expect(decodeBody(MsgType.arrival, new Uint8Array([3, ...new TextEncoder().encode('MAD\nespaña')]))).toBeNull();
    expect(decodeBody(MsgType.arrival, Uint8Array.of(7, 65))).toBeNull();
    expect(decodeBody(MsgType.arrival, Uint8Array.of(1))).toBeNull();
  });

  it('cabecera: ida y vuelta, 27 B, y el ttl queda afuera de lo autenticado', () => {
    const p = encodeHeader(header);
    expect(p.length).toBe(HEADER_SIZE);
    expect(decodeHeader(p)).toEqual(header);
    expect(headerAad(p).length).toBe(HEADER_SIZE - 1);
    expect(headerAad(encodeHeader({ ...header, ttl: 0 }))).toEqual(headerAad(p));
  });

  it('cabecera: rechaza otra versión, un tipo desconocido o un paquete cortado', () => {
    const p = encodeHeader(header);
    expect(decodeHeader(p.subarray(0, 20))).toBeNull();
    expect(decodeHeader(Uint8Array.from([2, ...p.subarray(1)]))).toBeNull();
    expect(decodeHeader(Uint8Array.from([1, 99, ...p.subarray(2)]))).toBeNull();
    expect(() => encodeHeader({ ...header, origin: new Uint8Array(4) })).toThrow();
  });

  it('cada tipo va y vuelve igual', () => {
    const bodies: Body[] = [
      { type: MsgType.text, text: 'Llegamos al refugio ñandú 🏔' },
      { type: MsgType.alert, text: 'Salimos a las 9', eventAt: 1_800_003_600, loud: true },
      { type: MsgType.position, lat: -41.13456, lon: -71.30812, alt: 2350, accuracy: 12, time: 1_800_000_000, battery: 64 },
      { type: MsgType.position, lat: 0, lon: 0, alt: null, accuracy: 0, time: 0, battery: null },
      { type: MsgType.quick, code: QuickCode.needHelp },
      { type: MsgType.hello, name: 'Vicky' },
      { type: MsgType.ack, origin: Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8), counter: 4_000_000_000 },
    ];
    for (const b of bodies) expect(roundTrip(b)).toEqual(b);
    expect(encodeBody(bodies[2]!).length).toBe(17);
  });

  it('ningún paquete pasa de 200 B, ni con textos largos; se recorta sin partir un carácter', () => {
    const long = 'ñ'.repeat(300);
    expect(packetSize({ type: MsgType.text, text: long })).toBeLessThanOrEqual(MAX_PACKET);
    expect(packetSize({ type: MsgType.alert, text: long, eventAt: 0, loud: false })).toBeLessThanOrEqual(MAX_PACKET);
    const back = roundTrip({ type: MsgType.text, text: long });
    expect(back?.type === MsgType.text && /^ñ+$/.test(back.text)).toBe(true);
    expect(new TextDecoder().decode(utf8Clip('a😀', 3))).toBe('a');
  });

  it('rechaza cuerpos malformados que llegan de la radio', () => {
    expect(decodeBody(MsgType.text, new Uint8Array(0))).toBeNull();
    expect(decodeBody(MsgType.text, Uint8Array.of(0xff, 0xfe))).toBeNull();
    expect(decodeBody(MsgType.quick, Uint8Array.of(42))).toBeNull();
    expect(decodeBody(MsgType.position, new Uint8Array(16))).toBeNull();
    expect(decodeBody(MsgType.ack, new Uint8Array(11))).toBeNull();
    const pos = encodeBody({ type: MsgType.position, lat: 0, lon: 0, alt: 0, accuracy: 0, time: 0, battery: 0 });
    new DataView(pos.buffer).setInt32(0, 95e5);
    expect(decodeBody(MsgType.position, pos)).toBeNull();
    expect(decodeBody(MsgType.alert, Uint8Array.of(0, 0, 0, 0, 2, 65))).toBeNull();
  });

  it('urgentes: los avisos y «Necesito ayuda»', () => {
    expect(isUrgent({ type: MsgType.quick, code: QuickCode.needHelp })).toBe(true);
    expect(isUrgent({ type: MsgType.quick, code: QuickCode.ok })).toBe(false);
    // Llamar a emergencias, a una ambulancia o a los bomberos desde «Pedir ayuda», o una caída o choque detectado, avisan como un pedido de ayuda.
    for (const code of [QuickCode.calledEmergency, QuickCode.calledHealth, QuickCode.calledFire, QuickCode.impact]) {
      expect(isUrgent({ type: MsgType.quick, code })).toBe(true);
      expect(decodeBody(MsgType.quick, Uint8Array.of(code))).toEqual({ type: MsgType.quick, code });
    }
    expect(decodeBody(MsgType.quick, Uint8Array.of(9))).toBeNull();
    expect(isUrgent({ type: MsgType.alert, text: 'x', eventAt: 0, loud: false })).toBe(true);
  });
});

describe('nombre del país', () => {
  it('en el idioma de la app, y el código si no se conoce', async () => {
    const { countryName } = await import('./text');
    expect(countryName('ES', 'es')).toBe('España');
    expect(countryName('ES', 'en')).toBe('Spain');
    expect(countryName('??', 'es')).toBe('??');
  });
});

describe('velocidad de un compañero', () => {
  it('km/h entre dos posiciones, solo si están a 5 s a 10 min', async () => {
    const { speedKmh } = await import('./session');
    // ~833 m en 30 s ≈ 100 km/h.
    expect(speedKmh({ lat: -34.6, lon: -58.4, time: 1000 }, { lat: -34.6075, lon: -58.4, time: 1030 })).toBeCloseTo(100, 0);
    expect(speedKmh({ lat: 0, lon: 0, time: 1000 }, { lat: 0, lon: 0.01, time: 1002 })).toBeUndefined();
    expect(speedKmh({ lat: 0, lon: 0, time: 1000 }, { lat: 0, lon: 0.01, time: 1700 })).toBeUndefined();
  });
});

describe('cómo se mueve un compañero', () => {
  it('a pie no agrega nada (17 B, como la 0.178.0); auto, avión o barco suman un byte', () => {
    const p = { type: MsgType.beacon, lat: -34.6, lon: -58.4, alt: null, accuracy: 10, time: 1_800_000_000, battery: 80 } as const;
    expect(encodeBody(p).length).toBe(17);
    expect(encodeBody({ ...p, mode: 1 }).length).toBe(18);
    expect(roundTrip({ ...p, mode: 3 })).toEqual({ ...p, mode: 3 });
    expect(roundTrip(p)).toEqual(p);
    const bad = encodeBody({ ...p, mode: 1 });
    bad[17] = 9;
    expect(decodeBody(MsgType.beacon, bad)).toBeNull();
  });
});
