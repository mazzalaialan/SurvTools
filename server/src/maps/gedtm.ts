import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { inflateSync } from 'node:zlib';

/**
 * Lector propio del GEDTM30 (modelo del terreno de OpenGeoHub / OpenLandMap: suelo desnudo, sin árboles ni techos, ~30 m; Ho et al. 2025, CC BY 4.0).
 * El modelo es un solo GeoTIFF «cloud optimized» de 432 GB para todo el planeta, que se lee por partes con pedidos de rango HTTP, sin bajarlo
 * entero. No hace falta GDAL: el archivo es un BigTIFF simple (un solo nivel, Float32, teselas de 2048 × 2048 comprimidas con deflate y
 * predictor 2), y acá se lee solo eso.
 *
 * El directorio con la ubicación de cada tesela está al final del archivo (unos 2 MB): se baja una vez y se guarda junto a lo demás.
 * Las alturas vienen en metros sobre el geoide (EGM2008); donde no hay dato (mar abierto) trae el máximo de Float32.
 */

export const GEDTM_URL = 'https://s3.opengeohub.org/global/dtm/v1.2/gedtm_rf_m_30m_s_20060101_20151231_go_epsg.4326.3855_v1.2.tif';
export const GEDTM_ATTRIBUTION = 'GEDTM30 v1.2 (OpenGeoHub / OpenLandMap, Ho et al. 2025, CC BY 4.0)';

export interface CogLayout {
  width: number;
  height: number;
  tileW: number;
  tileH: number;
  /** Esquina noroeste del primer píxel (no su centro), en grados. */
  originLon: number;
  originLat: number;
  /** Tamaño del píxel en grados (positivo). */
  res: number;
  offsets: number[];
  counts: number[];
  predictor: number;
}

const TAG = { width: 256, height: 257, compression: 259, predictor: 317, tileW: 322, tileH: 323, offsets: 324, counts: 325, sampleFormat: 339, bits: 258, scale: 33550, tie: 33922 };

/** Lee el encabezado y el directorio (IFD) de un BigTIFF a partir de los bytes del archivo desde `base` (el IFD tiene que estar adentro). */
export function parseBigTiffIfd(buf: Buffer, ifdOffset: number, base = 0): CogLayout {
  const at = (off: number) => off - base;
  const n = Number(buf.readBigUInt64LE(at(ifdOffset)));
  const tags = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const e = at(ifdOffset) + 8 + i * 20;
    const tag = buf.readUInt16LE(e);
    const type = buf.readUInt16LE(e + 2);
    const count = Number(buf.readBigUInt64LE(e + 4));
    const size = { 3: 2, 4: 4, 16: 8, 12: 8, 1: 1, 2: 1 }[type] ?? 0;
    if (!size) continue;
    const inline = size * count <= 8;
    const start = inline ? e + 12 : at(Number(buf.readBigUInt64LE(e + 12)));
    if (!inline && (start < 0 || start + size * count > buf.length)) continue;
    const vals: number[] = [];
    for (let k = 0; k < count; k++) {
      const p = start + k * size;
      vals.push(type === 3 ? buf.readUInt16LE(p) : type === 4 ? buf.readUInt32LE(p) : type === 16 ? Number(buf.readBigUInt64LE(p)) : type === 12 ? buf.readDoubleLE(p) : buf[p]!);
    }
    tags.set(tag, vals);
  }
  const one = (t: number) => {
    const v = tags.get(t)?.[0];
    if (v === undefined) throw new Error(`falta la etiqueta TIFF ${t}`);
    return v;
  };
  if (one(TAG.compression) !== 8) throw new Error('se esperaba compresión deflate');
  if (one(TAG.sampleFormat) !== 3 || one(TAG.bits) !== 32) throw new Error('se esperaba Float32');
  const scale = tags.get(TAG.scale)!;
  const tie = tags.get(TAG.tie)!;
  return {
    width: one(TAG.width),
    height: one(TAG.height),
    tileW: one(TAG.tileW),
    tileH: one(TAG.tileH),
    originLon: tie[3]! - tie[0]! * scale[0]!,
    originLat: tie[4]! + tie[1]! * scale[1]!,
    res: scale[0]!,
    offsets: tags.get(TAG.offsets)!,
    counts: tags.get(TAG.counts)!,
    predictor: tags.get(TAG.predictor)?.[0] ?? 1,
  };
}

