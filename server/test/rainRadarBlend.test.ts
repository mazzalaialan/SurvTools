import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { colorFor, composeRainMap, createRainMapStore, encodePng, mapGrid, mapLut, updateRainMap } from '../src/rain/map.ts';
import { RADAR_BLEND_MAX_AGE_MS, radarRate } from '../src/rain/radarBlend.ts';
import { decodePng } from '../src/radar/pixels.ts';
import { createRadarStore, radarBounds, RADARS, stateOf } from '../src/radar/sinarame.ts';

const NOW = Date.parse('2026-12-10T03:50:00Z');
const ezeiza = RADARS.find((r) => r.id === 'RMA2')!;
const R = 6_378_137;
const mercY = (lat: number) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** Cuadro de radar de 512×512 con un color en un punto (lat, lon) y sus vecinos. */
function radarPng(points: { lat: number; lon: number; rgb: [number, number, number] }[]): Buffer {
  const b = radarBounds(ezeiza);
  const data = new Uint8Array(512 * 512 * 4);
  for (const p of points) {
    const x = Math.floor(((p.lon - b.west) / (b.east - b.west)) * 512);
    const y = Math.floor(((mercY(b.north) - mercY(p.lat)) / (mercY(b.north) - mercY(b.south))) * 512);
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) data.set([...p.rgb, 255], ((y + dy) * 512 + x + dx) * 4);
  }
  return encodePng(512, 512, data);
}

function storeWith(png: Buffer, at = NOW - 10 * 60_000, stamp = '20261210004000') {
  const store = createRadarStore();
  stateOf(store, 'RMA2').frames.push({ at, stamp, png } as never);
  return store;
}

/** Color del mapa final en (lat, lon). */
function pixelAt(png: Buffer, lat: number, lon: number): number[] {
  const img = decodePng(png)!;
  const g = mapGrid();
  const px = Math.floor(((lon - g.bounds.west) / (g.bounds.east - g.bounds.west)) * g.width);
  let py = 0;
  while (py < g.height - 1 && g.latOfRow[py]! > lat) py++;
  const k = (py * g.width + px) * 4;
  return [...img.data.subarray(k, k + 4)];
}

const hurlingham = { lat: -34.59, lon: -58.64 };
const laPlata = { lat: -34.92, lon: -57.95 };
const cordoba = { lat: -31.42, lon: -64.19 }; // fuera del alcance de Ezeiza

/** Satélite de prueba: lluvia de 1 mm/h (celeste) en todo el mapa. */
function irEverywhere(): Uint8Array {
  const { width, height } = mapLut();
  const ir = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) ir.set(colorFor(1)!, p * 4);
  return ir;
}

describe('lluvia estimada con el radar donde hay cobertura', () => {
  it('clasifica los colores del radar: el azul y el celeste no cuentan', () => {
    assert.equal(radarRate(57, 113, 163), 0); // azul
    assert.equal(radarRate(41, 172, 215), 0); // celeste
    assert.equal(radarRate(73, 214, 48), 5); // verde
    assert.equal(radarRate(103, 156, 36), 5); // verde oscuro
    assert.equal(radarRate(237, 239, 61), 10); // amarillo
    assert.equal(radarRate(216, 144, 24), 20); // naranja
    assert.equal(radarRate(224, 7, 40), 40); // rojo
  });

  it('el radar y el satélite se superponen: donde el radar marca lluvia manda el radar; donde no, queda el satélite', () => {
    const png = radarPng([
      { ...hurlingham, rgb: [73, 214, 48] },
      { ...laPlata, rgb: [41, 172, 215] },
      { lat: -35.3, lon: -58.9, rgb: [237, 239, 61] },
    ]);
    const out = composeRainMap(irEverywhere(), storeWith(png), NOW);
    assert.deepEqual(pixelAt(out.png, hurlingham.lat, hurlingham.lon), [...colorFor(5)!]);
    assert.deepEqual(pixelAt(out.png, -35.3, -58.9), [...colorFor(10)!]);
    assert.deepEqual(pixelAt(out.png, laPlata.lat, laPlata.lon), [...colorFor(1)!], 'celeste del radar: no cuenta, queda el satélite');
    assert.deepEqual(pixelAt(out.png, -35.5, -58.0), [...colorFor(1)!], 'el radar no ve nada: queda el satélite');
    assert.deepEqual(pixelAt(out.png, cordoba.lat, cordoba.lon), [...colorFor(1)!], 'fuera del alcance: satélite');
    assert.equal(out.radarAt, NOW - 10 * 60_000);
    assert.ok(out.radarPixels > 0);
  });

  it('un cuadro de radar viejo no cuenta: queda el satélite', () => {
    const png = radarPng([{ ...hurlingham, rgb: [73, 214, 48] }]);
    const out = composeRainMap(irEverywhere(), storeWith(png, NOW - RADAR_BLEND_MAX_AGE_MS - 60_000), NOW);
    assert.deepEqual(pixelAt(out.png, laPlata.lat, laPlata.lon), [...colorFor(1)!]);
    assert.equal(out.radarAt, null);
  });

  it('se rearma cuando llega un cuadro de radar nuevo, sin volver a bajar el satélite', async () => {
    const store = createRainMapStore();
    const { window } = mapLut();
    const [r0, r1, c0, c1] = window;
    const raw = new Int16Array((r1 - r0) * (c1 - c0)).fill(3000); // ~274 K: sin lluvia
    const file = async () => ({ key: 'k1', size: 10, at: NOW - 30 * 60_000 });
    let reads = 0;
    const read = async () => (reads++, { value: { windows: [raw], scale: 0.06145332, offset: 89.62, fill: null }, bytes: 100, requests: 1 });
    const radar = storeWith(radarPng([{ ...hurlingham, rgb: [73, 214, 48] }]));
    assert.ok(await updateRainMap(store, new Date(NOW), file, read, radar));
    assert.equal(store.rev, 1);
    assert.equal(await updateRainMap(store, new Date(NOW + 60_000), file, read, radar), null, 'nada cambió');
    stateOf(radar, 'RMA2').frames.push({ at: NOW, stamp: '20261210005000', png: radarPng([{ ...laPlata, rgb: [237, 239, 61] }]) } as never);
    const again = await updateRainMap(store, new Date(NOW + 120_000), file, read, radar);
    assert.deepEqual(again && again.bytes, 0);
    assert.equal(reads, 1);
    assert.equal(store.rev, 2);
    assert.deepEqual(pixelAt(store.png!, laPlata.lat, laPlata.lon), [...colorFor(10)!]);
    assert.equal(pixelAt(store.png!, hurlingham.lat, hurlingham.lon)[3], 0);
  });
});
