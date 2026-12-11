import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dateDays, lev } from '../src/pharmacy/ocr.ts';
import { loadZarate, matchName, parseZarateCard, parseZarateDirectory, pickAddress } from '../src/pharmacy/zarate.ts';

const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url));
// Lo que leyó Tesseract en los carteles de diciembre de 2026 (las pruebas no necesitan Tesseract).
const CARDS = JSON.parse(fx('colfarmazarate-cards-2026-12.json').toString('utf8')) as Record<'zarate' | 'lima', { day: number; weekday: number; pharmacies: { name: string; address: string }[] }[]>;
const fetchDir = (async (u: string) => (u.endsWith('.js') ? new Response(fx('colfarmazarate-index.js')) : new Response(new Uint8Array([1])))) as unknown as typeof fetch;

describe('farmacias de turno: carteles en imagen (OCR)', () => {
  it('fechas de una seguidilla de días: el 30 del principio es del mes anterior y al bajar el número pasa al siguiente', () => {
    const m = dateDays([{ day: 30 }, { day: 1 }, { day: 2 }, { day: 31 }, { day: 1 }], '2026-12');
    assert.deepEqual([...m.keys()], ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-31', '2027-01-01']);
    assert.equal(lev('gallati', 'galatti'), 2);
  });

  it('Zárate: una tarjeta («LUNES 07», nombre y dirección de a pares) y el directorio corrige nombre y dirección', () => {
    const c = parseZarateCard(['LUNES 07', 'GALATTI', 'Justa Lima 701', 'SIMINI', 'Av. Antartida 2001'])!;
    assert.equal(c.day, 7);
    assert.equal(c.weekday, 1);
    assert.deepEqual(c.pharmacies.map((p) => p.name), ['GALATTI', 'SIMINI']);
    const dir = parseZarateDirectory(fx('colfarmazarate-index.js').toString('utf8'));
    assert.ok(dir.zarate.size > 20 && dir.lima.size >= 4);
    assert.equal(matchName('GALLATI', dir.zarate), 'Galatti');
    assert.equal(pickAddress('Eálix Panola 299', 'Félix Pagola 899'), 'Félix Pagola 899');
    assert.equal(pickAddress('Otra Calle 12', 'Félix Pagola 899'), 'Otra Calle 12');
  });

  it('Zárate y Lima: el mes entero del OCR de diciembre, con teléfono del directorio; un día salteado no se arma', async () => {
    const z = (await loadZarate('zarate', '2026-12', fetchDir, async () => CARDS.zarate))!;
    assert.equal(z.changeHour, 8.5);
    assert.equal(Object.keys(z.days).length, 31);
    assert.ok(Object.keys(z.days).every((d) => d.startsWith('2026-12-')));
    assert.deepEqual(z.days['2026-12-11']!.map((p) => p.name), ['Farmacia Odriozola', 'Farmacia Lopez', 'Farmacia Pérez Ponsa']);
    assert.ok(Object.values(z.days).flat().every((p) => p.address && p.phone));
    const l = (await loadZarate('lima', '2026-12', fetchDir, async () => CARDS.lima))!;
    assert.deepEqual(l.days['2026-12-11'], [{ name: 'Farmacia Fabio', address: 'Calle 7 N° 324', phone: '03487-482311' }]);
    // Sin la tarjeta del 10: falta un día.
    await assert.rejects(loadZarate('zarate', '2026-12', fetchDir, async () => CARDS.zarate.filter((c) => c.day !== 10)), /falta un día/);
    // Un nombre mal leído una sola vez: no se arma.
    const bad = CARDS.zarate.map((c) => (c.day === 15 ? { ...c, pharmacies: [{ name: 'XQZW', address: '' }, ...c.pharmacies.slice(1)] } : c));
    await assert.rejects(loadZarate('zarate', '2026-12', fetchDir, async () => bad), /no están en el directorio/);
    // Pedido como enero (desde el 20 se pide también el mes siguiente): los días de la semana no coinciden, no es de enero.
    assert.equal(await loadZarate('zarate', '2027-01', fetchDir, async () => CARDS.zarate), null);
    assert.equal(await loadZarate('lima', '2026-11', fetchDir, async () => CARDS.lima), null);
  });
});
