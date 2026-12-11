import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectMonths, currentMonths, MONTH_SOURCES, monthsToFetch, parseRioNegro } from '../src/pharmacy/month.ts';
import type { GeocodeFn } from '../src/pharmacy/today.ts';

// Turnero de Viedma de diciembre de 2026, bajado el 2026-12-11.
const VIEDMA = readFileSync(new URL('./fixtures/colfarrn-viedma-2026-12.sample.html', import.meta.url), 'utf8');

describe('farmacias de turno: calendarios del mes', () => {
  it('Río Negro: las farmacias de cada día con su dirección, y el horario', () => {
    const { changeHour, days } = parseRioNegro(VIEDMA, '2026-12');
    assert.equal(changeHour, 8.5);
    assert.equal(Object.keys(days).length, 31);
    assert.deepEqual(days['2026-12-11'], [{ name: 'Farmacia Farma Sur', address: 'San Martin y Moreno' }]);
    assert.deepEqual(
      days['2026-12-25']!.map((p) => p.name),
      ['Farmacia Nueva Pasteur', 'Farmacia America Sucursal 2'],
    );
    // «America» trae coordenadas en lugar de la dirección.
    const am = days['2026-12-08']![0]!;
    assert.equal(am.lat, -40.8162804635699);
    // Bariloche escribe «Turno de 9.00 hs a 9.00 hs».
    assert.equal(parseRioNegro('<p>Turno de 9.00 hs a 9.00 hs del dia siguiente</p>', '2026-12').changeHour, 9);
    assert.equal(parseRioNegro('<p>Turno de 8am a 8am del día siguiente</p>', '2026-12').changeHour, 8);
  });

  it('baja el mes una vez por día, ubica lo que falta y lo sirve con la forma de la app', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'month-'));
    const viedma = MONTH_SOURCES.filter((s) => s.id === 'rio-negro-viedma');
    let fetched = 0;
    const fetchImpl = (async () => {
      fetched++;
      return new Response(VIEDMA);
    }) as unknown as typeof fetch;
    const asked: string[] = [];
    const geocode: GeocodeFn = async (items) => {
      asked.push(...items.map((i) => `${i.localidad}|${i.address}`));
      return items.map(() => ({ lat: -40.81, lon: -62.99 }));
    };
    const at = new Date('2026-12-11T15:00:00Z');
    const r = await collectMonths(dir, at, fetchImpl, geocode, viedma);
    assert.deepEqual(r.saved, ['rio-negro-viedma-2026-12']);
    assert.ok(asked.length > 10 && asked.every((a) => a.startsWith('62007090|')));
    const [s] = currentMonths(dir, at);
    assert.equal(s!.id, 'month-rio-negro-viedma-2026-12');
    assert.equal(s!.today, false);
    assert.equal(s!.validFrom, '2026-12-01');
    assert.equal(s!.validTo, '2026-12-31');
    assert.equal(s!.changeHour, 8.5);
    // Krenz el 2, el 10 y el 31: el mismo turno.
    assert.equal(s!.days['2026-12-02'], s!.days['2026-12-10']);
    assert.equal(s!.turns[s!.days['2026-12-11']! - 1]![0]!.lat, -40.81);
    // La misma tarde no se vuelve a bajar.
    await collectMonths(dir, new Date('2026-12-11T20:00:00Z'), fetchImpl, geocode, viedma);
    assert.equal(fetched, 1);
    // Pasado el mes ya no se sirve.
    assert.deepEqual(currentMonths(dir, new Date('2027-01-02T15:00:00Z')), []);
  });

  it('desde el 20 también se baja el mes siguiente', () => {
    assert.deepEqual(monthsToFetch(new Date('2026-12-11T15:00:00Z')), ['2026-12']);
    assert.deepEqual(monthsToFetch(new Date('2026-12-21T15:00:00Z')), ['2026-12', '2027-01']);
  });
});