/** Descomprime una tesela: deflate y, con predictor 2, deshace la diferencia horizontal (sobre las palabras de 32 bits, como hace libtiff). */
export function decodeTile(compressed: Uint8Array, tileW: number, tileH: number, predictor: number): Float32Array {
  const raw = inflateSync(compressed);
  const words = new Uint32Array(raw.buffer, raw.byteOffset, tileW * tileH);
  if (predictor === 2) {
    for (let r = 0; r < tileH; r++) {
      let s = 0;
      for (let i = r * tileW, end = i + tileW; i < end; i++) {
        s = (s + words[i]!) >>> 0;
        words[i] = s;
      }
    }
  }
  return new Float32Array(words.buffer, words.byteOffset, tileW * tileH);
}

/** Más alto que esto es «sin dato» (el archivo usa el máximo de Float32). */
const NODATA = 1e30;

export type RangeFetch = (start: number, end: number) => Promise<Buffer>;

export function httpRange(url: string): RangeFetch {
  return async (start, end) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url, { headers: { range: `bytes=${start}-${end - 1}`, 'user-agent': 'VikArg-server (terrain builder)' } });
        if (res.status !== 206) throw new Error(`HTTP ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
      } catch (e) {
        if (attempt >= 5) throw new Error(`${url} [${start}-${end}]: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
    }
  };
}

/** El modelo para leer alturas: baja las teselas que hagan falta y guarda las últimas usadas descomprimidas (16 MB cada una). */
export class GedtmReader {
  private cache = new Map<number, Promise<Float32Array | null>>();
  /** Las mismas teselas ya bajadas, para leerlas sin esperar (se borran junto con `cache`). */
  private ready = new Map<number, Float32Array | null>();
  downloadedBytes = 0;

  readonly layout: CogLayout;
  private readonly fetchRange: RangeFetch;
  private readonly keep: number;

  private constructor(layout: CogLayout, fetchRange: RangeFetch, keep: number) {
    this.layout = layout;
    this.fetchRange = fetchRange;
    this.keep = keep;
  }

  /** Abre el modelo. `ifdCache`: dónde guardar el directorio para no volver a bajarlo. */
  static async open(opts: { fetchRange?: RangeFetch; ifdCache?: string; keep?: number; url?: string } = {}): Promise<GedtmReader> {
    const fetchRange = opts.fetchRange ?? httpRange(opts.url ?? GEDTM_URL);
    let blob: Buffer;
    let ifdOffset: number;
    if (opts.ifdCache && existsSync(opts.ifdCache)) {
      blob = readFileSync(opts.ifdCache);
      ifdOffset = Number(blob.readBigUInt64LE(0));
    } else {
      const head = await fetchRange(0, 16);
      if (head.readUInt16LE(2) !== 43) throw new Error('no es un BigTIFF');
      ifdOffset = Number(head.readBigUInt64LE(8));
      // El directorio y las tablas de ubicación van juntos al final: se pide un bloque generoso desde el IFD.
      const ifd = await fetchRange(ifdOffset, ifdOffset + 8);
      const entries = Number(ifd.readBigUInt64LE(0));
      const probe = await fetchRange(ifdOffset, ifdOffset + 8 + entries * 20 + 8);
      let end = ifdOffset + probe.length;
      for (let i = 0; i < entries; i++) {
        const e = 8 + i * 20;
        const type = probe.readUInt16LE(e + 2);
        const count = Number(probe.readBigUInt64LE(e + 4));
        const size = { 3: 2, 4: 4, 16: 8, 12: 8, 1: 1, 2: 1 }[type] ?? 0;
        if (size * count > 8) end = Math.max(end, Number(probe.readBigUInt64LE(e + 12)) + size * count);
      }
      const body = await fetchRange(ifdOffset, end);
      const off = Buffer.alloc(8);
      off.writeBigUInt64LE(BigInt(ifdOffset));
      blob = Buffer.concat([off, body]);
      if (opts.ifdCache) {
        mkdirSync(dirname(opts.ifdCache), { recursive: true });
        writeFileSync(opts.ifdCache, blob);
      }
    }
    const layout = parseBigTiffIfd(blob.subarray(8), ifdOffset, ifdOffset);
    return new GedtmReader(layout, fetchRange, opts.keep ?? 12);
  }

