import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { openDb } from '../src/db.ts';
import { airKey, airOutlook, airPoints, fetchAir, parseAir, runAirWatch, type AirHour } from '../src/airquality/watch.ts';
import { urgencyOf, type PushPayload, type PushSender, type PushSubscriptionJson } from '../src/push.ts';
import { watchedPlaces } from '../src/rivers/watch.ts';

// Respuestas reales de Open-Meteo Air Quality: Santiago y Buenos Aires el 2026-12-07 (aire limpio) y Viña del Mar del 3 al 6 de
// febrero de 2024, con el humo del incendio del día 4 (promedio diario de 105 µg/m³).
const fx = (f: string) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8')) as unknown;
const clean = fx('openmeteo-air-santiago-bsas-2026-12-07.sample.json');
const fire = fx('openmeteo-air-vina-incendio-2024-02-03.sample.json');
const VINA = { lat: -33, lon: -71.6 };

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
function setup(places: [string, string | null, number, number][]) {
  const db = openDb(':memory:');
  db.prepare(`INSERT INTO devices (id, token_hash, subscription, timezone, notify_hour, language, hazards, created_at, updated_at) VALUES ('d', 'h', ?, 'America/Santiago', 9, 'es', 1, '', '')`).run(sub);
  for (const [id, label, lat, lon] of places) db.prepare(`INSERT INTO rain_places (device_id, place_id, label, lat, lon) VALUES ('d', ?, ?, ?, ?)`).run(id, label, lat, lon);
  return db;
}
const fireStart = new Date('2024-02-03T00:00:00Z');
const scaled = (k: number): Map<string, AirHour[]> => new Map([...parseAir([VINA], fire)].map(([key, h]) => [key, h.map((x) => ({ ...x, pm25: x.pm25 * k }))]));

describe('calidad del aire y humo (CAMS por Open-Meteo)', () => {
  it('lee la respuesta real de dos puntos y hoy no hay nada que avisar', () => {
    const m = parseAir([{ lat: -33.4, lon: -70.7 }, { lat: -34.6, lon: -58.4 }], clean);
    assert.equal(m.size, 2);
    const s = m.get('-33.4,-70.7')!;
    assert.equal(s.length, 96);
    assert.equal(s[0]!.t, Date.parse('2026-12-07T00:00:00Z'));
    const o = airOutlook(s, Date.parse('2026-12-07T00:00:00Z'));
    assert.equal(o.level, 0);
    assert.equal(o.calm, true);
  });

  it('el humo del incendio de Viña del Mar (2024-02-04) da aire insalubre y no es polvo', () => {
    const o = airOutlook(parseAir([VINA], fire).get(airKey(VINA.lat, VINA.lon))!, fireStart.getTime());
    assert.equal(o.level, 1);
    assert.ok(o.peak > 100 && o.peak < 125.5, `pico ${o.peak}`);
    assert.equal(o.dust, false);
    assert.ok(o.from! >= Date.parse('2024-02-03T12:00:00Z') && o.from! < Date.parse('2024-02-04T12:00:00Z'));
  });

  it('las horas pasadas no cuentan', () => {
    const o = airOutlook(parseAir([VINA], fire).get(airKey(VINA.lat, VINA.lon))!, Date.parse('2024-02-05T23:00:00Z'));
    assert.equal(o.level, 0);
  });

  it('polvo: más de la mitad del PM10', () => {
    const h = Array.from({ length: 24 }, (_, i) => ({ t: i * 3_600_000, pm25: 60, pm10: 200, dust: 150 }));
    assert.deepEqual({ ...airOutlook(h, 0), from: 0 }, { level: 1, peak: 60, from: 0, dust: true, calm: false });
  });

  it('agrupa los lugares de a 0,1° y pide de a 50', async () => {
    assert.deepEqual(airPoints([{ lat: -33.02, lon: -71.58 }, { lat: -33.04, lon: -71.61 }, { lat: -34.6, lon: -58.38 }]), [{ lat: -33, lon: -71.6 }, { lat: -34.6, lon: -58.4 }]);
    const calls: string[] = [];
    const pts = Array.from({ length: 60 }, (_, i) => ({ lat: -30 - i / 10, lon: -60 }));
    await fetchAir(pts, (async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify([]), { status: 200 });
    }) as unknown as typeof fetch);
    assert.equal(calls.length, 2);
    assert.ok(calls[0]!.includes('hourly=pm2_5%2Cpm10%2Cdust'));
  });

  it('avisa una vez por episodio, otra si empeora, y de nuevo después de que el aire se limpia', async () => {
    const db = setup([['a', 'Viña', -33.02, -71.58], ['b', 'Lejos', -40, -70]]);
    const places = watchedPlaces(db, fireStart, 86_400_000);
    const push = new FakePush();
    assert.equal((await runAirWatch(db, push, places, scaled(1), fireStart)).sent, 1);
    const p = push.sent[0]!;
    assert.equal(p.type, 'air');
    assert.equal(p.air!.level, 1);
    assert.equal(p.air!.label, 'Viña');
    assert.equal(p.air!.dust, undefined);
    assert.equal(urgencyOf(p), 'normal');
    assert.equal((await runAirWatch(db, push, places, scaled(1), fireStart)).sent, 0);
    assert.equal((await runAirWatch(db, push, places, scaled(1.5), fireStart)).sent, 1);
    assert.equal(push.sent[1]!.air!.level, 2);
    await runAirWatch(db, push, places, scaled(0.1), fireStart);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM hazard_notices').get() as { n: number }).n, 0);
    assert.equal((await runAirWatch(db, push, places, scaled(1), fireStart)).sent, 1);
  });

  it('si la suscripción ya no existe borra el dispositivo', async () => {
    const db = setup([['a', 'Viña', -33.02, -71.58]]);
    const push = new FakePush();
    push.ok = false;
    assert.deepEqual(await runAirWatch(db, push, watchedPlaces(db, fireStart, 86_400_000), scaled(1), fireStart), { sent: 0, removed: 1 });
  });
});
