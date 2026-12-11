import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { collectDutyHistory, dutyDay, historyPath, type DutySource } from '../src/pharmacy/history.ts';

// 2026-12-10 a las 10:00 en Argentina (UTC−3).
const AT_10 = new Date('2026-12-10T13:00:00Z');
const PAGE = '<html>' + 'farmacia '.repeat(50) + '</html>';
const src = (over: Partial<DutySource> = {}): DutySource => ({ id: 'x', name: 'X', url: 'https://example.org/hoy', changeHour: 8.5, ...over });

describe('histórico de farmacias de turno', () => {
  it('la fecha es la local y se consulta una hora después del cambio de turno, hasta las 22', () => {
    assert.deepEqual(dutyDay(new Date('2026-12-10T11:00:00Z'), 8.5), { day: '2026-12-10', ready: false }); // 8:00
    assert.deepEqual(dutyDay(new Date('2026-12-10T12:31:00Z'), 8.5), { day: '2026-12-10', ready: true }); // 9:31
    assert.deepEqual(dutyDay(new Date('2026-12-11T01:30:00Z'), 8.5), { day: '2026-12-10', ready: false }); // 22:30
    // Neuquén actualiza a media mañana: se consulta desde las 12.
    assert.deepEqual(dutyDay(new Date('2026-12-10T12:31:00Z'), 8, 12), { day: '2026-12-10', ready: false }); // 9:31
    assert.deepEqual(dutyDay(new Date('2026-12-10T15:01:00Z'), 8, 12), { day: '2026-12-10', ready: true }); // 12:01
  });

  it('guarda la página una vez por día, comprimida, y con fecha el POST que la pide', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'duty-'));
    const calls: { url: string; body?: string }[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body as string | undefined });
      return new Response(PAGE);
    }) as unknown as typeof fetch;
    const sources = [src(), src({ id: 'post', body: (d) => `fecha=${d}` })];
    const attempts = new Map<string, number>();
    const r = await collectDutyHistory(dir, AT_10, attempts, fetchImpl, sources);
    assert.deepEqual(r.saved, ['x', 'post']);
    assert.equal(gunzipSync(readFileSync(historyPath(dir, 'x', '2026-12-10'))).toString(), PAGE);
    assert.equal(calls[1]!.body, 'fecha=2026-12-10');
    const again = await collectDutyHistory(dir, new Date(AT_10.getTime() + 3_600_000), attempts, fetchImpl, sources);
    assert.deepEqual(again.saved, []);
    assert.equal(calls.length, 2, 'ya estaba guardada: no se vuelve a consultar');
  });

  it('una fuente que falla no frena a las otras y se reintenta recién a las 3 horas', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'duty-'));
    let n = 0;
    const fetchImpl = (async (url: string) => {
      n++;
      return url.includes('mal') ? new Response('error', { status: 500 }) : new Response(PAGE);
    }) as unknown as typeof fetch;
    const sources = [src({ id: 'mal', url: 'https://example.org/mal' }), src({ id: 'bien' })];
    const attempts = new Map<string, number>();
    const r = await collectDutyHistory(dir, AT_10, attempts, fetchImpl, sources);
    assert.deepEqual(r.saved, ['bien']);
    assert.deepEqual(r.failed, [{ id: 'mal', error: 'HTTP 500' }]);
    await collectDutyHistory(dir, new Date(AT_10.getTime() + 3_600_000), attempts, fetchImpl, sources);
    assert.equal(n, 2, 'a la hora no se reintenta');
    await collectDutyHistory(dir, new Date(AT_10.getTime() + 3 * 3_600_000), attempts, fetchImpl, sources);
    assert.equal(n, 3, 'a las 3 horas, sí');
  });

  it('una respuesta casi vacía no se guarda', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'duty-'));
    const fetchImpl = (async () => new Response('ok')) as unknown as typeof fetch;
    const r = await collectDutyHistory(dir, AT_10, new Map(), fetchImpl, [src()]);
    assert.equal(r.saved.length, 0);
    assert.match(r.failed[0]!.error, /bytes/);
  });
});