  private tile(tx: number, ty: number): Promise<Float32Array | null> {
    const L = this.layout;
    const across = Math.ceil(L.width / L.tileW);
    if (tx < 0 || ty < 0 || tx >= across || ty >= Math.ceil(L.height / L.tileH)) return Promise.resolve(null);
    const idx = ty * across + tx;
    const hit = this.cache.get(idx);
    if (hit) {
      this.cache.delete(idx);
      this.cache.set(idx, hit);
      return hit;
    }
    const p = (async () => {
      const off = L.offsets[idx]!;
      const len = L.counts[idx]!;
      if (!len) return null;
      const data = await this.fetchRange(off, off + len);
      this.downloadedBytes += data.length;
      return decodeTile(data, L.tileW, L.tileH, L.predictor);
    })();
    this.cache.set(idx, p);
    p.then((t) => this.cache.get(idx) === p && this.ready.set(idx, t)).catch(() => this.cache.delete(idx));
    while (this.cache.size > this.keep) {
      const old = this.cache.keys().next().value!;
      this.cache.delete(old);
      this.ready.delete(old);
    }
    return p;
  }

  /** Altura de un píxel del modelo (columna, fila); null si no hay dato, undefined si su tesela no está bajada (ver `prefetch`). */
  private pixel(col: number, row: number): number | null | undefined {
    const L = this.layout;
    if (col < 0 || row < 0 || col >= L.width || row >= L.height) return null;
    const idx = Math.floor(row / L.tileH) * Math.ceil(L.width / L.tileW) + Math.floor(col / L.tileW);
    if (!this.ready.has(idx)) return undefined;
    const t = this.ready.get(idx);
    if (!t) return null;
    const v = t[(row % L.tileH) * L.tileW + (col % L.tileW)]!;
    return v > NODATA || Number.isNaN(v) ? null : v;
  }

  /** Teselas del modelo que cubre un rectángulo (para pedirlas antes, todas juntas). */
  async prefetch(west: number, south: number, east: number, north: number): Promise<void> {
    const L = this.layout;
    const c0 = Math.floor((west - L.originLon) / L.res) - 1;
    const c1 = Math.floor((east - L.originLon) / L.res) + 1;
    const r0 = Math.floor((L.originLat - north) / L.res) - 1;
    const r1 = Math.floor((L.originLat - south) / L.res) + 1;
    const jobs: Promise<unknown>[] = [];
    for (let ty = Math.floor(Math.max(0, r0) / L.tileH); ty <= Math.floor(Math.max(0, r1) / L.tileH); ty++)
      for (let tx = Math.floor(Math.max(0, c0) / L.tileW); tx <= Math.floor(Math.max(0, c1) / L.tileW); tx++) {
        const idx = ty * Math.ceil(L.width / L.tileW) + tx;
        jobs.push(this.tile(tx, ty).then((t) => void this.ready.set(idx, t)));
      }
    await Promise.all(jobs);
  }

