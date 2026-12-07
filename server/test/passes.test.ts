import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Fastify from 'fastify';
import { parsePassesList, passName, passesRoutes, type PassesStatus } from '../src/routes/passes.ts';

// Forma real del listado del Ministerio (consultado el 2026-12-07), recortada.
const row = (nombre_paso: string, estado_prioridad: string, fecha_schema = '24/7') => ({ nombre_paso, estado_prioridad, fecha_schema, latitud: -30, longitud: -69, id: 1 });
const list = [row('Jama', 'ABIERTO', '09:00-19:15'), row('Sistema Cristo Redentor', 'ABIERTO'), row('Agua Negra', 'CERRADO', ''), row('Raro', 'DESCONOCIDO'), ...Array.from({ length: 60 }, (_, i) => row(`P${i}`, 'ABIERTO'))];

describe('estado de los pasos internacionales', () => {
  it('usa los mismos nombres que passes-AR.json', () => {
    assert.equal(passName('Jama'), 'Paso Jama');
    assert.equal(passName('Sistema  Cristo Redentor'), 'Paso Cristo Redentor');
    assert.equal(passName('Paso de los Libres - Uruguayana'), 'Paso de los Libres - Uruguayana');
  });

  it('lee abierto o cerrado y el horario; descarta lo que no entiende', () => {
    const s = parsePassesList(list, 5);
    assert.deepEqual(s.passes['Paso Jama'], { open: true, hours: '09:00-19:15' });
    assert.deepEqual(s.passes['Paso Agua Negra'], { open: false });
    assert.equal(s.passes['Paso Raro'], undefined);
    assert.throws(() => parsePassesList([], 0));
    assert.throws(() => parsePassesList({ error: 1 }, 0));
  });

  it('guarda 10 minutos y, si el Ministerio no responde, da el último marcado viejo', async () => {
    let t = 1_000_000;
    let calls = 0;
    let fail = false;
    const app = Fastify();
    passesRoutes(
      app,
      async (): Promise<PassesStatus> => {
        calls++;
        if (fail) throw new Error('caído');
        return parsePassesList(list, t);
      },
      () => t,
    );
    const get = async () => app.inject({ method: 'GET', url: '/api/passes/status' });
    let r = await get();
    assert.equal(r.statusCode, 200);
    assert.equal(r.json().passes['Paso Jama'].open, true);
    assert.equal(r.json().stale, false);
    t += 5 * 60_000;
    await get();
    assert.equal(calls, 1);
    t += 6 * 60_000;
    fail = true;
    r = await get();
    assert.equal(calls, 2);
    assert.equal(r.json().stale, true);
    t += 7 * 3_600_000;
    r = await get();
    assert.equal(r.statusCode, 503);
  });
});
