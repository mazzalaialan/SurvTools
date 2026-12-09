import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deflateSync, inflateSync } from 'node:zlib';
import { renderTile, terrarium, tileBounds } from '../src/maps/buildTerrain.ts';
import { decodeTile, GedtmReader, type RangeFetch } from '../src/maps/gedtm.ts';

/** Comprime una tesela como el GEDTM30: Float32, diferencia horizontal sobre las palabras de 32 bits (predictor 2) y deflate. */
function encodeTile(values: Float32Array, w: number): Buffer {
  const words = new Uint32Array(values.slice().buffer);
  for (let r = 0; r < words.length / w; r++) for (let i = r * w + w - 1; i > r * w; i--) words[i] = (words[i]! - words[i - 1]!) >>> 0;
  return deflateSync(Buffer.from(words.buffer));
}

/**
 * Un BigTIFF chico con la forma del GEDTM30: 2 × 2 teselas de 4 × 4 píxeles de 1°, esquina en (-60, -30), el directorio al final.
 * La altura de cada píxel es 10 · columna + fila; el de la columna 7, fila 7 no tiene dato (el máximo de Float32, como el mar).
 */
function fakeCog(): Buffer {
  const T = 4;
  const tiles: Buffer[] = [];
  for (let ty = 0; ty < 2; ty++)
    for (let tx = 0; tx < 2; tx++) {
      const v = new Float32Array(T * T);
      for (let r = 0; r < T; r++) for (let c = 0; c < T; c++) v[r * T + c] = tx * T + c === 7 && ty * T + r === 7 ? 3.4028235e38 : 10 * (tx * T + c) + (ty * T + r);
      tiles.push(encodeTile(v, T));
    }
  const header = Buffer.alloc(16);
  header.write('II', 0, 'ascii');
  header.writeUInt16LE(43, 2);
  header.writeUInt16LE(8, 4);
  const offsets: number[] = [];
  let pos = 16;
  for (const t of tiles) {
    offsets.push(pos);
    pos += t.length;
  }
  const ifdOffset = pos;
  header.writeBigUInt64LE(BigInt(ifdOffset), 8);
  type E = [tag: number, type: number, vals: number[]];
  const entries: E[] = [
    [256, 3, [8]], [257, 3, [8]], [258, 3, [32]], [259, 3, [8]], [317, 3, [2]], [322, 3, [T]], [323, 3, [T]],
    [324, 16, offsets], [325, 16, tiles.map((t) => t.length)], [339, 3, [3]], [33550, 12, [1, 1, 0]], [33922, 12, [0, 0, 0, -60, -30, 0]],
  ];
  const size = (type: number) => ({ 3: 2, 16: 8, 12: 8 })[type]!;
  const dirLen = 8 + entries.length * 20 + 8;
  const extra: Buffer[] = [];
  let extraPos = ifdOffset + dirLen;
  const dir = Buffer.alloc(dirLen);
  dir.writeBigUInt64LE(BigInt(entries.length), 0);
  const write = (b: Buffer, at: number, type: number, v: number) => (type === 3 ? b.writeUInt16LE(v, at) : type === 16 ? b.writeBigUInt64LE(BigInt(v), at) : b.writeDoubleLE(v, at));
  entries.forEach(([tag, type, vals], i) => {
    const e = 8 + i * 20;
    dir.writeUInt16LE(tag, e);
    dir.writeUInt16LE(type, e + 2);
    dir.writeBigUInt64LE(BigInt(vals.length), e + 4);
    if (size(type) * vals.length <= 8) vals.forEach((v, k) => write(dir, e + 12 + k * size(type), type, v));
    else {
      const b = Buffer.alloc(size(type) * vals.length);
      vals.forEach((v, k) => write(b, k * size(type), type, v));
      dir.writeBigUInt64LE(BigInt(extraPos), e + 12);
      extra.push(b);
      extraPos += b.length;
    }
  });
  return Buffer.concat([header, ...tiles, dir, ...extra]);
}

describe('altura del suelo (GEDTM30)', () => {
  it('descomprime una tesela con predictor 2', () => {
    const v = Float32Array.from([16.3, 16.4, 17, -1.5, 0, 3.4028235e38]);
    assert.deepEqual(decodeTile(encodeTile(v, 3), 3, 2, 2), v);
  });

  it('lee el archivo por partes, interpola y avisa lo que falta', async () => {
    const file = fakeCog();
    const asked: number[] = [];
    const fetchRange: RangeFetch = async (start, end) => {
      asked.push(end - start);
      return file.subarray(start, Math.min(end, file.length));
    };
    const r = await GedtmReader.open({ fetchRange });
    assert.equal(r.layout.width, 8);
    assert.equal(r.layout.originLon, -60);
    assert.throws(() => r.heightAt(-31.5, -58.5), /prefetch/, 'sin bajar la tesela no inventa');
    await r.prefetch(-60, -38, -52, -30);
    // Centro del píxel (columna 1, fila 1): 10 · 1 + 1.
    assert.equal(r.heightAt(-31.5, -58.5), 11);
    // A mitad de camino entre las columnas 3 y 4 (de dos teselas distintas), en la fila 2.
    assert.ok(Math.abs(r.heightAt(-32.5, -56)! - 37) < 1e-6);
    assert.equal(r.heightAt(-37.4, -52.6), null, 'al lado del píxel sin dato');
    const g = r.heightGrid([-31.5, -32.5, -37.4], [-58.5, -56, -52.6]);
    assert.equal(g[0], 11);
    assert.ok(Math.abs(g[4]! - 37) < 1e-6);
    assert.ok(Number.isNaN(g[8]!));
    assert.ok(Number.isNaN(r.heightGrid([-29], [-58.5])[0]!), 'fuera del archivo');
  });

  it('codifica en Terrarium redondeando a 0,25 m', () => {
    const out = new Uint8Array(8);
    terrarium(16.3, out, 0);
    terrarium(-1.5, out, 4);
    const h = (i: number) => out[i]! * 256 + out[i + 1]! + out[i + 2]! / 256 - 32768;
    assert.equal(h(0), 16.25);
    assert.equal(h(4), -1.5);
    assert.equal(out[3], 255);
  });

  it('arma una tesela PNG y no guarda las que no tienen datos', async () => {
    const [w, s, e, n] = tileBounds(1, 0, 1);
    assert.deepEqual([w, e], [-180, 0]);
    assert.ok(s < -85 && n === 0);
    const flat = { prefetch: async () => {}, heightGrid: (lats: ArrayLike<number>, lons: ArrayLike<number>) => new Float32Array(lats.length * lons.length).fill(100) };
    const png = (await renderTile(flat, 12, 1380, 2468))!;
    assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
    // Primer píxel: 100 m → R·256 + G = 32868.
    const raw = inflateSync(png.subarray(png.indexOf('IDAT') + 4, png.indexOf('IEND') - 8));
    assert.equal(raw[0], 4, 'filtro Paeth');
    assert.equal(raw[1]! * 256 + raw[2]!, 32868);
    const sea = { prefetch: async () => {}, heightGrid: (lats: ArrayLike<number>, lons: ArrayLike<number>) => new Float32Array(lats.length * lons.length).fill(NaN) };
    assert.equal(await renderTile(sea, 12, 0, 0), null);
  });
});
