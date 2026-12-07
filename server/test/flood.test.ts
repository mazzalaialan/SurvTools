import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { openDb } from '../src/db.ts';
import { cellKey, parseClimate, parseForecasts, pickCell, returnLevels, searchGrid, type FloodDay } from '../src/flood/glofas.ts';
import { cellsFor, floodPlaces, outlook, pendingPoints, pointKey, resolvePoints, runFloodWatch } from '../src/flood/watch.ts';
import { urgencyOf, type PushPayload, type PushSender, type PushSubscriptionJson } from '../src/push.ts';
import { watchedPlaces } from '../src/rivers/watch.ts';

// Respuestas reales de Open-Meteo Flood del 2026-12-07: la grilla de 3 × 3 alrededor de la orilla del Paraná en Rosario y de un
// cerro de Mendoza sin río, la serie 2001-2025 de la celda del Paraná y el pronóstico de esa celda y de una del Iguazú.
const fx = (f: string) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8')) as unknown;
const gridRosario = fx('glofas-grid-rosario-2026-12-07.sample.json');
const gridCerro = fx('glofas-grid-cerro-2026-12-07.sample.json');
const climate = fx('glofas-climate-parana-rosario-2001-2025.sample.json');
const forecast = fx('glofas-forecast-parana-iguazu-2026-12-07.sample.json');
const PARANA = { lat: -33.024998, lon: -60.624992 };
const IGUAZU = { lat: -25.575, lon: -54.425 };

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
function setup(places: [string, string | null, number, number][], hazards = 1) {
  const db = openDb(':memory:');
  db.prepare(`INSERT INTO devices (id, token_hash, subscription, timezone, notify_hour, language, hazards, created_at, updated_at) VALUES ('d', 'h', ?, 'America/Argentina/Buenos_Aires', 9, 'es', ?, '', '')`).run(sub, hazards);
  for (const [id, label, lat, lon] of places) db.prepare(`INSERT INTO rain_places (device_id, place_id, label, lat, lon) VALUES ('d', ?, ?, ?, ?)`).run(id, label, lat, lon);
  return db;
}
const now = new Date('2026-12-07T12:00:00Z');

