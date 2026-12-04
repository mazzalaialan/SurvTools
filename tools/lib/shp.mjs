/**
 * Lector mínimo de shapefiles de polígonos (.shp + .dbf), sin dependencias: alcanza para los límites oficiales que se publican así
 * (p. ej. provincias de Chile de la BCN). No lee índices ni proyecciones: quien lo usa reproyecta si hace falta (`fromWebMercator`).
 *
 * Formato: ESRI Shapefile Technical Description (1998). Cabecera de 100 bytes; cada registro, 8 bytes big-endian (número y largo) y
 * el contenido little-endian: tipo, caja, cantidad de partes y de puntos, índice de cada parte y los puntos (x, y en doble).
 */
import { readFileSync } from 'node:fs';

/** Los registros de un .shp de polígonos (tipo 5): cada uno, sus anillos como [[x, y], …], o `null` si el registro está vacío. */
export function readPolygons(file) {
  const b = readFileSync(file);
  const out = [];
  let o = 100;
  while (o + 8 <= b.length) {
    const len = b.readInt32BE(o + 4) * 2;
    const c = o + 8;
    const type = b.readInt32LE(c);
    if (type === 0) out.push(null);
    else if (type === 5 || type === 15 || type === 25) {
      const nParts = b.readInt32LE(c + 36);
      const nPoints = b.readInt32LE(c + 40);
      const parts = Array.from({ length: nParts }, (_, i) => b.readInt32LE(c + 44 + i * 4));
      const pts = c + 44 + nParts * 4;
      out.push(
        parts.map((start, i) => {
          const end = i + 1 < nParts ? parts[i + 1] : nPoints;
          const ring = [];
          for (let k = start; k < end; k++) ring.push([b.readDoubleLE(pts + k * 16), b.readDoubleLE(pts + k * 16 + 8)]);
          return ring;
        }),
      );
    } else throw new Error(`${file}: tipo de figura ${type} no soportado (solo polígonos)`);
    o = c + len;
  }
  return out;
}

/** Las filas de un .dbf (dBase III) como objetos { campo: texto }, en el orden de los registros del .shp. */
export function readDbf(file, encoding = 'utf8') {
  const b = readFileSync(file);
  const n = b.readUInt32LE(4);
  const headerLen = b.readUInt16LE(8);
  const recLen = b.readUInt16LE(10);
  const fields = [];
  for (let o = 32; b[o] !== 0x0d; o += 32) fields.push({ name: b.toString('latin1', o, o + 11).replace(/\0.*$/, ''), len: b[o + 16] });
  const rows = [];
  for (let i = 0; i < n; i++) {
    let o = headerLen + i * recLen + 1; // el primer byte marca si el registro está borrado
    const row = {};
    for (const f of fields) {
      row[f.name] = new TextDecoder(encoding).decode(b.subarray(o, o + f.len)).trim();
      o += f.len;
    }
    rows.push(row);
  }
  return rows;
}

/** Web Mercator (EPSG:3857) → [lon, lat] en grados. */
export function fromWebMercator([x, y]) {
  const R = 6378137;
  return [(x / R) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI)];
}

/** Área con signo (fórmula del cordón): en un shapefile, los anillos exteriores van en sentido horario (área negativa). */
export const signedArea = (ring) => ring.reduce((s, [x1, y1], i) => {
  const [x2, y2] = ring[(i + 1) % ring.length];
  return s + x1 * y2 - x2 * y1;
}, 0) / 2;