  /**
   * Las alturas de una grilla (cada fila con su latitud y cada columna con su longitud), como `heightAt` pero mucho más rápido: los índices de
   * cada fila y de cada columna se calculan una sola vez. NaN donde falta algún vecino. Antes hay que llamar a `prefetch` con la zona.
   */
  heightGrid(lats: ArrayLike<number>, lons: ArrayLike<number>): Float32Array {
    const L = this.layout;
    const across = Math.ceil(L.width / L.tileW);
    const axis = (vals: ArrayLike<number>, toPx: (v: number) => number, size: number, tile: number) => {
      const n = vals.length;
      const t0 = new Int32Array(n), i0 = new Int32Array(n), t1 = new Int32Array(n), i1 = new Int32Array(n), f = new Float32Array(n), ok = new Uint8Array(n);
      for (let k = 0; k < n; k++) {
        const fp = toPx(vals[k]!) - 0.5;
        const a = Math.floor(fp);
        ok[k] = a >= 0 && a + 1 < size ? 1 : 0;
        f[k] = fp - a;
        t0[k] = Math.floor(a / tile);
        i0[k] = a - t0[k]! * tile;
        t1[k] = Math.floor((a + 1) / tile);
        i1[k] = a + 1 - t1[k]! * tile;
      }
      return { t0, i0, t1, i1, f, ok };
    };
    const C = axis(lons, (lon) => (lon - L.originLon) / L.res, L.width, L.tileW);
    const R = axis(lats, (lat) => (L.originLat - lat) / L.res, L.height, L.tileH);
    const out = new Float32Array(lats.length * lons.length);
    const get = (ty: number, tx: number): Float32Array | null => {
      const idx = ty * across + tx;
      if (!this.ready.has(idx)) throw new Error('tesela del modelo sin bajar: falta prefetch');
      return this.ready.get(idx)!;
    };
    for (let r = 0; r < lats.length; r++) {
      const fy = R.f[r]!;
      for (let c = 0; c < lons.length; c++) {
        const o = r * lons.length + c;
        if (!R.ok[r] || !C.ok[c]) {
          out[o] = NaN;
          continue;
        }
        const ta = get(R.t0[r]!, C.t0[c]!);
        const tb = C.t1[c] === C.t0[c] ? ta : get(R.t0[r]!, C.t1[c]!);
        const tc = R.t1[r] === R.t0[r] ? ta : get(R.t1[r]!, C.t0[c]!);
        const td = R.t1[r] === R.t0[r] ? tb : C.t1[c] === C.t0[c] ? tc : get(R.t1[r]!, C.t1[c]!);
        if (!ta || !tb || !tc || !td) {
          out[o] = NaN;
          continue;
        }
        const a = ta[R.i0[r]! * L.tileW + C.i0[c]!]!;
        const b = tb[R.i0[r]! * L.tileW + C.i1[c]!]!;
        const cc = tc[R.i1[r]! * L.tileW + C.i0[c]!]!;
        const d = td[R.i1[r]! * L.tileW + C.i1[c]!]!;
        if (a > NODATA || b > NODATA || cc > NODATA || d > NODATA) {
          out[o] = NaN;
          continue;
        }
        const fx = C.f[c]!;
        out[o] = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + cc * (1 - fx) * fy + d * fx * fy;
      }
    }
    return out;
  }

  /**
   * Altura del terreno en un punto, interpolada entre los 4 píxeles vecinos; null si falta alguno (mar abierto). Lee solo lo ya bajado: antes hay que
   * llamar a `prefetch` con la zona (si no, lanza un error).
   */
  heightAt(lat: number, lon: number): number | null {
    const L = this.layout;
    const fx = (lon - L.originLon) / L.res - 0.5;
    const fy = (L.originLat - lat) / L.res - 0.5;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const a = this.pixel(ix, iy);
    const b = this.pixel(ix + 1, iy);
    const c = this.pixel(ix, iy + 1);
    const d = this.pixel(ix + 1, iy + 1);
    if (a === undefined || b === undefined || c === undefined || d === undefined) throw new Error('tesela del modelo sin bajar: falta prefetch');
    if (a === null || b === null || c === null || d === null) return null;
    return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
  }
}
