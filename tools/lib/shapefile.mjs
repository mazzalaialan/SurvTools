/**
 * Lector mínimo de shapefile (polígonos) y de su tabla .dbf, sin dependencias ni GDAL. Alcanza para los mapas de SERNAGEOMIN
 * (tools/geology-data/build-cl.mjs): tipos 5 (Polygon) y 15 (PolygonZ); los anillos se devuelven tal como vienen (el primero es el
 * exterior en sentido horario; los que siguen en sentido antihorario son huecos).
 *
 * También convierte UTM (sur) a longitud y latitud: el elipsoide GRS 1980 de SIRGAS-Chile (EPSG:5356…5362) es, a esta escala, el mismo
 * que WGS 84.
 */
import { readFileSync } from 'node:fs';

/** Los registros de la tabla .dbf como objetos {campo: texto}. */
export function readDbf(path, encoding = 'utf-8') {
  const b = readFileSync(path);
  const n = b.readUInt32LE(4);
  const headerLen = b.readUInt16LE(8);
  const recLen = b.readUInt16LE(10);
  const fields = [];
  for (let o = 32; b[o] !== 0x0d; o += 32) fields.push({ name: b.toString('latin1', o, o + 11).replace(/\0.*$/, ''), len: b[o + 16] });
  const dec = new TextDecoder(encoding);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const start = headerLen + i * recLen;
    if (b[start] === 0x2a) continue; // borrado
    let o = start + 1;
    const row = {};
    for (const f of fields) {
      row[f.name] = dec.decode(b.subarray(o, o + f.len)).trim();
      o += f.len;
    }
    rows.push(row);
  }
  return rows;
}

/** Los polígonos del .shp: un arreglo (uno por registro, en orden) de anillos [[x, y], …], o null si el registro está vacío. */
export function readShpPolygons(path) {
  const b = readFileSync(path);
  const out = [];
  let o = 100;
  while (o + 8 <= b.length) {
    const len = b.readInt32BE(o + 4) * 2;
    const r = o + 8;
    const type = b.readInt32LE(r);
    if (type === 0) out.push(null);
    else if (type === 5 || type === 15) {
      const numParts = b.readInt32LE(r + 36);
      const numPoints = b.readInt32LE(r + 40);
      const parts = [];
      for (let k = 0; k < numParts; k++) parts.push(b.readInt32LE(r + 44 + 4 * k));
      const pts = r + 44 + 4 * numParts;
      const rings = [];
      for (let k = 0; k < numParts; k++) {
        const from = parts[k];
        const to = k + 1 < numParts ? parts[k + 1] : numPoints;
        const ring = [];
        for (let p = from; p < to; p++) ring.push([b.readDoubleLE(pts + 16 * p), b.readDoubleLE(pts + 16 * p + 8)]);
        rings.push(ring);
      }
      out.push(rings);
    } else throw new Error(`${path}: tipo de geometría ${type} no soportado`);
    o = r + len;
  }
  return out;
}

/** Área con signo de un anillo (positiva en sentido antihorario). */
export const signedArea = (ring) => {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  return s / 2;
};

/**
 * Anillos de un registro → polígonos [exterior, ...huecos]: cada anillo exterior (sentido horario en el shapefile) junta los huecos que
 * le siguen. Sirve en cualquier sistema de coordenadas (el sentido no cambia al pasar de UTM a grados).
 */
export function groupRings(rings) {
  const polys = [];
  for (const r of rings) {
    if (r.length < 4) continue;
    if (signedArea(r) <= 0 || !polys.length) polys.push([r]);
    else polys[polys.length - 1].push(r);
  }
  return polys;
}

/** UTM sur → [longitud, latitud] (GRS 1980). `zone`: 18 o 19 en Chile continental. */
export function utmSouthToLonLat(x, y, zone) {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const k0 = 0.9996;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const xx = x - 500000;
  const yy = y - 10000000;
  const m = yy / k0;
  const mu = m / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 =
    mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) + ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const n1 = a / Math.sqrt(1 - e2 * sin1 * sin1);
  const t1 = tan1 * tan1;
  const c1 = ep2 * cos1 * cos1;
  const r1 = (a * (1 - e2)) / (1 - e2 * sin1 * sin1) ** 1.5;
  const d = xx / (n1 * k0);
  const lat =
    phi1 - ((n1 * tan1) / r1) * ((d * d) / 2 - ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4) / 24 + ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d ** 6) / 720);
  const lon = (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d ** 5) / 120) / cos1;
  return [((zone - 1) * 6 - 180 + 3) + (lon * 180) / Math.PI, (lat * 180) / Math.PI];
}
