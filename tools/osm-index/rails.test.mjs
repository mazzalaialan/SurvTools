import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatLine, railOf } from './rails.mjs';

test('vías: entran las principales y el subte, no los desvíos ni lo abandonado', () => {
  const nodes = 'Nn1x-58.37y-34.59,n2x-58.38y-34.60';
  assert.deepEqual(railOf(`w1 v1 Trailway=rail,usage=main ${nodes}`), [[-34.59, -58.37], [-34.6, -58.38]]);
  assert.ok(railOf(`w2 v1 Trailway=subway ${nodes}`));
  assert.equal(railOf(`w3 v1 Trailway=rail,service=siding ${nodes}`), null);
  assert.equal(railOf(`w4 v1 Trailway=abandoned ${nodes}`), null);
  assert.equal(railOf('w5 v1 Trailway=rail Nn1x-58.37y-34.59'), null);
});

test('vías: los puntos casi en línea recta se van y quedan enteros lat, lon', () => {
  // El del medio está a ~1 m de la recta: con 15 m de tolerancia se va.
  assert.deepEqual(flatLine([[-34.59, -58.37], [-34.595, -58.37001], [-34.6, -58.37]]), [-3459000, -5837000, -3460000, -5837000]);
  // Una curva de ~500 m queda.
  assert.equal(flatLine([[-34.59, -58.37], [-34.595, -58.365], [-34.6, -58.37]]).length, 6);
});
