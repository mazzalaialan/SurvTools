import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildGraph, encode, MAGIC, ONEWAY, SPEED, wayFromTags } from './build.mjs';

// Una T: la avenida (de doble mano) de A a B y de B a C, cortada en el cruce como pide OSM; una calle de mano única «al revés»
// (oneway=-1) de D a B con un punto en el medio; una terciaria que cruza por B sin cortarse; un garaje privado y una isla suelta.
// Prohibido doblar de la calle a la avenida hacia C (r1) y a la terciaria (r3, ambigua: no se sabe hacia qué lado).
const opl = [
  'w1 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=primary,maxspeed=60 Nn1x-58.40y-34.60,n2x-58.39y-34.60',
  'w5 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=primary Nn2x-58.39y-34.60,n3x-58.38y-34.60',
  'w2 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=residential,oneway=-1,maxspeed=20 Nn4x-58.39y-34.62,n5x-58.391y-34.61,n2x-58.39y-34.60',
  'w3 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=service,access=private Nn2x-58.39y-34.60,n6x-58.39y-34.59',
  'w4 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=residential Nn7x-58.30y-34.50,n8x-58.29y-34.50',
  'w9 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=footway Nn1x-58.40y-34.60,n4x-58.39y-34.62',
  'r1 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Ttype=restriction,restriction=no_left_turn Mw2@from,n2@via,w5@to',
  'r3 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Ttype=restriction,restriction=no_right_turn Mw2@from,n2@via,w6@to',
  'w6 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=tertiary Nn9x-58.39y-34.58,n2x-58.39y-34.60,n10x-58.38y-34.58',
  'r2 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Ttype=restriction,restriction=no_u_turn Mw1@from,w2@via,w1@to',
];

describe('grafo de rutas en auto', () => {
  const g = buildGraph(opl);
  const at = (i) => [g.lat[i], g.lon[i]];

  it('corta en los cruces, saca lo privado, lo peatonal y la isla', () => {
    assert.equal(g.lat.length, 6); // A, B, C, D y las dos puntas de la terciaria
    assert.equal(g.edges.length, 5);
    assert.deepEqual(g.dropped, { nodes: 2, edges: 1 });
  });

  it('la mano única queda en el sentido permitido, con la forma de punta a punta', () => {
    const e = g.edges.find((x) => x.flags & ONEWAY);
    assert.deepEqual(at(e.a), [-34.6, -58.39]);
    assert.deepEqual(at(e.b), [-34.62, -58.39]);
    assert.deepEqual(e.mid, [[-34.61, -58.391]]);
    assert.equal(e.speed, 20); // la máxima baja la velocidad típica
    assert.equal(g.edges.find((x) => !(x.flags & ONEWAY)).speed, SPEED.primary); // una máxima más alta no la sube
  });

  it('giro prohibido por un nodo; se descartan el que pasa por una calle y el que dobla a una calle que sigue de largo', () => {
    assert.equal(g.turns.length, 1);
    const t = g.turns[0];
    assert.equal(t.kind, 0);
    assert.deepEqual(at(t.via), [-34.6, -58.39]);
    assert.ok(g.edges[t.from].flags & ONEWAY);
    assert.deepEqual(at(g.edges[t.to].a === t.via ? g.edges[t.to].b : g.edges[t.to].a)[1], -58.38);
    assert.deepEqual(g.skipped, { 'vía por calle': 1, 'calle que sigue de largo': 1 });
  });

  it('el binario tiene el largo que dice la cabecera', () => {
    const b = encode(g);
    assert.equal(b.subarray(0, 4).toString('latin1'), MAGIC);
    const [, N, E, S, R] = new Uint32Array(b.buffer.slice(b.byteOffset + 4, b.byteOffset + 24));
    assert.equal(b.length, 24 + 4 * (2 * N + 3 * E + (E + 1) + 2 * S + 3 * R) + 2 * E + R);
  });

  it('mano implícita en autopistas y rotondas; reversibles afuera', () => {
    assert.equal(wayFromTags({ highway: 'motorway' }).oneway, 1);
    assert.equal(wayFromTags({ highway: 'motorway', oneway: 'no' }).oneway, 0);
    assert.equal(wayFromTags({ highway: 'residential', junction: 'roundabout' }).oneway, 1);
    assert.equal(wayFromTags({ highway: 'residential', oneway: 'reversible' }), null);
    assert.equal(wayFromTags({ highway: 'residential', access: 'no', motorcar: 'yes' }).cls, 6);
    assert.equal(wayFromTags({ highway: 'service', service: 'parking_aisle' }), null);
  });
});
