import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb, type Db } from '../src/db.ts';
import { ith, parseFarmWeather, runFarmWatch, type FarmDay } from '../src/farm/watch.ts';
import type { PushPayload, PushSender, PushSubscriptionJson } from '../src/push.ts';

class FakePush implements PushSender {
  publicKey = 'k';
  sent: PushPayload[] = [];
  async send(_s: PushSubscriptionJson, payload: PushPayload) {
    this.sent.push(payload);
    return true;
  }
}

const subscription = { endpoint: 'https://push.example.com/abc', keys: { p256dh: 'p', auth: 'a' } };
const prefs = { timezone: 'America/Argentina/Buenos_Aires', notifyHour: 9, language: 'es' };
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

let db: Db;
let push: FakePush;
let app: FastifyInstance;

const corral = {
  id: 'pen-1',
  label: 'Gallinero',
  lat: -34.92,
  lon: -57.95,
  heat: [{ name: 'Gallina', threshold: 36 }],
  cold: [{ name: 'Conejo', threshold: 10 }],
  ith: [{ name: 'Vaca', threshold: 72 }],
};

describe('granja con la app cerrada', () => {
  beforeEach(async () => {
    db = openDb(':memory:');
    push = new FakePush();
    app = await buildApp(loadConfig({}), db, push, false);
  });

  it('ITH (Thom adaptada, UNL): 30 °C y 60 % da unos 80; 20 °C y 50 %, debajo de 72', () => {
    assert.ok(Math.abs(ith(30, 60) - 79.84) < 0.01);
    assert.ok(ith(20, 50) < 72);
    const days = parseFarmWeather({ daily: { time: ['2026-12-01'], temperature_2m_max: [31], temperature_2m_min: [18] }, hourly: { time: ['2026-12-01T10:00', '2026-12-01T15:00'], temperature_2m: [22, 30], relative_humidity_2m: [80, 60] } });
    assert.equal(days?.[0]?.max, 31);
    assert.ok(Math.abs((days?.[0]?.ith ?? 0) - ith(30, 60)) < 0.01);
  });

  it('avisa calor, frío e ITH de mañana una sola vez por día, después de la hora de aviso', async () => {
    const reg = (await app.inject({ method: 'POST', url: '/api/devices', payload: { subscription, ...prefs } })).json() as { deviceId: string; token: string };
    const put = await app.inject({ method: 'PUT', url: `/api/devices/${reg.deviceId}/farm`, headers: { authorization: `Bearer ${reg.token}` }, payload: { places: [corral] } });
    assert.equal(put.statusCode, 204);
    const now = new Date('2026-12-01T15:00:00Z'); // 12 h en Buenos Aires, después de las 9
    const tomorrow = addDays('2026-12-01', 1);
    const source = async (): Promise<FarmDay[]> => [{ date: tomorrow, max: 38, min: 4, ith: 80 }];
    const r1 = await runFarmWatch(db, push, source, now);
    assert.equal(r1.sent, 3);
    const kinds = push.sent.map((p) => p.garden?.kind).sort();
    assert.deepEqual(kinds, ['farmCold', 'farmHeat', 'farmIth']);
    const heat = push.sent.find((p) => p.garden?.kind === 'farmHeat')!.garden as { label: string; temp: number; species: string[] };
    assert.equal(heat.label, 'Gallinero');
    assert.equal(heat.temp, 38);
    assert.deepEqual(heat.species, ['Gallina']);
    // Misma fecha: no se repite.
    const r2 = await runFarmWatch(db, push, source, now);
    assert.equal(r2.sent, 0);
  });

  it('antes de la hora de aviso o sin pasar los límites, nada', async () => {
    const reg = (await app.inject({ method: 'POST', url: '/api/devices', payload: { subscription, ...prefs } })).json() as { deviceId: string; token: string };
    await app.inject({ method: 'PUT', url: `/api/devices/${reg.deviceId}/farm`, headers: { authorization: `Bearer ${reg.token}` }, payload: { places: [corral] } });
    const tomorrow = addDays('2026-12-01', 1);
    const mild = async (): Promise<FarmDay[]> => [{ date: tomorrow, max: 25, min: 15, ith: 65 }];
    assert.equal((await runFarmWatch(db, push, mild, new Date('2026-12-01T15:00:00Z'))).sent, 0);
    const hot = async (): Promise<FarmDay[]> => [{ date: tomorrow, max: 40, min: 15, ith: 85 }];
    assert.equal((await runFarmWatch(db, push, hot, new Date('2026-12-01T10:00:00Z'))).sent, 0); // 7 h en Buenos Aires
  });
});
