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

test('fuerzas de seguridad federales y cárceles cargadas como policía; las comisarías no', () => {
  assert.deepEqual(militaryKind({ amenity: 'police', name: 'Gendarmería Nacional - Escuadrón 28' }), { k: 'sec', t: 'gna' });
  assert.deepEqual(militaryKind({ amenity: 'police', name: 'Destacamento Canal Nuevo', operator: 'Prefectura Naval Argentina' }), { k: 'sec', t: 'pna' });
  assert.deepEqual(militaryKind({ amenity: 'police', name: 'Guardia PSA' }), { k: 'sec', t: 'psa' });
  assert.deepEqual(militaryKind({ amenity: 'police', name: 'Cárcel de Urdampilleta' }), { k: 'prison', t: 'prison' });
  assert.equal(militaryKind({ amenity: 'police', name: 'Comisaría 3ra' }), null);
  assert.equal(militaryKind({ office: 'government', name: 'Gendarmería Nacional' }), null);
  assert.equal(militaryKind({ office: 'government', name: 'Fiscalía Penal Nº7' }), null);
});
