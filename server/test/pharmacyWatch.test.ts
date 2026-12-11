import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { historyIssues, monthIssues, packIssues, runDutyWatch, todayIssues } from '../src/pharmacy/watch.ts';
import type { MonthSource } from '../src/pharmacy/month.ts';
import type { TodaySource } from '../src/pharmacy/today.ts';

const src = (id: string, extra: Partial<MonthSource> = {}): MonthSource => ({ id, city: id.toUpperCase(), center: { lat: 0, lon: 0 }, radiusKm: 1, province: 'X', department: 'X', source: 'Colegio', page: '', ...extra });
const tsrc = (id: string): TodaySource => ({ id, city: id.toUpperCase(), center: { lat: 0, lon: 0 }, radiusKm: 1, department: 'X', source: 'Colegio', page: '', changeHour: 8, parse: () => ({ pharmacies: [] }) });
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'vikarg-watch-'));
  mkdirSync(join(d, 'pharmacy-month'));
  mkdirSync(join(d, 'pharmacy-today'));
  return d;
};
// 2026-12-11 a las 12 de Buenos Aires.
const NOW = new Date('2026-12-11T15:00:00Z');
const LATER = new Date('2026-12-12T03:00:00Z');

describe('vigilancia de las farmacias de turno', () => {
  it('calendario del mes: sin armar desde el 5, o sin actualizar más de 2 días de lo previsto', () => {
    const d = tmp();
    writeFileSync(join(d, 'pharmacy-month', 'al-dia-2026-12.json'), JSON.stringify({ fetchedAt: '2026-12-11T06:00:00Z' }));
    writeFileSync(join(d, 'pharmacy-month', 'viejo-2026-12.json'), JSON.stringify({ fetchedAt: '2026-12-07T06:00:00Z' }));
    writeFileSync(join(d, 'pharmacy-month', 'semanal-2026-12.json'), JSON.stringify({ fetchedAt: '2026-12-04T06:00:00Z' }));
    const sources = [src('al-dia'), src('viejo'), src('semanal', { refreshDays: 7 }), src('falta')];
    const r = monthIssues(d, NOW, { falta: 'HTTP 500' }, sources);
    assert.deepEqual(
      r.map((i) => i.id),
      ['month:viejo', 'month:falta'],
    );
    assert.match(r[1]!.reason, /no se armó.*HTTP 500/);
    // El 3 del mes todavía no se avisa que falta.
    assert.deepEqual(monthIssues(d, new Date('2026-12-03T15:00:00Z'), {}, [src('falta')]), []);
  });

  it('lista «solo hoy»: se avisa si no está ni la de hoy ni la de ayer', () => {
    const d = tmp();
    writeFileSync(join(d, 'pharmacy-today', 'ayer.json'), JSON.stringify({ validFrom: '2026-12-10' }));
    writeFileSync(join(d, 'pharmacy-today', 'vieja.json'), JSON.stringify({ validFrom: '2026-12-08' }));
    const r = todayIssues(d, NOW, {}, [tsrc('ayer'), tsrc('vieja'), tsrc('nunca')]);
    assert.deepEqual(r.map((i) => [i.id, i.reason]), [
      ['today:vieja', 'la última lista del día es del 08/12/2026.'],
      ['today:nunca', 'nunca se armó la lista del día.'],
    ]);
  });

  it('histórico sin lista del día (Morón, Merlo, Moreno): se avisa si no se guardó página en 2 días', () => {
    const d = tmp();
    mkdirSync(join(d, 'pharmacy-history', 'moron'), { recursive: true });
    writeFileSync(join(d, 'pharmacy-history', 'moron', '2026-12-10.html.gz'), '');
    mkdirSync(join(d, 'pharmacy-history', 'moreno'), { recursive: true });
    writeFileSync(join(d, 'pharmacy-history', 'moreno', '2026-12-06.html.gz'), '');
    const srcs = ['moron', 'moreno', 'merlo', 'la-plata'].map((id) => ({ id, name: `Colegio ${id}`, url: '', changeHour: 8 }));
    const r = historyIssues(d, NOW, { moreno: 'HTTP 500' }, srcs, new Set(['la-plata']));
    assert.deepEqual(r.map((i) => i.id), ['history:moreno', 'history:merlo']);
    assert.match(r[0]!.reason, /06\/12\/2026.*HTTP 500/);
  });

  it('calendarios de la app: los que vencen en menos de 21 días, salvo los que arma el servidor', () => {
    const pack = {
      schemes: [
        { id: 'rosario', city: 'Rosario', source: 'Colegio', validTo: '2026-12-31' },
        { id: 'tandil', city: 'Tandil', source: 'Colegio', validTo: '2027-03-31' },
        { id: 'zarate', city: 'Zárate', source: 'Colegio', validTo: '2026-12-20' },
        { id: 'vieja', city: 'Vieja', source: 'Colegio', validTo: '2026-11-30' },
      ],
    };
    const r = packIssues(pack, NOW, new Set(['zarate']));
    assert.deepEqual(r.map((i) => i.id), ['pack:rosario', 'pack:vieja']);
    assert.match(r[0]!.reason, /vence el 31\/12\/2026/);
    assert.match(r[1]!.reason, /venció el 30\/11\/2026/);
  });

  it('un correo cuando aparece algo nuevo o se arregla; sin cambios, ninguno', async () => {
    const d = tmp();
    const mails: { subject: string; text: string }[] = [];
    const notifier = { send: async (subject: string, text: string) => void mails.push({ subject, text }) };
    let pack = { schemes: [{ id: 'rosario', city: 'Rosario', source: 'Colegio', validTo: '2026-12-31' }] };
    const fetchImpl = (async () => new Response(JSON.stringify(pack))) as unknown as typeof fetch;
    // La primera vez que se ve, espera 12 horas (una fuente recién agregada todavía no corrió).
    assert.equal((await runDutyWatch(d, NOW, notifier, { packUrl: 'https://x/p.json', fetchImpl })).sent, false);
    const r1 = await runDutyWatch(d, LATER, notifier, { packUrl: 'https://x/p.json', fetchImpl });
    assert.equal(r1.sent, true);
    assert.equal(mails.length, 1);
    assert.match(mails[0]!.subject, /para revisar/);
    assert.match(mails[0]!.text, /Rosario \(Colegio\): el calendario de la app vence el 31\/12\/2026/);
    // Otra vuelta igual: no se repite.
    assert.equal((await runDutyWatch(d, LATER, notifier, { packUrl: 'https://x/p.json', fetchImpl })).sent, false);
    // Si el paquete no se puede leer, lo ya avisado sigue pendiente (no «se arregla»).
    const down = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
    assert.equal((await runDutyWatch(d, LATER, notifier, { packUrl: 'https://x/p.json', fetchImpl: down })).sent, false);
    // Renovado: aviso de que volvió a estar al día.
    pack = { schemes: [{ id: 'rosario', city: 'Rosario', source: 'Colegio', validTo: '2027-12-31' }] };
    await runDutyWatch(d, LATER, notifier, { packUrl: 'https://x/p.json', fetchImpl });
    assert.equal(mails.length, 2);
    assert.match(mails[1]!.text, /Volvieron a estar al día:\n- Rosario \(Colegio\)/);
    // (Las fuentes reales del mes y del día, sin archivos en esta carpeta, quedan pendientes: acá solo importa el paquete.)
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(d, 'pharmacy-watch.json'), 'utf8')).notified).filter((k) => k.startsWith('pack:')), []);
  });

  it('si el correo falla, se reintenta en la próxima vuelta', async () => {
    const d = tmp();
    let ok = false;
    const notifier = { send: async () => { if (!ok) throw new Error('SMTP'); } };
    const pack = { schemes: [{ id: 'rosario', city: 'Rosario', source: 'Colegio', validTo: '2026-12-31' }] };
    const fetchImpl = (async () => new Response(JSON.stringify(pack))) as unknown as typeof fetch;
    await runDutyWatch(d, NOW, notifier, { packUrl: 'u', fetchImpl });
    assert.equal((await runDutyWatch(d, LATER, notifier, { packUrl: 'u', fetchImpl })).sent, false);
    ok = true;
    assert.equal((await runDutyWatch(d, LATER, notifier, { packUrl: 'u', fetchImpl })).sent, true);
  });
});
