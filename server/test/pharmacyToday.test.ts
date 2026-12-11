import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { historyPath } from '../src/pharmacy/history.ts';
import { currentToday, dutyDateAt, georefAddress, parseBerazategui, parseGualeguaychu, parseJujuy, parseLaPlata, parseMarDelPlata, prepareToday, TODAY_SOURCES, type GeocodeFn } from '../src/pharmacy/today.ts';

// Páginas reales bajadas el 2026-12-10 a la noche (Mar del Plata ya mostraba el turno del 11).
const fixture = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const LP = fixture('colfarmalp-turnos-2026-12-10.sample.html');
const MDP = fixture('colfarmamdp-buscaturno-2026-12-11.sample.html');
const BERA = fixture('berazategui-farmacias-2026-12-10.sample.html');
// San Salvador de Jujuy, bajada el 2026-12-11 a la 1 (sin scripts ni estilos).
const JUJ = fixture('turnosjujuy-san-salvador-2026-12-11.sample.html');

describe('farmacias de turno «solo hoy»', () => {
  it('La Plata: nombre, dirección, teléfono y las coordenadas del enlace al mapa', () => {
    const { pharmacies } = parseLaPlata(LP);
    assert.ok(pharmacies.length >= 15, `${pharmacies.length}`);
    const f = pharmacies.find((p) => p.name === 'Farmacia Fernandez Ibarra');
    assert.deepEqual(f, { name: 'Farmacia Fernandez Ibarra', address: '520 e/209 y 210', phone: '4916023', lat: -34.98673, lon: -58.08866 });
    assert.ok(pharmacies.every((p) => p.lat != null && p.lon != null));
  });

  it('Mar del Plata: la fecha del título y la tabla', () => {
    const { date, pharmacies } = parseMarDelPlata(MDP);
    assert.equal(date, '2026-12-11');
    assert.ok(pharmacies.length >= 8, `${pharmacies.length}`);
    assert.deepEqual(pharmacies[1], { name: 'Farmacia Aranda', address: 'Av Libertad 5579', phone: '223-695-2731' });
  });

  it('Berazategui: tarjetas con dirección y teléfono', () => {
    const { pharmacies } = parseBerazategui(BERA);
    assert.ok(pharmacies.length >= 3, `${pharmacies.length}`);
    assert.deepEqual(pharmacies[0], { name: 'Farmacia Pérez', address: 'Cno. Gral. Belgrano 4228', phone: '1160671090' });
  });

  it('Jujuy: la fecha, las de turno con coordenadas y las permanentes aparte', () => {
    const { date, pharmacies, allDay } = parseJujuy(JUJ);
    assert.equal(date, '2026-12-11');
    assert.deepEqual(pharmacies, [
      { name: 'Farmacia Del Sol', address: 'Av. Presidente Perón 880', phone: '0383-4224334', lat: -24.20378, lon: -65.29562 },
      { name: 'Nueva Farmacia Gorriti', address: 'Av. Vespucio 2314 Esq. Frias', phone: '0388-4253651', lat: -24.20757, lon: -65.27285 },
    ]);
    assert.equal(allDay.length, 2);
    assert.ok(allDay.every((p) => p.lat != null && p.lon != null));
    assert.ok(allDay.some((p) => /Belgrano 1002/.test(p.address)));
  });

  it('Jujuy: la lista armada lleva las permanentes en allDay, sin pedir ubicación', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'today-'));
    mkdirSync(join(dir, 'pharmacy-history', 'jujuy-san-salvador-de-jujuy'), { recursive: true });
    writeFileSync(historyPath(dir, 'jujuy-san-salvador-de-jujuy', '2026-12-11'), gzipSync(Buffer.from(JUJ)));
    const geocode: GeocodeFn = async () => assert.fail('no hace falta Georef');
    const at = new Date('2026-12-11T15:00:00Z');
    assert.deepEqual(await prepareToday(dir, at, geocode), ['jujuy-san-salvador-de-jujuy']);
    const s = currentToday(dir, at).find((x) => x.id === 'today-jujuy-san-salvador-de-jujuy')!;
    assert.equal(s.turns[0]!.length, 2);
    assert.equal(s.allDay.length, 2);
    assert.equal(s.changeHour, 8);
    assert.equal(s.source, 'Colegio Farmacéutico de Jujuy');
  });

  it('Gualeguaychú (el bloque «Hoy», con la característica)', () => {
    const gu = parseGualeguaychu(fixture('gualeguaychu-farmacias-2026-12-11.sample.html'));
    assert.deepEqual(gu.pharmacies, [
      { name: 'Farmacia Sabín', address: 'Urquiza 1205', phone: '03446 425759' },
      { name: 'Farmacia Catedral', address: 'Urquiza 511', phone: '03446 423030' },
    ]);
  });

  it('antes del cambio de turno sigue el día anterior', () => {
    assert.equal(dutyDateAt(new Date('2026-12-11T11:00:00Z'), 8.5), '2026-12-10'); // 8:00
    assert.equal(dutyDateAt(new Date('2026-12-11T11:31:00Z'), 8.5), '2026-12-11'); // 8:31
  });

  it('arma la lista del día con la forma de la app, ubica lo que falta y no sirve una lista vieja', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'today-'));
    const save = (id: string, day: string, html: string) => {
      mkdirSync(join(dir, 'pharmacy-history', id), { recursive: true });
      writeFileSync(historyPath(dir, id, day), gzipSync(Buffer.from(html)));
    };
    save('la-plata', '2026-12-10', LP);
    save('berazategui', '2026-12-10', BERA);
    // La página de Mar del Plata dice 11/12: guardada como del 10, no se usa.
    save('mar-del-plata', '2026-12-10', MDP);
    const asked: string[] = [];
    const geocode: GeocodeFn = async (items) => {
      asked.push(...items.map((i) => `${i.department}|${i.address}`));
      return items.map((_, i) => (i === 0 ? { lat: -34.7651, lon: -58.2128 } : null));
    };
    const at = new Date('2026-12-10T15:00:00Z'); // 12:00
    assert.deepEqual((await prepareToday(dir, at, geocode)).sort(), ['berazategui', 'la-plata']);
    // La Plata trae coordenadas: solo se pide Berazategui.
    assert.ok(asked.length > 0 && asked.every((a) => a.startsWith('Berazategui|')));
    const list = currentToday(dir, at);
    const bera = list.find((s) => s.id === 'today-berazategui')!;
    assert.equal(bera.today, true);
    assert.deepEqual(bera.days, { '2026-12-10': 1 });
    assert.equal(bera.validFrom, '2026-12-10');
    assert.equal(bera.turns[0]![0]!.lat, -34.7651);
    assert.equal(bera.turns[0]![1]!.lat, undefined);
    // Una segunda pasada no vuelve a armar ni a pedir.
    asked.length = 0;
    assert.deepEqual(await prepareToday(dir, at, geocode), []);
    assert.equal(asked.length, 0);
    // Al otro día, después del cambio de turno, la de ayer ya no se sirve.
    assert.deepEqual(currentToday(dir, new Date('2026-12-11T12:00:00Z')), []);
    assert.equal(TODAY_SOURCES.length, 4 + 16);
  });
});

describe('georefAddress (lo que se manda a Georef)', () => {
  it('deja la esquina cuando Georef no tiene la numeración del pueblo', () => {
    assert.equal(georefAddress('Av. Mitre Nº 134'), 'Av. Mitre 134');
    assert.equal(georefAddress('Sarmiento 57 Entre 25 de Mayo y San Martín'), 'Sarmiento y 25 de Mayo');
    assert.equal(georefAddress('Av. Deggen e/ Salta y Fdo Anaquin'), 'Av. Deggen y Salta');
    assert.equal(georefAddress('San Martín - esq. Rivadavia'), 'San Martín y Rivadavia');
    assert.equal(georefAddress('Av. 2 de Abril 491 y Calle Italo Camera'), 'Av. 2 de Abril y Italo Camera');
    assert.equal(georefAddress('9 de Julio s/n Entre N. Kirchner y Fontana'), '9 de Julio y N. Kirchner');
    assert.equal(georefAddress('12 de Octubre y Alberdi'), '12 de Octubre y Alberdi');
    assert.equal(georefAddress('Calle 20 843'), 'Calle 20 843');
  });
});
