import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openDb } from '../src/db.ts';
import type { PushPayload, PushSender, PushSubscriptionJson } from '../src/push.ts';
import type { CyanoPoint } from '../src/cyano/pba.ts';
import { runCyanoWatch } from '../src/cyano/watch.ts';

class FakePush implements PushSender {
  publicKey = 'k';
  sent: PushPayload[] = [];
  async send(_s: PushSubscriptionJson, payload: PushPayload) {
    this.sent.push(payload);
    return true;
  }
}

const sub = JSON.stringify({ endpoint: 'https://push.example.com/x', keys: { p256dh: 'p', auth: 'a' } });
const now = new Date('2026-12-02T18:00:00Z');
// Laguna La Saladita (Avellaneda) y una casa en Quilmes a ~6 km; Chascomús, a más de 10 km.
const pt = (level: CyanoPoint['level'], date = '2026-11-26', punto = 'Laguna La Saladita', lat = -34.67242, lon = -58.34047): CyanoPoint => ({ municipio: 'Avellaneda', punto, lat, lon, level, text: 't', date });

function setup(hazards = 1) {
  const db = openDb(':memory:');
  db.prepare(`INSERT INTO devices (id, token_hash, subscription, timezone, notify_hour, language, hazards, created_at, updated_at) VALUES ('d', 'h', ?, 'America/Argentina/Buenos_Aires', 9, 'es', ?, '', '')`).run(sub, hazards);
  db.prepare(`INSERT INTO rain_places (device_id, place_id, label, lat, lon) VALUES ('d', 'w1', 'Casa', ?, ?)`).run(-34.72, -58.30);
  return db;
}

describe('aviso push de cianobacterias', () => {
  it('avisa una vez por episodio, otra si pasa a rojo, y de nuevo después de volver a verde', async () => {
    const db = setup();
    const push = new FakePush();
    assert.equal((await runCyanoWatch(db, push, { pba: [pt('NARANJA')] }, now)).sent, 1);
    const c = push.sent[0]!.cyano!;
    assert.equal(push.sent[0]!.type, 'cyano');
    assert.equal(c.level, 'orange');
    assert.equal(c.label, 'Casa');
    assert.ok(c.distanceKm > 3 && c.distanceKm < 10, String(c.distanceKm));
    // Al día siguiente, el mismo naranja: nada.
    assert.equal((await runCyanoWatch(db, push, { pba: [pt('NARANJA')] }, now)).sent, 0);
    // Pasa a rojo: avisa.
    assert.equal((await runCyanoWatch(db, push, { pba: [pt('ROJO')] }, now)).sent, 1);
    // Amarillo: termina el episodio sin avisar; el próximo naranja avisa otra vez.
    assert.equal((await runCyanoWatch(db, push, { pba: [pt('AMARILLO')] }, now)).sent, 0);
    assert.equal((await runCyanoWatch(db, push, { pba: [pt('NARANJA')] }, now)).sent, 1);
  });

  it('no avisa lejos, con dato viejo, sin avisos de peligro ni en amarillo', async () => {
    const push = new FakePush();
    assert.equal((await runCyanoWatch(setup(), push, { pba: [pt('ROJO', '2026-11-26', 'Laguna Vitel', -35.55, -58.1)] }, now)).sent, 0);
    assert.equal((await runCyanoWatch(setup(), push, { pba: [pt('ROJO', '2026-11-01')] }, now)).sent, 0);
    assert.equal((await runCyanoWatch(setup(0), push, { pba: [pt('ROJO')] }, now)).sent, 0);
    assert.equal((await runCyanoWatch(setup(), push, { pba: [pt('AMARILLO')] }, now)).sent, 0);
  });

  it('Montevideo: el mismo nombre de punto en otra fuente es otro episodio', async () => {
    const db = setup();
    const push = new FakePush();
    await runCyanoWatch(db, push, { pba: [pt('NARANJA')] }, now);
    assert.equal((await runCyanoWatch(db, push, { montevideo: [pt('NARANJA')] }, now)).sent, 1);
    assert.equal(push.sent[1]!.cyano!.source, 'montevideo');
  });
});
