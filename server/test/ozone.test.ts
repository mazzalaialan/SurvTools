import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db.ts';
import {
  createOzoneStore,
  holeAreaMkm2,
  polarImage,
  polarLeads,
  polarMinimum,
  polarValueAt,
  polarXY,
  refreshPolar,
  setPolarData,
  imageBounds,
  loadCachedCams,
  leadsFor,
  ozoneColor,
  parseCams,
  pointDays,
  refreshCams,
  renderOzoneDay,
  runCandidates,
  setOzoneData,
  uvColor,
  valueAt,
} from '../src/ozone/cams.ts';
import type { PushSender } from '../src/push.ts';

// Recorte real de Tierra del Fuego (−50 a −55, −72 a −66) de la corrida del 2026-12-05 00 UTC,
// horas 15, 16 y 39, bajado del ADS de Copernicus el 2026-12-05 (CC BY 4.0).
const sample = () => readFile(new URL('./fixtures/cams-tdf-2026-12-05.sample.nc', import.meta.url));

describe('ozono y UV de CAMS', () => {
  it('lee el NetCDF real: grilla, días, ozono en DU y UV máximo', async () => {
    const data = await parseCams(await sample());
    assert.equal(data.run, '2026-12-05T00');
    assert.deepEqual(data.grid, { north: -50, west: -72, step: 0.4, rows: 13, cols: 16 });
    assert.deepEqual(data.days.map((d) => d.date), ['2026-12-05', '2026-12-06']);
    const all = (f: Float32Array) => Array.from(f).filter(Number.isFinite);
    const ozone = all(data.days[0]!.ozone);
    assert.equal(ozone.length, 13 * 16);
    assert.ok(Math.min(...ozone) > 230 && Math.max(...ozone) < 340, `ozono ${Math.min(...ozone)}–${Math.max(...ozone)}`);
    const uv = all(data.days[0]!.uv);
    const clear = all(data.days[0]!.uvClear);
    assert.ok(Math.max(...uv) > 5 && Math.max(...uv) < 15, `UV ${Math.max(...uv)}`);
    // A cielo despejado nunca es menos que con nubes.
    data.days[0]!.uv.forEach((v, i) => assert.ok(data.days[0]!.uvClear[i]! >= v - 1e-6));
    assert.ok(clear.length === uv.length);
  });

  it('interpola un punto y no da nada fuera del recorte', async () => {
    const data = await parseCams(await sample());
    // Ushuaia.
    const days = pointDays(data, -54.8, -68.3);
    assert.ok(days);
    assert.equal(days!.length, 2);
    assert.ok(days![0]!.ozoneDu! > 230 && days![0]!.ozoneDu! < 340);
    assert.ok(days![0]!.uvClearMax! >= days![0]!.uvMax!);
    assert.equal(pointDays(data, -34.6, -58.4), null);
    // En un punto de la grilla, el valor es el del punto.
    assert.equal(valueAt(data.grid, data.days[0]!.ozone, -50, -72), data.days[0]!.ozone[0]);
  });

  it('arma la imagen PNG del día', async () => {
    const data = await parseCams(await sample());
    for (const kind of ['ozone', 'uv'] as const) {
      const png = renderOzoneDay(data.grid, data.days[0]!, kind, 120);
      assert.deepEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47]);
    }
  });

  it('la imagen no pasa de 85° (el mapa no llega al polo) y una corrida guardada con el recorte viejo se vuelve a pedir', async () => {
    const b = imageBounds({ north: 13, west: -92, step: 0.4, rows: 258, cols: 168 });
    assert.equal(b.south, -85);
    assert.ok(b.north > 13);
    // La muestra es del recorte viejo (norte -50, oeste -72).
    const store = createOzoneStore();
    const path = new URL('./fixtures/cams-tdf-2026-12-05.sample.nc', import.meta.url);
    assert.equal(await loadCachedCams(store, path.pathname, async () => 0), false);
    assert.equal(store.data, null);
  });

  it('recorte polar real (solo ozono, todas las longitudes): mínimo, agujero, imagen y vuelta de la longitud', async () => {
    const polar = await parseCams(await readFile(new URL('./fixtures/cams-polar-2026-12-05.sample.nc', import.meta.url)));
    assert.deepEqual(polar.grid, { north: -30, west: -180, step: 4, rows: 31, cols: 90 });
    assert.equal(polar.days.length, 5);
    const day = polar.days[0]!;
    // En diciembre el agujero se está cerrando: el mínimo anda por 220 DU.
    const min = polarMinimum(polar, day.date)!;
    assert.ok(min > 200 && min < 260, `mínimo ${min}`);
    assert.ok(holeAreaMkm2(polar, day.date)! < 5);
    // Entre la última columna (176°) y la primera (-180°) se interpola dando la vuelta.
    const a = polarValueAt(polar.grid, day.ozone, -60, 176)!;
    const b = polarValueAt(polar.grid, day.ozone, -60, -180)!;
    const mid = polarValueAt(polar.grid, day.ozone, -60, 178)!;
    assert.ok(mid >= Math.min(a, b) - 0.01 && mid <= Math.max(a, b) + 0.01);
    assert.equal(polarValueAt(polar.grid, day.ozone, -20, 0), null);
    const store = createOzoneStore();
    setPolarData(store, polar);
    const png = polarImage(store, day.date)!;
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), 360);
    assert.equal(png.readUInt32BE(20), 360);
  });

  it('vista polar: el polo al centro, América del Sur arriba y el este en el sentido del reloj', () => {
    assert.deepEqual(polarXY(-90, 0), { x: 0.5, y: 0.5 });
    const sa = polarXY(-30, -60);
    assert.ok(Math.abs(sa.x - 0.5) < 1e-9 && Math.abs(sa.y) < 1e-9);
    // África (20° E) queda a la derecha.
    assert.ok(polarXY(-35, 20).x > 0.9);
  });

  it('el recorte polar se pide aparte, solo con ozono y una hora por día, para la misma corrida del mapa', async () => {
    assert.deepEqual(polarLeads({ date: '2026-12-05', hour: 12, leads: [2, 3, 4, 5, 6, 26, 27, 28] }), [4, 28]);
    const bytes = await readFile(new URL('./fixtures/cams-polar-2026-12-05.sample.nc', import.meta.url));
    const store = createOzoneStore();
    setOzoneData(store, await parseCams(await sample()), 0);
    let asked: { variable: string[]; area: number[]; leadtime_hour: string[] } | null = null;
    const fake: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/execution')) {
        asked = (JSON.parse(String(init!.body)) as { inputs: typeof asked }).inputs;
        return Response.json({ jobID: 'p1' }, { status: 201 });
      }
      if (url.endsWith('/jobs/p1')) return Response.json({ status: 'successful' });
      if (url.endsWith('/jobs/p1/results')) return Response.json({ asset: { value: { href: 'https://object-store.example/p.nc' } } });
      if (url === 'https://object-store.example/p.nc') return new Response(bytes);
      return new Response('', { status: 404 });
    };
    const got = await refreshPolar(store, 'clave', null, { fetchImpl: fake, sleep: async () => undefined });
    assert.ok(got);
    assert.deepEqual(asked!.variable, ['total_column_ozone']);
    assert.deepEqual(asked!.area, [-30, -180, -90, 180]);
    assert.ok(asked!.leadtime_hour.length >= 1 && asked!.leadtime_hour.length <= 6);
    assert.ok(store.polar);
    // Ya está: no se pide otra vez hasta la corrida siguiente.
    store.polar = { ...store.polar!, run: store.data!.run };
    assert.equal(await refreshPolar(store, 'clave', null, { fetchImpl: fake }), null);
  });

  it('colores: violeta en el agujero y categorías de la OMS para el UV', () => {
    assert.deepEqual(ozoneColor(200), [150, 30, 170, 190]);
    assert.ok(ozoneColor(300)[1] > ozoneColor(300)[0]);
    assert.deepEqual(uvColor(2), [90, 175, 70, 140]);
    assert.deepEqual(uvColor(3), [245, 215, 40, 150]);
    assert.deepEqual(uvColor(11), [145, 70, 200, 180]);
  });

  it('horas del mediodía y corridas a probar', () => {
    assert.deepEqual(leadsFor('2026-12-05', 0, '2026-12-05').slice(0, 6), [14, 15, 16, 17, 18, 38]);
    // La corrida de las 12 de ayer llega hasta 120 h: cuatro días desde hoy.
    const y12 = leadsFor('2026-12-04', 12, '2026-12-05');
    assert.equal(y12[0], 26);
    assert.equal(Math.max(...y12), 102);
    assert.deepEqual(
      runCandidates(new Date('2026-12-06T02:00:00Z')).map((r) => `${r.date}T${r.hour}`),
      ['2026-12-05T12', '2026-12-05T0'],
    );
    assert.deepEqual(
      runCandidates(new Date('2026-12-06T23:00:00Z')).map((r) => `${r.date}T${r.hour}`),
      ['2026-12-06T12', '2026-12-06T0', '2026-12-05T12', '2026-12-05T0'],
    );
  });

  it('pide la corrida al ADS, sigue la cola y pasa a la anterior si la nueva no está', async () => {
    const bytes = await sample();
    const calls: string[] = [];
    const fake: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url.replace(/^https:\/\/[^/]+/, '')}`);
      if (url.endsWith('/execution')) {
        const body = JSON.parse(String(init!.body)) as { inputs: { time: string[]; date: string[]; area: number[] } };
        assert.equal((init!.headers as Record<string, string>)['PRIVATE-TOKEN'], 'clave');
        assert.deepEqual(body.inputs.area, [13, -92, -90, -25]);
        if (body.inputs.time[0] === '12:00') return new Response('{"detail":"not a valid combination"}', { status: 400 });
        return Response.json({ jobID: 'j1' }, { status: 201 });
      }
      if (url.endsWith('/jobs/j1')) return Response.json({ status: calls.filter((c) => c.endsWith('/jobs/j1')).length < 2 ? 'running' : 'successful' });
      if (url.endsWith('/jobs/j1/results')) return Response.json({ asset: { value: { href: 'https://object-store.example/x.nc' } } });
      if (url === 'https://object-store.example/x.nc') return new Response(bytes);
      return new Response('', { status: 404 });
    };
    const store = createOzoneStore();
    const got = await refreshCams(store, 'clave', null, new Date('2026-12-06T02:00:00Z'), { fetchImpl: fake, sleep: async () => undefined });
    assert.deepEqual(got, { run: '2026-12-05T00', bytes: bytes.length });
    assert.equal(calls.filter((c) => c.startsWith('POST')).length, 2);
    // Con la misma corrida guardada no se vuelve a pedir.
    calls.length = 0;
    assert.equal(await refreshCams(store, 'clave', null, new Date('2026-12-06T02:00:00Z'), { fetchImpl: fake, sleep: async () => undefined }), null);
    assert.equal(calls.filter((c) => c.startsWith('POST')).length, 1);
  });

  it('rutas: metadatos, imagen y punto', async () => {
    const db = openDb(':memory:');
    const config = loadConfig({ DATA_DIR: ':memory:', VAPID_SUBJECT: 'mailto:test@example.com', OSM_INDEX: '', MAPS_DIR: '', CAMS_ADS_KEY: 'x' });
    const push: PushSender = { publicKey: 'k', send: async () => true };
    const store = createOzoneStore();
    const app = await buildApp(config, db, push, false, undefined, undefined, undefined, undefined, undefined, undefined, undefined, store);
    try {
      const empty = (await app.inject('/api/ozone')).json() as { enabled: boolean; days: unknown[] };
      assert.equal(empty.enabled, true);
      assert.deepEqual(empty.days, []);
      const data = await parseCams(await sample());
      // Los días ya pasados no se muestran: se corren las fechas a hoy.
      const today = new Date().toISOString().slice(0, 10);
      data.days[0]!.date = today;
      data.days[1]!.date = '2099-01-01';
      setOzoneData(store, data, Date.now());
      const meta = (await app.inject('/api/ozone')).json() as { run: string; bounds: { west: number }; days: { date: string; uv: string }[] };
      assert.equal(meta.run, '2026-12-05T00:00:00Z');
      assert.equal(meta.bounds.west, -72.2);
      assert.equal(meta.days[0]!.date, today);
      const img = await app.inject(meta.days[0]!.uv);
      assert.equal(img.statusCode, 200);
      assert.equal(img.headers['content-type'], 'image/png');
      assert.equal((await app.inject('/api/ozone/uv/1999-01-01.png')).statusCode, 404);
      assert.equal((await app.inject('/api/ozone/nada/2026-12-05.png')).statusCode, 400);
      const point = (await app.inject('/api/ozone/point?lat=-54.8&lon=-68.3')).json() as { days: { date: string; ozoneDu: number }[] };
      assert.equal(point.days.length, 2);
      assert.equal((await app.inject('/api/ozone/point?lat=-34.6&lon=-58.4')).statusCode, 404);
      // Sin el recorte polar, los días no traen el gráfico del agujero; con él, sí.
      assert.equal((meta.days[0] as { polar?: string }).polar, undefined);
      const polar = await parseCams(await readFile(new URL('./fixtures/cams-polar-2026-12-05.sample.nc', import.meta.url)));
      polar.days[0]!.date = today;
      setPolarData(store, polar);
      const withPolar = (await app.inject('/api/ozone')).json() as { days: { polar?: string; polarMinDu?: number; holeMkm2?: number }[]; polarView: { edgeLat: number; upLon: number } };
      assert.deepEqual(withPolar.polarView, { edgeLat: -30, upLon: -60 });
      assert.ok(withPolar.days[0]!.polarMinDu! > 200);
      assert.equal(typeof withPolar.days[0]!.holeMkm2, 'number');
      const polarImg = await app.inject(withPolar.days[0]!.polar!);
      assert.equal(polarImg.statusCode, 200);
      assert.equal(polarImg.headers['content-type'], 'image/png');
      assert.equal((await app.inject('/api/ozone/polar/1999-01-01.png')).statusCode, 404);
    } finally {
      await app.close();
      db.close();
    }
  });
});
