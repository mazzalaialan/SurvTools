import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { openDb } from '../src/db.ts';
import { urgencyOf, type PushPayload, type PushSender, type PushSubscriptionJson } from '../src/push.ts';
import { parseSpaceScales, runSpaceWeatherWatch, SPACE_REPEAT_MS, spaceNotices } from '../src/spaceweather/swpc.ts';

// Respuesta real del SWPC del 2026-12-06 (día tranquilo: todo en 0). Para la tormenta se cambian solo los valores, con el mismo formato.
const quiet = JSON.parse(readFileSync(new URL('./fixtures/swpc-scales-2026-12-06.sample.json', import.meta.url), 'utf8')) as Record<string, { G: { Scale: string | null }; R: { Scale: string | null } }>;
function storm(g: string, r: string, gTomorrow = '0') {
  const s = structuredClone(quiet);
  s['0']!.G.Scale = g;
  s['0']!.R.Scale = r;
  s['1']!.G.Scale = gTomorrow;
  return s;
}

class FakePush implements PushSender {
  publicKey = 'k';
  sent: PushPayload[] = [];
  ok = true;
  async send(_s: PushSubscriptionJson, payload: PushPayload) {
    this.sent.push(payload);
    return this.ok;
  }
}

const sub = JSON.stringify({ endpoint: 'https://push.example.com/x', keys: { p256dh: 'p', auth: 'a' } });
function setup(hazards = [1]) {
  const db = openDb(':memory:');
  hazards.forEach((h, i) =>
    db.prepare(`INSERT INTO devices (id, token_hash, subscription, timezone, notify_hour, language, hazards, created_at, updated_at) VALUES (?, ?, ?, 'America/Argentina/Buenos_Aires', 9, 'es', ?, '', '')`).run(`d${i}`, `h${i}`, sub, h),
  );
  return db;
}
const now = new Date('2026-12-06T03:00:00Z');

describe('tormentas solares (SWPC)', () => {
  it('lee la respuesta real: hoy todo en 0 y sin tormenta pronosticada', () => {
    const s = parseSpaceScales(quiet);
    assert.deepEqual(s.now, { g: 0, s: 0, r: 0 });
    assert.equal(s.gForecast, undefined);
    assert.equal(s.issuedAt, Date.parse('2026-12-06T02:47:00Z'));
    assert.deepEqual(spaceNotices(s), []);
  });

  it('rechaza un archivo sin lo observado', () => {
    assert.throws(() => parseSpaceScales({}));
  });

  it('avisa G3 y R3 en curso, y la pronosticada solo si supera a la actual', () => {
    assert.deepEqual(spaceNotices(parseSpaceScales(storm('3', '3', '4'))), [
      { kind: 'G', level: 3 },
      { kind: 'R', level: 3 },
      { kind: 'Gwatch', level: 4, date: '2026-12-06' },
    ]);
    assert.deepEqual(spaceNotices(parseSpaceScales(storm('2', '2', '3'))), [{ kind: 'Gwatch', level: 3, date: '2026-12-06' }]);
    assert.deepEqual(spaceNotices(parseSpaceScales(storm('3', '0', '3'))), [{ kind: 'G', level: 3 }]);
    assert.deepEqual(spaceNotices(parseSpaceScales(storm('2', '2', '2'))), []);
  });

  it('un aviso por dispositivo con los peligros prendidos; no repite el mismo nivel, sí si sube o pasan 48 h', async () => {
    const db = setup([1, 0]);
    const push = new FakePush();
    const g3 = parseSpaceScales(storm('3', '0'));
    assert.deepEqual(await runSpaceWeatherWatch(db, push, g3, now), { sent: 1, removed: 0 });
    assert.deepEqual(push.sent[0], { type: 'space', space: { kind: 'G', level: 3, url: 'https://www.swpc.noaa.gov/' } });
    assert.equal(urgencyOf(push.sent[0]!), 'normal');
    assert.equal((await runSpaceWeatherWatch(db, push, g3, new Date(now.getTime() + 3_600_000))).sent, 0);
    assert.equal((await runSpaceWeatherWatch(db, push, parseSpaceScales(storm('4', '0')), new Date(now.getTime() + 2 * 3_600_000))).sent, 1);
    assert.equal((await runSpaceWeatherWatch(db, push, g3, new Date(now.getTime() + 3 * 3_600_000))).sent, 0);
    assert.equal((await runSpaceWeatherWatch(db, push, g3, new Date(now.getTime() + 2 * 3_600_000 + SPACE_REPEAT_MS))).sent, 1);
  });

  it('borra el dispositivo cuya suscripción ya no existe', async () => {
    const db = setup([1]);
    const push = new FakePush();
    push.ok = false;
    assert.deepEqual(await runSpaceWeatherWatch(db, push, parseSpaceScales(storm('3', '3')), now), { sent: 0, removed: 1 });
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM devices').get() as { n: number }).n, 0);
  });
});
