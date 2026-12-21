import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runwayBox, runwayEnds } from './runway.mjs';

test('rectángulo de pista: 2 km más allá de cada cabecera y 1 km a cada lado, también si la pista es un polígono', () => {
  // Pista norte-sur de ~1 km en el ecuador (lat 0 a 0,009).
  const box = runwayBox([[0, 0], [0, 0.0045], [0, 0.009]], 2000, 1000);
  assert.equal(box.length, 5);
  const ys = box.map((p) => p[1]);
  const xs = box.map((p) => p[0]);
  assert.ok(Math.abs(Math.min(...ys) * 110_540 + 2000) < 2);
  assert.ok(Math.abs(Math.max(...ys) * 110_540 - (0.009 * 110_540 + 2000)) < 2);
  assert.ok(Math.abs(Math.max(...xs) * 111_320 - 1000) < 2);
  // Un polígono de pista (cuatro esquinas): toma las dos más alejadas.
  assert.equal(runwayBox([[0, 0], [0.0002, 0], [0.0002, 0.009], [0, 0.009], [0, 0]], 0, 0).length, 5);
});

test('cabeceras de una pista rectangular: los puntos medios de los lados cortos, empiece por el lado que empiece', () => {
  const ring = [[0, 0], [0.0004, 0], [0.0004, 0.02], [0, 0.02], [0, 0]];
  assert.deepEqual(runwayEnds(ring), [0.0002, 0, 0.0002, 0.02]);
  assert.deepEqual(runwayEnds([ring[1], ring[2], ring[3], ring[0], ring[1]]), [0.0004 / 2, 0.02, 0.0002, 0]);
});
