import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { alertUrl, epiWeek, infoDengueState, latestLevel, loadSedes, refreshInfoDengue, SENTINEL, type Sede } from '../src/vectors/infodengue.ts';

// Recortes de las respuestas reales de InfoDengue bajadas el 2026-12-03 (~/vikarg-fishing-work/vectores/muestras/).
const fx = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const POA_DENGUE = JSON.parse(fx('infodengue-poa-dengue.sample.json')) as Record<string, unknown>[];
const POA_CHIK = JSON.parse(fx('infodengue-poa-chik.sample.json')) as Record<string, unknown>[];
const NOW = new Date('2026-12-03T12:00:00Z');
const noSleep = async () => {};

test('semana epidemiológica: de domingo a sábado, la 1 tiene el 4 de enero', () => {
  // El dato real: la semana 202647 empieza el domingo 2026-11-22.
  assert.deepEqual(epiWeek(new Date('2026-11-22T12:00:00Z')), { year: 2026, week: 47 });
  assert.deepEqual(epiWeek(new Date('2026-11-28T12:00:00Z')), { year: 2026, week: 47 });
  assert.deepEqual(epiWeek(new Date('2026-01-04T12:00:00Z')), { year: 2026, week: 1 });
  // 2025 tuvo 53 semanas (la fuente devuelve 202553).
  assert.deepEqual(epiWeek(new Date('2026-01-02T12:00:00Z')), { year: 2025, week: 53 });
});

test('pedido: las últimas 6 semanas, también cruzando el año', () => {
  const u = new URL(alertUrl(SENTINEL, 'zika', NOW));
  assert.equal(u.searchParams.get('disease'), 'zika');
  assert.equal(u.searchParams.get('ew_start'), '42');
  assert.equal(u.searchParams.get('ew_end'), '48');
  const jan = new URL(alertUrl(SENTINEL, 'dengue', new Date('2027-01-10T12:00:00Z')));
  assert.deepEqual([jan.searchParams.get('ey_start'), jan.searchParams.get('ew_start'), jan.searchParams.get('ey_end'), jan.searchParams.get('ew_end')], ['2026', '48', '2027', '2']);
});

test('la semana más nueva de la respuesta real, con su nivel y la versión del modelo', () => {
  const l = latestLevel([...POA_DENGUE].reverse() as never)!;
  assert.equal(l.version, '2026-12-01');
  assert.equal(l.level.se, 202647);
  assert.equal(l.level.nivel, 1);
  assert.equal(l.level.weekStart, '2026-11-22');
  assert.equal(latestLevel([]), null);
});

test('las sedes del IBGE: 1.270 municipios de RS, SC, PR y MS, con el testigo', () => {
  const sedes = loadSedes();
  assert.equal(sedes.length, 1270);
  const poa = sedes.find((s) => s.c === SENTINEL)!;
  assert.equal(poa.n, 'Porto Alegre');
  assert.ok(poa.lat < -29 && poa.lat > -31);
});

const SEDES: Sede[] = [
  { c: SENTINEL, n: 'Porto Alegre', uf: 'RS', lat: -30.03, lon: -51.23 },
  { c: '4106902', n: 'Curitiba', uf: 'PR', lat: -25.41, lon: -49.27 },
  { c: '5002704', n: 'Campo Grande', uf: 'MS', lat: -20.47, lon: -54.62 },
];

/** Una fuente falsa: Porto Alegre con la respuesta real; Campo Grande con dengue en naranja; zika sin datos; `version` para el testigo. */
function fakeSource(version: string, opts: { failCity?: string } = {}) {
  const calls: string[] = [];
  const impl = (async (url: string) => {
    const u = new URL(url);
    const city = u.searchParams.get('geocode')!;
    const disease = u.searchParams.get('disease')!;
    calls.push(`${city}:${disease}`);
    if (city === opts.failCity) return new Response('', { status: 502 });
    if (disease === 'zika') return Response.json([]);
    const base = (disease === 'dengue' ? POA_DENGUE : POA_CHIK).map((r) => ({ ...r, versao_modelo: version }));
    if (city === '5002704' && disease === 'dengue') return Response.json(base.map((r) => ({ ...r, nivel: 3, casos_est: 41.6, p_inc100k: 4.567 })));
    return Response.json(base);
  }) as typeof fetch;
  return { impl, calls };
}

test('InfoDengue: corrida completa, solo los municipios con nivel 2 o más, y nada más si el testigo no cambió', async () => {
  const db = openDb(':memory:');
  const src = fakeSource('2026-12-01');
  const r = await refreshInfoDengue(db, { fetchImpl: src.impl, now: NOW, sleep: noSleep, sedes: SEDES });
  assert.equal(r.changed, true);
  assert.equal(src.calls.length, 3 + 9);
  const st = infoDengueState(db)!;
  assert.equal(st.total, 3);
  assert.equal(st.points.length, 1);
  const cg = st.points[0]!;
  assert.equal(cg.municipio, 'Campo Grande');
  assert.deepEqual(cg.levels.dengue, { nivel: 3, se: 202647, weekStart: '2026-11-22', casosEst: 42, inc100k: 4.6 });
  assert.equal(cg.levels.chikungunya!.nivel, 1);
  assert.equal(cg.levels.zika, undefined);

  // Misma versión del modelo: solo los 3 pedidos del testigo.
  const again = fakeSource('2026-12-01');
  const r2 = await refreshInfoDengue(db, { fetchImpl: again.impl, now: NOW, sleep: noSleep, sedes: SEDES });
  assert.equal(r2.changed, false);
  assert.equal(again.calls.length, 3);

  // Versión nueva: se baja todo de nuevo.
  const next = fakeSource('2026-12-08');
  assert.equal((await refreshInfoDengue(db, { fetchImpl: next.impl, now: NOW, sleep: noSleep, sedes: SEDES })).changed, true);
  assert.equal(next.calls.length, 12);
});

