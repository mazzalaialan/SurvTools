import { crc32, deflateSync } from 'node:zlib';
import { readIrPartial } from '../satellite/partial.ts';
import { GRID, irIndex, rainRate, RAIN_MM_H, type IrRead, type IrWindow } from './goesIr.ts';
import { latestIrFile, type IrFile } from './observer.ts';
import type { RadarStore } from '../radar/sinarame.ts';
import { radarKey, radarLayer, type MapGrid } from './radarBlend.ts';

/**
 * Mapa de lluvia estimada (infrarrojo del GOES-19) para la app: una imagen PNG
 * de la región en Mercator (los mismos límites que el mapa del tiempo), con
 * transparencia donde no llueve. Solo se arma mientras alguien mira el mapa
 * con la capa prendida: leer la región son ~5,4 MB por archivo (cada 10 min).
 */

/**
 * Región de la imagen: del sur de la Patagonia al norte de Perú, de la costa del
 * Pacífico a Uruguay (Argentina, Chile, Uruguay, Bolivia y Perú). La app dibuja la
 * imagen con los límites que le manda `/api/rain/map`, así que no hace falta
 * cambiarlos allá. Hasta la 0.43 era Cono Sur (−76, −52, −58, −21).
 */
export const MAP_BOUNDS = { west: -82, east: -52, south: -58, north: 2 };
const WIDTH = 720;
const R = 6_378_137;
const mercY = (lat: number) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latOf = (y: number) => (Math.atan(Math.exp(y / R)) * 360) / Math.PI - 90;

/** Colores por intensidad (mm/h), del celeste al rojo, como un radar. */
const SCALE: [number, [number, number, number, number]][] = [
  [1, [120, 200, 255, 150]],
  [2, [40, 140, 240, 175]],
  [5, [30, 190, 80, 190]],
  [10, [250, 220, 40, 200]],
  [20, [250, 140, 20, 210]],
  [40, [230, 30, 30, 220]],
];

export function colorFor(rate: number): [number, number, number, number] | null {
  if (rate < RAIN_MM_H) return null;
  let c = SCALE[0]![1];
  for (const [min, color] of SCALE) if (rate >= min) c = color;
  return c;
}

interface Lut {
  width: number;
  height: number;
  window: IrWindow;
  /** Para cada píxel de la imagen, la posición en la ventana leída (o −1 si el satélite no lo ve). */
  index: Int32Array;
}

let lut: Lut | null = null;

/** La correspondencia imagen → grilla del satélite no cambia nunca: se calcula una vez. */
export function mapLut(): Lut {
  if (lut) return lut;
  const x0 = (R * MAP_BOUNDS.west * Math.PI) / 180;
  const x1 = (R * MAP_BOUNDS.east * Math.PI) / 180;
  const y0 = mercY(MAP_BOUNDS.south);
  const y1 = mercY(MAP_BOUNDS.north);
  const width = WIDTH;
  const height = Math.round((WIDTH * (y1 - y0)) / (x1 - x0));
  const cells = new Int32Array(width * height * 2).fill(-1);
  let r0 = GRID;
  let r1 = 0;
  let c0 = GRID;
  let c1 = 0;
  for (let py = 0; py < height; py++) {
    const lat = latOf(y1 - ((py + 0.5) / height) * (y1 - y0));
    for (let px = 0; px < width; px++) {
      const lon = MAP_BOUNDS.west + ((px + 0.5) / width) * (MAP_BOUNDS.east - MAP_BOUNDS.west);
      const at = irIndex(lat, lon);
      if (!at) continue;
      const i = (py * width + px) * 2;
      cells[i] = at.row;
      cells[i + 1] = at.col;
      r0 = Math.min(r0, at.row);
      r1 = Math.max(r1, at.row + 1);
      c0 = Math.min(c0, at.col);
      c1 = Math.max(c1, at.col + 1);
    }
  }
  const window: IrWindow = [r0, r1, c0, c1];
  const index = new Int32Array(width * height).fill(-1);
  for (let p = 0; p < width * height; p++) {
    const row = cells[p * 2]!;
    if (row >= 0) index[p] = (row - r0) * (c1 - c0) + (cells[p * 2 + 1]! - c0);
  }
  lut = { width, height, window, index };
  return lut;
}

/**
 * PNG RGBA mínimo (sin dependencias): firma, IHDR, IDAT comprimido con zlib e IEND. `paeth`: filtra cada fila con el predictor Paeth (más lento,
 * pero achica mucho una imagen de valores suaves como la del terreno; las imágenes de pocos colores comprimen bien sin filtro).
 */
