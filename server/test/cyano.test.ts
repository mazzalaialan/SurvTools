import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { parseCsv, parseCyanoCsv, parseDms, pbaCyanoState, refreshPbaCyano, situationDate, PBA_CSV } from '../src/cyano/pba.ts';

// Muestra real del cianosemáforo de la PBA, bajada el 2026-12-02 (Last-Modified del 27/11/2026).
const SAMPLE = readFileSync(new URL('./fixtures/pba-visorciano.sample.csv', import.meta.url), 'utf8');

test('cianobacterias: coordenadas con los formatos irregulares de la fuente', () => {
  assert.deepEqual(parseDms("34°42'32.2S 58°13'15.6W"), [-34.70894, -58.22100]);
  assert.deepEqual(parseDms("34°39'56.10 S  58°18'12.77 W"), [-34.66558, -58.30355]);
  assert.deepEqual(parseDms("35°34'57.89S  58° 1'4.72 W"), [-35.58275, -58.01798]);
  assert.deepEqual(parseDms("36°53'28S 56°57'42W"), [-36.89111, -56.96167]);
  assert.equal(parseDms(''), null);
  assert.equal(parseDms('sin dato'), null);
});

test('cianobacterias: fecha del texto y CSV con comillas', () => {
  assert.equal(situationDate('26/11/26.  Se mantienen las condiciones.'), '2026-11-26');
  assert.equal(situationDate('3/1/2027 Aumenta'), '2027-01-03');
  assert.equal(situationDate('Sin datos'), null);
  assert.deepEqual(parseCsv('a,b\r\n"x, y","dice ""hola"""\n'), [['a', 'b'], ['x, y', 'dice "hola"']]);
});

test('cianobacterias: la muestra real se lee entera, sin repetidos y con el texto tal cual', () => {
  const pts = parseCyanoCsv(SAMPLE);
  assert.ok(pts.length >= 90, `puntos: ${pts.length}`);
  for (const p of pts) {
    assert.ok(p.lat < -33 && p.lat > -41 && p.lon < -56 && p.lon > -64, `${p.punto}: ${p.lat},${p.lon}`);
    assert.ok(['VERDE', 'AMARILLO', 'NARANJA', 'ROJO', 'SIN DATOS'].includes(p.level));
  }
  const quilmes = pts.find((p) => p.municipio === 'Quilmes');
  assert.equal(quilmes?.level, 'AMARILLO');
  assert.equal(quilmes?.date, '2026-11-26');
  assert.match(quilmes!.text, /Aumenta el nivel de alerta/);
  assert.ok(pts.some((p) => p.level === 'NARANJA'));
  const keys = pts.map((p) => `${p.municipio}|${p.punto}|${p.lat}`);
  assert.equal(new Set(keys).size, keys.length);
});

test('cianobacterias: guarda lo leído y, si la fuente falla, queda lo anterior', async () => {
  const db = openDb(':memory:');
  const ok = (async () => new Response(SAMPLE, { status: 200, headers: { 'last-modified': 'Fri, 27 Nov 2026 12:12:45 GMT' } })) as typeof fetch;
  const st = await refreshPbaCyano(db, ok, new Date('2026-12-02T10:00:00Z'));
  assert.equal(st.source, PBA_CSV);
  assert.equal(st.modifiedAt, '2026-11-27T12:12:45.000Z');
  const down = (async () => new Response('', { status: 503 })) as typeof fetch;
  await assert.rejects(refreshPbaCyano(db, down));
  const changed = (async () => new Response('A,B\n1,2\n', { status: 200 })) as typeof fetch;
  await assert.rejects(refreshPbaCyano(db, changed), /columnas/);
  assert.equal(pbaCyanoState(db)?.points.length, st.points.length);
});
