import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildGraph, cameraFromTags, encode, LINK, MAGIC, NO_NAME, ONEWAY, ROUNDABOUT, SPEED, VERSION, wayFromTags } from './build.mjs';

// Una T: la avenida (de doble mano) de A a B y de B a C, cortada en el cruce como pide OSM; una calle de mano única «al revés»
// (oneway=-1) de D a B con un punto en el medio; una terciaria que cruza por B sin cortarse; un garaje privado y una isla suelta.
// Prohibido doblar de la calle a la avenida hacia C (r1) y a la terciaria (r3, ambigua: no se sabe hacia qué lado).
const opl = [
  'w1 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=primary,maxspeed=60,name=Av.%20%Rivadavia Nn1x-58.40y-34.60,n2x-58.39y-34.60',
  'w5 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=primary,name=Av.%20%Rivadavia Nn2x-58.39y-34.60,n3x-58.38y-34.60',
  'n50 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=speed_camera,maxspeed=60 x-58.385 y-34.6',
  'n51 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=traffic_signals x-58.39 y-34.6',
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

  it('guarda los semáforos al final de los nombres, una vez cada uno', () => {
    assert.deepEqual(g.lights, [[-34.6, -58.39]]);
    const text = new TextDecoder().decode(encode({ ...g, lights: [...g.lights, ...g.lights] }));
    assert.equal(text.split('\x02-34600000\t-58390000').length, 2);
  });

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

  it('el binario tiene el largo que dice la cabecera, con los nombres una sola vez y los radares', () => {
    const b = encode(g);
    assert.equal(b.subarray(0, 4).toString('latin1'), MAGIC);
    const [v, N, E, S, R, K, C, B] = new Uint32Array(b.buffer.slice(b.byteOffset + 4, b.byteOffset + 36));
    assert.equal(v, VERSION);
    assert.equal(b.length, 36 + 4 * (2 * N + 3 * E + (E + 1) + 2 * S + 3 * R + E + 2 * C) + 3 * E + R + C + B);
    assert.equal(K, 2); // el nombre y el semáforo
    assert.equal(b.subarray(b.length - B).toString('utf8'), 'Av. Rivadavia\n\x02-34600000\t-58390000');
    assert.equal(C, 1);
    assert.equal(b[b.length - B - 1], 60);
    const nameOf = new Uint32Array(b.buffer.slice(b.byteOffset + 36 + 4 * (2 * N + 3 * E + (E + 1) + 2 * S + 3 * R)), 0, E);
    assert.equal([...nameOf].filter((x) => x === 0).length, 2);
    assert.equal([...nameOf].filter((x) => x === NO_NAME).length, E - 2);
  });

  it('radares: solo highway=speed_camera, con la máxima si está', () => {
    assert.deepEqual(g.cameras, [{ lat: -34.6, lon: -58.385, speed: 60 }]);
    assert.equal(cameraFromTags({ highway: 'speed_camera', maxspeed: '60 km/h' }, 1, 2).speed, 60);
    assert.equal(cameraFromTags({ highway: 'speed_camera', maxspeed: 'signals' }, 1, 2).speed, 0);
    assert.equal(cameraFromTags({ highway: 'stop' }, 1, 2), null);
  });

  it('el nombre de la calle, o su ref si no tiene', () => {
    assert.equal(wayFromTags({ highway: 'motorway', ref: 'AU 1' }).name, 'AU 1');
    assert.equal(wayFromTags({ highway: 'primary', name: 'Av. Mitre', ref: 'RP 2' }).name, 'Av. Mitre');
  });

  it('la máxima cargada queda aparte, aunque sea más alta que la velocidad típica', () => {
    assert.equal(wayFromTags({ highway: 'primary', maxspeed: '60' }).maxSpeed, 60);
    assert.equal(wayFromTags({ highway: 'primary', maxspeed: '60' }).speed, SPEED.primary);
    assert.equal(wayFromTags({ highway: 'primary', maxspeed: 'AR:urban' }).maxSpeed, 0);
  });

  it('mano implícita en autopistas y rotondas; reversibles afuera', () => {
    assert.equal(wayFromTags({ highway: 'motorway' }).oneway, 1);
    assert.equal(wayFromTags({ highway: 'motorway', oneway: 'no' }).oneway, 0);
    assert.equal(wayFromTags({ highway: 'residential', junction: 'roundabout' }).oneway, 1);
    assert.equal(wayFromTags({ highway: 'residential', oneway: 'reversible' }), null);
    assert.equal(wayFromTags({ highway: 'residential', access: 'no', motorcar: 'yes' }).cls, 6);
    assert.equal(wayFromTags({ highway: 'service', service: 'parking_aisle' }), null);
  });

  it('rotondas, ramales y carriles: los carriles donde la calle llega al cruce, el cartel donde empieza la rama', () => {
    // Autopista de 3 nodos (A-B-C, cortada en B por la bajada) con carriles, y la bajada de B a D con su cartel.
    const lines = [
      'w1 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=motorway,name=AU1,turn:lanes=none|none|slight_right Nn1x-58.40y-34.60,n2x-58.39y-34.60,n3x-58.38y-34.60',
      'w2 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=motorway_link,destination=La%20%Plata;Quilmes Nn2x-58.39y-34.60,n4x-58.38y-34.61',
      'w3 v1 dV c1 t2026-01-01T00:00:00Z i1 uX Thighway=residential,junction=roundabout Nn4x-58.38y-34.61,n5x-58.37y-34.61',
    ];
    const h = buildGraph(lines);
    const ab = h.edges.findIndex((e) => e.mid.length === 0 && h.lon[e.b] === -58.39 && h.lat[e.b] === -34.6);
    const bc = h.edges.findIndex((e) => h.lon[e.a] === -58.39 && h.lon[e.b] === -58.38 && h.lat[e.b] === -34.6);
    const bd = h.edges.findIndex((e) => e.flags & LINK);
    assert.deepEqual(h.edges[ab].info, [null, null]);
    assert.deepEqual(h.edges[bc].info[0], { turn: 'none|none|slight_right', dest: '', sign: '' });
    assert.deepEqual(h.edges[bd].info[0], { turn: '', dest: '', sign: 'La Plata, Quilmes' });
    assert.ok(h.edges.some((e) => e.flags & ROUNDABOUT));
    const names = new TextDecoder().decode(encode(h)).split('\n').filter((x) => x.startsWith('\x01'));
    assert.deepEqual(names.sort(), [`\x01${2 * bc}\tnone|none|slight_right\t\t`, `\x01${2 * bd}\t\t\tLa Plata, Quilmes`].sort());
    assert.equal(wayFromTags({ highway: 'primary', 'turn:lanes:forward': 'left|through' }).fwd.turn, 'left|through');
    assert.equal(wayFromTags({ highway: 'primary', 'turn:lanes:backward': 'left|through' }).bwd.turn, 'left|through');
  });
});
