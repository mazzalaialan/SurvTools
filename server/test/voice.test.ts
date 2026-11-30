import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db.ts';
import { createVoiceLimiter, parseRange } from '../src/routes/voice.ts';

const dir = mkdtempSync(join(tmpdir(), 'voice-'));
const ZIP = Buffer.from('PK' + 'x'.repeat(998));
writeFileSync(join(dir, 'vosk-model-small-es-0.42.zip'), ZIP);
writeFileSync(join(dir, 'otro.zip'), 'no');
after(() => rmSync(dir, { recursive: true, force: true }));

const app = (extra = {}) => buildApp({ ...loadConfig({}), voiceModelsDir: dir, ...extra }, openDb(':memory:'), { publicKey: 'k', send: async () => true }, false);

describe('modelos de voz (GET /api/voice)', () => {
  it('el índice da el peso y el sha256 de lo que hay', async () => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/api/voice/index.json' });
    assert.equal(res.statusCode, 200);
    const f = res.json().files['vosk-model-small-es-0.42.zip'];
    assert.equal(f.bytes, 1000);
    assert.equal(f.sha256, createHash('sha256').update(ZIP).digest('hex'));
    assert.deepEqual(Object.keys(res.json().files), ['vosk-model-small-es-0.42.zip']);
  });

  it('sirve el ZIP entero y por partes (retomar), y nada fuera de la lista', async () => {
    const a = await app();
    const full = await a.inject({ method: 'GET', url: '/api/voice/vosk-model-small-es-0.42.zip' });
    assert.equal(full.statusCode, 200);
    assert.equal(full.rawPayload.length, 1000);
    const part = await a.inject({ method: 'GET', url: '/api/voice/vosk-model-small-es-0.42.zip', headers: { range: 'bytes=900-' } });
    assert.equal(part.statusCode, 206);
    assert.equal(part.headers['content-range'], 'bytes 900-999/1000');
    assert.equal(part.rawPayload.length, 100);
    assert.equal((await a.inject({ method: 'GET', url: '/api/voice/otro.zip' })).statusCode, 404);
    assert.equal((await a.inject({ method: 'GET', url: '/api/voice/..%2Fotro.zip' })).statusCode, 404);
  });

  it('límite por IP: pasado el tope de descargas del día, 429 (retomar no cuenta)', async () => {
    const a = await app({ voicePerIpPerDay: 2 });
    const url = '/api/voice/vosk-model-small-es-0.42.zip';
    assert.equal((await a.inject({ method: 'GET', url })).statusCode, 200);
    assert.equal((await a.inject({ method: 'GET', url, headers: { range: 'bytes=500-' } })).statusCode, 206);
    assert.equal((await a.inject({ method: 'GET', url })).statusCode, 200);
    const third = await a.inject({ method: 'GET', url });
    assert.equal(third.statusCode, 429);
    assert.ok(Number(third.headers['retry-after']) > 0);
  });

  it('sin carpeta de modelos, 404 (la app usa el sitio oficial)', async () => {
    const a = await app({ voiceModelsDir: null });
    assert.equal((await a.inject({ method: 'GET', url: '/api/voice/index.json' })).statusCode, 404);
  });
});

describe('límite de ancho de banda de los modelos', () => {
  it('tope de MB por día entre todos, y se renueva al día siguiente', () => {
    let t = 0;
    const l = createVoiceLimiter(10, 2500, () => t);
    assert.equal(l.take('a', 1000, true), null);
    assert.equal(l.take('b', 1000, true), null);
    assert.ok(l.take('c', 1000, true)! > 0); // se pasaría de 2500
    t += 24 * 60 * 60 * 1000;
    assert.equal(l.take('c', 1000, true), null);
  });
  it('rango de bytes', () => {
    assert.deepEqual(parseRange('bytes=10-', 100), [10, 99]);
    assert.deepEqual(parseRange('bytes=10-20', 100), [10, 20]);
    assert.equal(parseRange('bytes=200-', 100), null);
    assert.equal(parseRange(undefined, 100), null);
  });
});
