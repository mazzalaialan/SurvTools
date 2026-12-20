import { test } from 'node:test';
import assert from 'node:assert/strict';
import { militaryKind } from './militaryKind.mjs';

test('militares: entran predios, cuarteles, polígonos y cárceles; no lo abandonado, histórico ni los búnkeres', () => {
  assert.deepEqual(militaryKind({ landuse: 'military' }), { k: 'mil', t: 'military' });
  assert.deepEqual(militaryKind({ military: 'barracks', name: 'Regimiento 1' }), { k: 'mil', t: 'barracks' });
  assert.deepEqual(militaryKind({ landuse: 'military', military: 'range' }), { k: 'mil', t: 'range' });
  assert.deepEqual(militaryKind({ amenity: 'prison' }), { k: 'prison', t: 'prison' });
  assert.equal(militaryKind({ military: 'bunker' }), null);
  assert.equal(militaryKind({ landuse: 'military', military: 'checkpoint' }), null);
  assert.equal(militaryKind({ military: 'barracks', historic: 'yes' }), null);
  assert.equal(militaryKind({ amenity: 'prison', 'disused:amenity': 'prison' }), null);
  assert.equal(militaryKind({ amenity: 'police' }), null);
});
