import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { openDb } from '../src/db.ts';
import { urgencyOf, type PushPayload, type PushSender, type PushSubscriptionJson } from '../src/push.ts';
import { bulletinUrl, parsePtwcAtom, parseWepa40, PTWC_ATOM, PtwcTracker, type TsunamiBulletin } from '../src/tsunami/ptwc.ts';
import { coastKm, runTsunamiWatch, threatFor } from '../src/tsunami/watch.ts';
import { saveTsunamiState } from '../src/tsunami/routes.ts';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';

// Respuestas reales del PTWC: el feed del 2026-11-30 (sismo de Chiapas, solo un aviso para Guam) y los cuatro mensajes
// del Pacífico del sismo de Panamá del 2026-10-09 (con amenaza de tsunami), bajados de tsunami.gov.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const panama = (n: number) => fixture(`ptwc-wepa40-panama-2026-10-09-${n}.sample.txt`);
const msg = (n: number) => parseWepa40(panama(n), '26282000', bulletinUrl('2026/10/09', '26282000', n))!;

class FakePush implements PushSender {
  publicKey = 'k';
  sent: PushPayload[] = [];
  async send(_s: PushSubscriptionJson, payload: PushPayload) {
    this.sent.push(payload);
    return true;
  }
}

const sub = JSON.stringify({ endpoint: 'https://push.example.com/x', keys: { p256dh: 'p', auth: 'a' } });
const now = new Date('2026-10-09T18:40:00Z');

function setup(places: [string, string, number, number][], hazards = 1) {
  const db = openDb(':memory:');
  db.prepare(
    `INSERT INTO devices (id, token_hash, subscription, timezone, notify_hour, language, hazards, created_at, updated_at) VALUES ('d', 'h', ?, 'America/Bogota', 9, 'es', ?, '', '')`,
  ).run(sub, hazards);
  for (const [id, label, lat, lon] of places) db.prepare(`INSERT INTO rain_places (device_id, place_id, label, lat, lon) VALUES ('d', ?, ?, ?, ?)`).run(id, label, lat, lon);
  return db;
}

