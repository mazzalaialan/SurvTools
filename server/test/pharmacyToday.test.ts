import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { historyPath } from '../src/pharmacy/history.ts';
import { currentToday, dutyDateAt, parseBerazategui, parseLaPlata, parseMarDelPlata, prepareToday, TODAY_SOURCES, type GeocodeFn } from '../src/pharmacy/today.ts';

// Páginas reales bajadas el 2026-12-10 a la noche (Mar del Plata ya mostraba el turno del 11).
const fixture = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const LP = fixture('colfarmalp-turnos-2026-12-10.sample.html');
const MDP = fixture('colfarmamdp-buscaturno-2026-12-11.sample.html');
const BERA = fixture('berazategui-farmacias-2026-12-10.sample.html');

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
    assert.equal(TODAY_SOURCES.length, 3);
  });
});