/** Un fetch falso que contesta según lo que se pide (la grilla, la serie o el pronóstico). */
function fakeFetch(calls: string[] = []): typeof fetch {
  return (async (url: string | URL) => {
    const u = new URL(String(url));
    calls.push(u.search);
    const body = u.searchParams.get('start_date') ? climate : u.searchParams.get('latitude')!.split(',').length === 9 ? (u.searchParams.get('latitude')!.startsWith('-32.7') ? gridCerro : gridRosario) : forecast;
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
}

/** El pronóstico real del Paraná con la mediana cambiada (mismo formato). */
function paranaWith(medians: number[]): Map<string, FloodDay[]> {
  const days = parseForecasts([PARANA, IGUAZU], forecast).get(cellKey(PARANA.lat, PARANA.lon))!;
  return new Map([[cellKey(PARANA.lat, PARANA.lon), days.map((d, i) => ({ ...d, median: medians[i] ?? d.median }))]]);
}

describe('crecida pronosticada (GloFAS por Open-Meteo Flood)', () => {
  it('la grilla de 3 × 3 va de a 0,05° alrededor del lugar', () => {
    const g = searchGrid(-32.95, -60.63);
    assert.equal(g.length, 9);
    assert.deepEqual(g[0], { lat: -33, lon: -60.68 });
    assert.deepEqual(g[8], { lat: -32.9, lon: -60.58 });
  });

  it('en Rosario elige la celda del Paraná (la de la orilla da casi 0) y en el cerro no hay río', () => {
    const c = pickCell(gridRosario)!;
    assert.equal(c.lat, PARANA.lat);
    assert.equal(c.lon, PARANA.lon);
    assert.ok(c.discharge > 20_000);
    assert.equal(pickCell(gridCerro), null);
  });

  it('umbrales de la serie real 2001-2025 del Paraná: 25 años y 2 < 5 < 20 años', () => {
    const r = parseClimate(climate)!;
    assert.equal(r.years, 25);
    assert.ok(r.mean > 10_000 && r.mean < 40_000, `media ${r.mean}`);
    assert.ok(r.q2 < r.q5 && r.q5 < r.q20);
    assert.ok(r.q5 > 35_000 && r.q5 < 60_000, `q5 ${r.q5}`);
  });

  it('sin años suficientes no hay umbrales', () => {
    const times = Array.from({ length: 365 * 3 }, (_, i) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10));
    assert.equal(returnLevels(times, times.map(() => 5)), null);
  });

  it('lee el pronóstico real de las dos celdas, en el orden pedido', () => {
    const m = parseForecasts([PARANA, IGUAZU], forecast);
    assert.equal(m.size, 2);
    const p = m.get(cellKey(PARANA.lat, PARANA.lon))!;
    assert.equal(p.length, 10);
    assert.equal(p[0]!.date, '2026-12-07');
    assert.equal(p[0]!.median, 29375.49);
    assert.ok(m.get(cellKey(IGUAZU.lat, IGUAZU.lon))![0]!.median > 1000);
  });

  it('nivel: 5 años, 20 años y calma por debajo de 2 años', () => {
    const t = { q2: 100, q5: 200, q20: 300 };
    const d = (m: number[]) => m.map((median, i) => ({ date: `2026-12-${String(7 + i).padStart(2, '0')}`, median, p75: null, max: null }));
    assert.deepEqual(outlook(d([50, 150, 90]), t), { level: 0, date: null, peak: 150, calm: false });
    assert.deepEqual(outlook(d([50, 210, 320, 250]), t), { level: 2, date: '2026-12-09', peak: 320, calm: false });
    assert.equal(outlook(d([50, 210]), t).date, '2026-12-08');
    assert.equal(outlook(d([50, 99]), t).calm, true);
  });

  it('resuelve los lugares de a dos, guarda la celda y no vuelve a pedir la serie de una celda conocida', async () => {
    const db = setup([['a', 'Rosario', -32.95, -60.63], ['b', 'Puerto', -32.951, -60.629], ['c', 'Cerro', -32.65, -70.01], ['d', 'Otro', -32.96, -60.64]]);
    const places = watchedPlaces(db, now, 86_400_000);
    const pend = pendingPoints(db, places, now);
    assert.deepEqual(pend.map((p) => p.key), ['-32.95,-60.63', '-32.65,-70.01', '-32.96,-60.64']); // «b» redondea igual que «a»
    const calls: string[] = [];
    assert.equal(await resolvePoints(db, pend, fakeFetch(calls), now), 2);
    assert.equal(calls.filter((c) => c.includes('start_date')).length, 1);
    assert.deepEqual(pendingPoints(db, places, now).map((p) => p.key), ['-32.96,-60.64']);
    calls.length = 0;
    await resolvePoints(db, pendingPoints(db, places, now), fakeFetch(calls), now);
    assert.equal(calls.filter((c) => c.includes('start_date')).length, 0); // misma celda del Paraná: reusa los umbrales
    assert.deepEqual(cellsFor(db, places), [PARANA]);
    assert.equal((db.prepare("SELECT cell_lat FROM flood_points WHERE point_key = '-32.65,-70.01'").get() as { cell_lat: number | null }).cell_lat, null);
    // Al año se vuelve a revisar.
    assert.equal(pendingPoints(db, places, new Date(now.getTime() + 366 * 86_400_000)).length, 3);
  });

  it('no mira los lugares con una estación oficial a menos de 5 km', () => {
    const db = setup([['a', 'Rosario', -32.95, -60.63], ['b', 'Lejos', -33.2, -60.63]]);
    const left = floodPlaces(watchedPlaces(db, now, 86_400_000), [{ lat: -32.94, lon: -60.63 }]);
    assert.deepEqual(left.map((p) => p.place_id), ['b']);
  });

  it('con el pronóstico real (Paraná normal) no avisa; con la de 5 años, avisa una vez; con la de 20, otra; al bajar, se borra', async () => {
    const db = setup([['a', 'Rosario', -32.95, -60.63]]);
    const places = watchedPlaces(db, now, 86_400_000);
    await resolvePoints(db, pendingPoints(db, places, now), fakeFetch(), now);
    const push = new FakePush();
    const real = parseForecasts([PARANA, IGUAZU], forecast);
    assert.deepEqual(await runFloodWatch(db, push, places, real, now), { sent: 0, removed: 0 });

    const t = parseClimate(climate)!;
    const rising = paranaWith([29_000, 32_000, t.q5 + 100, t.q5 + 500]);
    assert.equal((await runFloodWatch(db, push, places, rising, now)).sent, 1);
    const p = push.sent[0]!;
    assert.equal(p.type, 'flood');
    assert.equal(p.flood!.level, 1);
    assert.equal(p.flood!.date, '2026-12-09');
    assert.equal(p.flood!.today, 29_000);
    assert.equal(p.flood!.label, 'Rosario');
    assert.ok(p.flood!.distanceKm > 5 && p.flood!.distanceKm < 10);
    assert.equal(urgencyOf(p), 'normal');
    // Lo mismo no se repite.
    assert.equal((await runFloodWatch(db, push, places, rising, now)).sent, 0);
    // Sube a la de 20 años: otro aviso.
    assert.equal((await runFloodWatch(db, push, places, paranaWith([29_000, t.q20 + 10]), now)).sent, 1);
    assert.equal(push.sent[1]!.flood!.level, 2);
    // Baja de la de 2 años en todo el pronóstico: se borra lo avisado y la próxima crecida avisa de nuevo.
    await runFloodWatch(db, push, places, paranaWith(Array(10).fill(t.q2 - 1)), now);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM hazard_notices').get() as { n: number }).n, 0);
    assert.equal((await runFloodWatch(db, push, places, rising, now)).sent, 1);
  });

  it('con los peligros apagados no avisa, y si la suscripción ya no existe borra el dispositivo', async () => {
    const off = setup([['a', 'Rosario', -32.95, -60.63]], 0);
    assert.equal(watchedPlaces(off, now, 86_400_000).length, 0);
    const db = setup([['a', 'Rosario', -32.95, -60.63]]);
    const places = watchedPlaces(db, now, 86_400_000);
    await resolvePoints(db, pendingPoints(db, places, now), fakeFetch(), now);
    const push = new FakePush();
    push.ok = false;
    const t = parseClimate(climate)!;
    assert.deepEqual(await runFloodWatch(db, push, places, paranaWith([t.q5 + 1]), now), { sent: 0, removed: 1 });
    assert.equal(db.prepare("SELECT id FROM devices WHERE id = 'd'").get(), undefined);
  });

  it('la clave del lugar redondea a 0,01°', () => {
    assert.equal(pointKey(-32.954, -60.626), '-32.95,-60.63');
  });
});