describe('tsunami (PTWC)', () => {
  it('saca el número de evento del feed (aunque el último producto sea el de Guam)', () => {
    assert.deepEqual(parsePtwcAtom(fixture('ptwc-atom-chiapas-2026-11-30.sample.xml')), [{ date: '2026/11/30', eventId: '26334002' }]);
  });

  it('lee los países amenazados, el nivel, el sismo y las llegadas de cada mensaje', () => {
    const m1 = msg(1);
    assert.equal(m1.number, 1);
    assert.equal(new Date(m1.issuedAt).toISOString(), '2026-10-09T18:01:00.000Z');
    assert.equal(m1.final, false);
    assert.equal(m1.location, 'PANAMA');
    assert.deepEqual([m1.lat, m1.lon], [7.5, -80.8]);
    // «Olas peligrosas posibles en las próximas tres horas»: nueve países, sin altura todavía (el CAP nombraba solo a Colombia).
    assert.deepEqual(
      m1.threats.map((t) => t.country),
      ['PANAMA', 'COLOMBIA', 'COSTA RICA', 'ECUADOR', 'PERU', 'NICARAGUA', 'GUATEMALA', 'EL SALVADOR', 'MEXICO'],
    );
    assert.ok(m1.threats.every((t) => t.level === 1 && t.possible));

    // Pronóstico: Panamá de 1 a 3 m y Ecuador de 0,3 a 1 m; los de menos de 0,3 m (Chile, Perú…) no son amenaza.
    const m2 = msg(2);
    assert.deepEqual(m2.threats, [
      { country: 'PANAMA', level: 2 },
      { country: 'ECUADOR', level: 1 },
    ]);
    assert.equal(m2.magnitude, 7.6);
    assert.deepEqual(m2.etas.at(-1), { place: 'BALTRA ISLAND', region: 'ECUADOR', lat: -0.5, lon: -90.3, at: Date.UTC(2026, 9, 9, 20, 44) });

    // Último: «ya no hay amenaza».
    const m4 = msg(4);
    assert.equal(m4.final, true);
    assert.deepEqual(m4.threats, []);
  });

  it('sigue los mensajes del Pacífico de cada evento hasta el que todavía no existe', async () => {
    const atom = fixture('ptwc-atom-chiapas-2026-11-30.sample.xml').replaceAll('2026/11/30/26334002', '2026/10/09/26282000');
    let available = 2;
    const asked: string[] = [];
    const fake = (async (url: string) => {
      asked.push(url);
      if (url === PTWC_ATOM) return new Response(atom);
      const n = Number(/26282000\/(\d+)\/WEPA40/.exec(url)?.[1]);
      return n && n <= available ? new Response(panama(n)) : new Response('Forbidden', { status: 403 });
    }) as typeof fetch;
    const tracker = new PtwcTracker(fake);
    const t0 = Date.UTC(2026, 9, 9, 18, 35);
    let got = await tracker.tick(t0);
    assert.equal(got.length, 1);
    assert.equal(got[0]!.number, 2);
    available = 4;
    asked.length = 0;
    got = await tracker.tick(t0 + 5 * 60_000);
    assert.equal(got[0]!.number, 4);
    assert.equal(got[0]!.final, true);
    // No vuelve a pedir los que ya leyó.
    assert.ok(!asked.some((u) => u.includes('/1/WEPA40') || u.includes('/2/WEPA40')));
    // Pasado un día, se olvida del evento.
    assert.deepEqual(await tracker.tick(t0 + 25 * 3_600_000), []);
  });

  it('mide la distancia a la costa de cada país (solo el Pacífico de Colombia)', () => {
    assert.ok(coastKm('CHILE', { lat: -33.05, lon: -71.62 })! < 10); // Valparaíso
    assert.ok(coastKm('CHILE', { lat: -33.45, lon: -70.67 })! > 50); // Santiago
    assert.ok(coastKm('CHILE', { lat: -32.82, lon: -70.07 })! > 50); // la frontera con Argentina no es costa
    assert.ok(coastKm('COLOMBIA', { lat: 1.8, lon: -78.79 })! < 10); // Tumaco
    assert.ok(coastKm('COLOMBIA', { lat: 10.4, lon: -75.5 })! > 100); // Cartagena (Caribe)
    assert.equal(coastKm('PANAMA', { lat: 8.97, lon: -79.53 }), null); // sin costas cargadas
  });

  it('respeta «costas a menos de N km del epicentro»', () => {
    const b: TsunamiBulletin = { ...msg(2), lat: -20, lon: -71, threats: [{ country: 'CHILE', level: 2, withinKm: 300 }] };
    assert.equal(threatFor(b, { lat: -20.21, lon: -70.15 })?.level, 2); // Iquique
    assert.equal(threatFor(b, { lat: -33.05, lon: -71.62 }), null); // Valparaíso, a 1.400 km
  });

  it('avisa a los lugares cerca de la costa de un país amenazado, otra vez si sube el nivel, y cuando termina', async () => {
    const db = setup([
      ['w1', 'Tumaco', 1.8, -78.79],
      ['w2', 'Valparaíso', -33.05, -71.62],
      ['w3', 'Bogotá', 4.71, -74.07],
    ]);
    const push = new FakePush();
    await runTsunamiWatch(db, push, [msg(1)], now);
    assert.equal(push.sent.length, 1);
    assert.equal(urgencyOf(push.sent[0]!), 'high');
    assert.deepEqual(push.sent[0]!.tsunami, {
      placeId: 'w1',
      label: 'Tumaco',
      fixAt: null,
      country: 'COLOMBIA',
      level: 1,
      possible: true,
      eta: '2026-10-09T19:03:00.000Z',
      etaPlace: 'TUMACO',
      magnitude: 8,
      location: 'PANAMA',
      url: bulletinUrl('2026/10/09', '26282000', 1),
    });
    // Mismo evento, mismo nivel o menos (en el mensaje 2 Colombia queda por debajo de 0,3 m): no se repite.
    await runTsunamiWatch(db, push, [msg(1)], now);
    await runTsunamiWatch(db, push, [msg(2)], now);
    assert.equal(push.sent.length, 1);
    // Sube a 1-3 m: se vuelve a avisar.
    await runTsunamiWatch(db, push, [{ ...msg(2), threats: [{ country: 'COLOMBIA', level: 2 }] }], now);
    assert.equal(push.sent.length, 2);
    assert.equal(push.sent[1]!.tsunami!.level, 2);
    // Terminó: un aviso de «terminó», una sola vez.
    await runTsunamiWatch(db, push, [msg(4)], now);
    await runTsunamiWatch(db, push, [msg(4)], now);
    assert.equal(push.sent.length, 3);
    assert.equal(push.sent[2]!.tsunami!.ended, true);
    assert.equal(push.sent[2]!.tsunami!.placeId, 'w1');
  });

  it('no avisa tierra adentro, a quien apagó los peligros ni el final a quien no recibió nada', async () => {
    const push = new FakePush();
    await runTsunamiWatch(setup([['w3', 'Bogotá', 4.71, -74.07]]), push, [msg(1), msg(4)], now);
    await runTsunamiWatch(setup([['w1', 'Tumaco', 1.8, -78.79]], 0), push, [msg(1)], now);
    assert.equal(push.sent.length, 0);
  });

  it('nombra las reservas cerca de la costa amenazada', async () => {
    const db = setup([['w1', 'Tumaco', 1.8, -78.79]]);
    db.prepare(`INSERT INTO stock_places (device_id, place_id, label, lat, lon) VALUES ('d', 's1', 'Depósito', 1.81, -78.76)`).run();
    const push = new FakePush();
    await runTsunamiWatch(db, push, [msg(1)], now);
    assert.deepEqual(push.sent[0]!.tsunami!.stock, ['Depósito']);
  });

  it('GET /api/tsunami da el boletín vigente para el mapa, y nada cuando el PTWC lo da por terminado o tiene más de un día', async () => {
    const db = openDb(':memory:');
    const app = await buildApp(loadConfig({ DATA_DIR: ':memory:' }), db, new FakePush(), false);
    try {
      const get = async () => (await app.inject({ method: 'GET', url: '/api/tsunami' })).json() as { fetchedAt: string | null; bulletins: TsunamiBulletin[] };
      assert.deepEqual((await get()).bulletins, []);
      assert.equal((await get()).fetchedAt, null);
      // Mensaje 2 del sismo de Panamá con fecha de ahora (si no, ya tendría más de un día).
      const m2 = { ...msg(2), issuedAt: Date.now() - 3_600_000 };
      saveTsunamiState(db, [m2]);
      const live = await get();
      assert.equal(live.bulletins.length, 1);
      assert.deepEqual(live.bulletins[0]!.threats, [
        { country: 'PANAMA', level: 2 },
        { country: 'ECUADOR', level: 1 },
      ]);
      assert.ok(live.bulletins[0]!.etas.length > 0);
      assert.ok(live.fetchedAt);
      saveTsunamiState(db, [{ ...msg(4), issuedAt: Date.now() }]);
      assert.equal(msg(4).final, true);
      assert.deepEqual((await get()).bulletins, []);
      saveTsunamiState(db, [msg(2)]);
      assert.deepEqual((await get()).bulletins, []);
    } finally {
      await app.close();
    }
  });
});