export function encodePng(width: number, height: number, rgba: Uint8Array, opts: { paeth?: boolean; level?: number } = {}): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  const row = width * 4;
  const raw = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++) {
    const at = y * (row + 1);
    const src = y * row;
    if (!opts.paeth) {
      raw[at] = 0; // sin filtro
      Buffer.from(rgba.buffer, rgba.byteOffset + src, row).copy(raw, at + 1);
      continue;
    }
    raw[at] = 4;
    for (let i = 0; i < row; i++) {
      const a = i >= 4 ? rgba[src + i - 4]! : 0;
      const b = y > 0 ? rgba[src - row + i]! : 0;
      const c = i >= 4 && y > 0 ? rgba[src - row + i - 4]! : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      raw[at + 1 + i] = (rgba[src + i]! - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: opts.level ?? 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

let grid: MapGrid | null = null;
/** La grilla de la imagen (para ubicar el radar): latitud de cada fila. */
export function mapGrid(): MapGrid {
  if (grid) return grid;
  const { width, height } = mapLut();
  const y0 = mercY(MAP_BOUNDS.south);
  const y1 = mercY(MAP_BOUNDS.north);
  const latOfRow = new Float64Array(height);
  for (let py = 0; py < height; py++) latOfRow[py] = latOf(y1 - ((py + 0.5) / height) * (y1 - y0));
  grid = { width, height, bounds: MAP_BOUNDS, latOfRow };
  return grid;
}

/** La lluvia del satélite (RGBA) a partir de la ventana de la región ya leída. */
export function irRgba(read: IrRead): Uint8Array {
  const { width, height, index } = mapLut();
  const raw = read.windows[0]!;
  const rgba = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const i = index[p]!;
    if (i < 0) continue;
    const v = raw[i]!;
    if (read.fill !== null && v === read.fill) continue;
    const color = colorFor(rainRate(v * read.scale + read.offset));
    if (color) rgba.set(color, p * 4);
  }
  return rgba;
}

/**
 * La imagen final: donde el radar (con cuadro reciente) marca lluvia manda el radar (radarBlend.ts: sin el azul ni el celeste); en el resto, el satélite.
 * Devuelve también cuántos píxeles tienen lluvia y cuántos salieron del radar.
 */
export function composeRainMap(ir: Uint8Array, radar: RadarStore | null, now: number): { png: Buffer; rainyPixels: number; radarPixels: number; radarAt: number | null; radarKey: string } {
  const { width, height } = mapLut();
  const rgba = new Uint8Array(ir);
  let radarPixels = 0;
  let radarAt: number | null = null;
  let key = '';
  if (radar) {
    const layer = radarLayer(radar, mapGrid(), now);
    radarAt = layer.at;
    key = layer.key;
    for (let p = 0; p < width * height; p++) {
      // Las dos fuentes se superponen (pedido del dueño): donde el radar marca lluvia manda el radar; donde no ve nada,
      // queda lo que marque el satélite, para que no haya huecos entre las dos (por ejemplo en el borde del alcance).
      if (!layer.covered[p]) continue;
      const color = colorFor(layer.rate[p]!);
      if (!color) continue;
      rgba.set(color, p * 4);
      radarPixels++;
    }
  }
  let rainy = 0;
  for (let p = 0; p < width * height; p++) if (rgba[p * 4 + 3]) rainy++;
  return { png: encodePng(width, height, rgba), rainyPixels: rainy, radarPixels, radarAt, radarKey: key };
}

/** Arma la imagen solo con el satélite a partir de la ventana de la región ya leída. Devuelve también cuántos píxeles tienen lluvia. */
export function renderRainMap(read: IrRead): { png: Buffer; rainyPixels: number } {
  const { width, height, index } = mapLut();
  const raw = read.windows[0]!;
  const rgba = new Uint8Array(width * height * 4);
  let rainy = 0;
  for (let p = 0; p < width * height; p++) {
    const i = index[p]!;
    if (i < 0) continue;
    const v = raw[i]!;
    if (read.fill !== null && v === read.fill) continue;
    const color = colorFor(rainRate(v * read.scale + read.offset));
    if (!color) continue;
    rgba.set(color, p * 4);
    rainy++;
  }
  return { png: encodePng(width, height, rgba), rainyPixels: rainy };
}

export interface RainMapStore {
  /** Inicio del barrido del archivo con el que se armó. */
  at: number | null;
  key: string | null;
  png: Buffer | null;
  requestedAt: number;
  /** La lluvia del satélite ya calculada, para rearmar la imagen cuando llega un cuadro de radar nuevo sin volver a bajar el archivo. */
  ir: Uint8Array | null;
  /** Cuadros de radar con que se armó (radarBlend.ts) y la hora del más nuevo. */
  radarKey: string;
  radarAt: number | null;
  /** Cuántas veces se armó: va en la dirección de la imagen, que se guarda una hora en el celular. */
  rev: number;
}

export const createRainMapStore = (): RainMapStore => ({ at: null, key: null, png: null, requestedAt: 0, ir: null, radarKey: '', radarAt: null, rev: 0 });

/** Mientras alguien mire el mapa con la capa prendida (lo pide cada 5 minutos), se sigue armando. */
export const RAIN_MAP_ACTIVE_MS = 15 * 60_000;

/**
 * Si hay un archivo nuevo del satélite, baja la región; si eso o los cuadros del radar cambiaron, rearma la imagen. `radar` es el almacén de
 * cuadros del SINARAME (null: solo satélite).
 */
export async function updateRainMap(
  store: RainMapStore,
  now = new Date(),
  latest: (now: Date) => Promise<IrFile | null> = latestIrFile,
  read = readIrPartial,
  radar: RadarStore | null = null,
): Promise<{ bytes: number; radarPixels: number } | null> {
  const file = await latest(now);
  let bytes = 0;
  if (file && file.key !== store.key) {
    const { window } = mapLut();
    const result = await read(`https://noaa-goes19.s3.amazonaws.com/${file.key}`, file.size, [window]);
    store.ir = irRgba(result.value);
    store.key = file.key;
    store.at = file.at;
    bytes = result.bytes;
  } else if (!store.ir || (radar ? radarKey(radar, now.getTime()) : '') === store.radarKey) return null;
  if (!store.ir) return null;
  const out = composeRainMap(store.ir, radar, now.getTime());
  store.png = out.png;
  store.radarKey = out.radarKey;
  store.radarAt = out.radarAt;
  store.rev++;
  return { bytes, radarPixels: out.radarPixels };
}