test('InfoDengue: una corrida con fallas guarda el avance, no publica y sigue donde quedó', async () => {
  const db = openDb(':memory:');
  const broken = fakeSource('2026-12-01', { failCity: '4106902' });
  await assert.rejects(refreshInfoDengue(db, { fetchImpl: broken.impl, now: NOW, sleep: noSleep, sedes: SEDES }), /incompleta/);
  assert.equal(infoDengueState(db), null);
  const ok = fakeSource('2026-12-01');
  const r = await refreshInfoDengue(db, { fetchImpl: ok.impl, now: NOW, sleep: noSleep, sedes: SEDES });
  assert.equal(r.changed, true);
  // Testigo (3) + solo las 3 enfermedades de Curitiba que habían fallado.
  assert.deepEqual(ok.calls.slice(3), ['4106902:dengue', '4106902:chikungunya', '4106902:zika']);
  // Demasiadas fallas: corta enseguida.
  const db2 = openDb(':memory:');
  const dead = fakeSource('2026-12-01', { failCity: '4106902' });
  await assert.rejects(refreshInfoDengue(db2, { fetchImpl: dead.impl, now: NOW, sleep: noSleep, sedes: SEDES, maxErrors: 1 }), /2 fallas/);
});

test('InfoDengue: si el testigo responde con un error de la API, no se baja nada', async () => {
  const db = openDb(':memory:');
  const impl = (async () => Response.json({ error_message: "The diseases available are: ['dengue', 'chikungunya', 'zika']" })) as typeof fetch;
  await assert.rejects(refreshInfoDengue(db, { fetchImpl: impl, now: NOW, sleep: noSleep, sedes: SEDES }), /respuesta inesperada/);
  assert.equal(infoDengueState(db), null);
});

// Recorte de la respuesta real de Mosqlimate (RS, dengue, semana del 2026-11-22), bajada el 2026-12-03 con la clave del proyecto.
const MOSQ = JSON.parse(fx('mosqlimate-rs-dengue.sample.json')) as { items: Record<string, unknown>[] };

test('Mosqlimate: un estado por pedido, la semana del testigo, y el respaldo de a un municipio si un estado falla', async () => {
  const db = openDb(':memory:');
  const calls: string[] = [];
  const keys: (string | null)[] = [];
  const base = fakeSource('2026-12-01');
  const impl = (async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    if (u.hostname !== 'api.mosqlimate.org') return base.impl(url);
    keys.push(new Headers(init?.headers).get('x-uid-key'));
    const uf = u.searchParams.get('uf')!;
    const disease = u.searchParams.get('disease')!;
    calls.push(`${uf}:${disease}:${u.searchParams.get('start')}:${u.searchParams.get('end')}:${u.searchParams.get('page')}`);
    if (uf === 'PR') return new Response('', { status: 503 });
    const row = MOSQ.items[0]!;
    const items = uf === 'RS' ? [{ ...row, municipio_geocodigo: 4314902, nivel: disease === 'dengue' ? 4 : 1 }] : [{ ...row, municipio_geocodigo: 5002704, nivel: 2 }];
    return Response.json({ items, pagination: { total_pages: 1 }, error: null });
  }) as typeof fetch;
  const r = await refreshInfoDengue(db, { fetchImpl: impl, now: NOW, sleep: noSleep, sedes: SEDES, mosqlimateKey: 'clave' });
  assert.equal(r.changed, true);
  assert.ok(keys.every((k) => k === 'clave'));
  // 3 estados × 3 enfermedades; zika con la semana del dengue (el testigo no tiene zika).
  assert.equal(calls.length, 9);
  assert.ok(calls.every((c) => c.includes(':2026-11-22:2026-11-22:1')), calls.join(' '));
  const pts = Object.fromEntries(r.state!.points.map((p) => [p.municipio, p]));
  assert.equal(pts['Porto Alegre']!.levels.dengue!.nivel, 4);
  assert.equal(pts['Porto Alegre']!.levels.dengue!.weekStart, '2026-11-22');
  assert.equal(pts['Campo Grande']!.levels.zika!.nivel, 2);
  // Paraná falló en Mosqlimate: Curitiba se pidió por la API sin clave (testigo 3 + Curitiba 3).
  assert.deepEqual(base.calls.slice(3), ['4106902:dengue', '4106902:chikungunya', '4106902:zika']);
});
