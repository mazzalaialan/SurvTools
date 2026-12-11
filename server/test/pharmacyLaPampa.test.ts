import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { laPampaCalendar, laPampaEntry, laPampaGroups, laPampaMonth, laPampaTexts, loadLaPampa } from '../src/pharmacy/laPampa.ts';

const fx = (f: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));
const PAGE =
  '<a href="https://colfarlp.org.ar/wp-content/uploads/2026/12/12-Farmacias-de-Turno-Gral-Pico-DICIEMBRE-2026_QR.pdf">x</a><a href="https://colfarlp.org.ar/wp-content/uploads/2026/12/12-Farmacias-de-Turno-Santa-Rosa-DICIEMBRE-2026_QR.pdf">x</a>';

describe('farmacias de turno de La Pampa (Colegio, PDF del mes con grupos por letra)', () => {
  it('Santa Rosa: el calendario (la letra de cada día) y la leyenda de cada grupo', async () => {
    const t = await laPampaTexts(fx('colfarlp-santa-rosa-2026-12.pdf'));
    const cal = laPampaCalendar(t, 31);
    assert.deepEqual([cal.get(1), cal.get(2), cal.get(13), cal.get(31)], ['L', 'A', 'L', 'F']);
    const g = laPampaGroups(t, '2954');
    assert.deepEqual([...g.keys()].sort(), 'ABCDEFGHIJKL'.split(''));
    assert.deepEqual(g.get('A')![1], { name: 'Farmacia Bagliani', address: 'Av. Mitre 134', phone: '02954 417500' });
    const days = laPampaMonth(t, 'santa-rosa', '2026-12');
    assert.equal(Object.keys(days).length, 31);
    assert.deepEqual(days['2026-12-01']!.map((p) => p.name), ['Farmacia America', 'Farmacia Del Museo', 'Farmacia Leal', 'Farmacia Pasco']);
    assert.throws(() => laPampaMonth(t, 'general-pico', '2026-12'), /no es de general pico/);
    assert.throws(() => laPampaMonth(t, 'santa-rosa', '2027-01'), /no es de/);
  });

  it('General Pico: grupos de 3 a 5 farmacias; celular y «Cel. 15»', async () => {
    const t = await laPampaTexts(fx('colfarlp-general-pico-2026-12.pdf'));
    const days = laPampaMonth(t, 'general-pico', '2026-12');
    assert.deepEqual(days['2026-12-31']!.map((p) => p.name), ['Farmacia Los Cedros', 'Farmacia Suarez', 'Farmacia Villa Margarita']);
    assert.equal(days['2026-12-31']![0]!.phone, '2302 485320');
    assert.equal(laPampaEntry('SANCHEZ - Calle 20 N° 843 - Te: 331787 2302537823', '2302')!.address, 'Calle 20 843');
    assert.equal(laPampaEntry('FEDERAL - Calle 444 Nº123 | Cel. 15 215566', '2302')!.phone, '02302 15 215566');
    assert.equal(laPampaEntry('2302 583897', '2302'), null);
  });

  it('busca el PDF del mes y la ciudad en la página del Colegio; otro mes, null', async () => {
    const asked: string[] = [];
    const fetchImpl = (async (u: string) => {
      asked.push(u);
      return new Response(u.endsWith('.pdf') ? fx(u.includes('Santa-Rosa') ? 'colfarlp-santa-rosa-2026-12.pdf' : 'colfarlp-general-pico-2026-12.pdf') : PAGE);
    }) as unknown as typeof fetch;
    const r = (await loadLaPampa('general-pico', '2026-12', fetchImpl))!;
    assert.equal(r.changeHour, 8.5);
    assert.equal(Object.keys(r.days).length, 31);
    assert.match(asked[1]!, /Gral-Pico-DICIEMBRE-2026/);
    assert.equal(await loadLaPampa('santa-rosa', '2027-01', fetchImpl), null);
  });
});
