import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { after, describe, it } from 'node:test';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db.ts';
import { DATA_FILES } from '../src/routes/data.ts';

const dir = mkdtempSync(join(tmpdir(), 'packs-'));
writeFileSync(join(dir, 'UY.json'), JSON.stringify({ country: 'UY', generatedAt: '2026-12-01' }));
writeFileSync(join(dir, 'secreto.json'), '{"x":1}');
writeFileSync(join(dir, 'BO.json'), JSON.stringify({ country: 'BO' })); // sin fecha
writeFileSync(join(dir, 'routes-AR-AMBA.bin'), Buffer.from('VKRG\u0001\u0000\u0000\u0000resto del grafo', 'latin1'));
after(() => rmSync(dir, { recursive: true, force: true }));

const app = () => buildApp({ ...loadConfig({}), dataPacksDir: dir }, openDb(':memory:'), { publicKey: 'k', send: async () => true }, false);

describe('paquetes de datos regenerados (GET /api/data/:file)', () => {
  it('sirve los archivos de la lista, sin cache', async () => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/api/data/UY.json' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().generatedAt, '2026-12-01');
    assert.equal(res.headers['cache-control'], 'no-cache');
  });
  it('la lista incluye Brasil por sectores, los datos de emergencia de Argentina y las repetidoras de Chile', () => {
    for (const f of ['BR-sul.json', 'parks-BR-norte.json', 'fuel-BR-sudeste.json', 'nautical-BR-centro-oeste.json', 'emergency-AR.json', 'repeaters-CL.json'])
      assert.ok(DATA_FILES.has(f), f);
    assert.ok(!DATA_FILES.has('BR.json'));
  });
  it('la lista incluye los senderos, los accidentes geográficos y las calles por provincia de Argentina y Chile', () => {
    for (const f of ['trails-AR.json', 'trails-CL.json', 'rails-AR.json', 'rails-BR-sul.json', 'geo-AR.json', 'geo-CL.json', 'trails-UY.json', 'geo-PE.json', 'trails-BR-sul.json', 'geo-BR-norte.json', 'passes-AR.json', 'radio-AR.json', 'radio-BR.json', 'streets-AR.json', 'streets-AR-B.json', 'streets-AR-C.json', 'streets-CL.json', 'streets-CL-RM.json', 'streets-CL-AR.json'])
      assert.ok(DATA_FILES.has(f), f);
    assert.ok(!DATA_FILES.has('streets-AR-I.json')); // no hay provincia I
    assert.equal([...DATA_FILES].filter((f) => /^streets-AR-/.test(f)).length, 24);
    assert.equal([...DATA_FILES].filter((f) => /^streets-CL-/.test(f)).length, 16);
    // Los demás países (2026-12-07): Brasil por estado.
    for (const f of ['streets-UY-MO.json', 'streets-PY-ASU.json', 'streets-BO-L.json', 'streets-PE-LIM.json', 'streets-BR.json', 'streets-BR-SP.json']) assert.ok(DATA_FILES.has(f), f);
    assert.equal([...DATA_FILES].filter((f) => /^streets-BR-/.test(f)).length, 27);
  });
  it('las rutas en auto: la lista del país y el grafo binario de AMBA, comprimido y sin fecha en el índice', async () => {
    assert.ok(DATA_FILES.has('routes-AR.json') && DATA_FILES.has('routes-AR-AMBA.bin'));
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/api/data/routes-AR-AMBA.bin' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['content-type'], 'application/octet-stream');
    assert.equal(res.headers['content-encoding'], 'gzip');
    assert.equal(gunzipSync(res.rawPayload).toString('latin1'), 'VKRG\u0001\u0000\u0000\u0000resto del grafo');
    const idx = await a.inject({ method: 'GET', url: '/api/data/index.json' });
    assert.deepEqual(idx.json().files['routes-AR-AMBA.bin'], { date: '', bytes: 23 });
  });
  it('404 si todavía no se generó o si no está en la lista (nada de rutas arbitrarias)', async () => {
    const a = await app();
    assert.equal((await a.inject({ method: 'GET', url: '/api/data/CL.json' })).statusCode, 404);
    assert.equal((await a.inject({ method: 'GET', url: '/api/data/secreto.json' })).statusCode, 404);
    assert.equal((await a.inject({ method: 'GET', url: '/api/data/..%2Fdb.sqlite' })).statusCode, 404);
  });

  it('el índice dice la fecha y el peso de cada paquete que tiene, sin los que no están en la lista', async () => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/api/data/index.json' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['cache-control'], 'no-cache');
    const { files } = res.json() as { files: Record<string, { date: string; bytes: number }> };
    assert.deepEqual(Object.keys(files).sort(), ['BO.json', 'UY.json', 'routes-AR-AMBA.bin']);
    assert.equal(files['UY.json']!.date, '2026-12-01');
    assert.equal(files['UY.json']!.bytes, JSON.stringify({ country: 'UY', generatedAt: '2026-12-01' }).length);
    assert.equal(files['BO.json']!.date, ''); // sin fecha
    assert.equal(files['BO.json']!.bytes > 0, true);
  });
  it('el índice se actualiza cuando se regenera un paquete', async () => {
    const a = await app();
    writeFileSync(join(dir, 'UY.json'), JSON.stringify({ country: 'UY', generatedAt: '2027-01-15', extra: 'más datos' }));
    const { files } = (await a.inject({ method: 'GET', url: '/api/data/index.json' })).json() as { files: Record<string, { date: string }> };
    assert.equal(files['UY.json']!.date, '2027-01-15');
  });
  it('sin carpeta de paquetes el índice no existe', async () => {
    const b = await buildApp({ ...loadConfig({}), dataPacksDir: null }, openDb(':memory:'), { publicKey: 'k', send: async () => true }, false);
    assert.equal((await b.inject({ method: 'GET', url: '/api/data/index.json' })).statusCode, 404);
  });
});
