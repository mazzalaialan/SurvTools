/**
 * Geometría común de los límites de 2.º nivel (`limites-<país>.json`): simplificar contornos y calcular vecinos. La usan
 * tools/fauna-data/departments.mjs (Argentina, IGN), tools/fauna-data/build.mjs (vecinos) y tools/fauna-data/limits-cl.mjs (Chile, BCN).
 */

/** Grados: ~1 km, alcanza para un mapa de una provincia en el celular. */
export const TOLERANCE = 0.01;
/** Islas y anillos más chicos que esto (grados²) no se dibujan. */
export const MIN_AREA = 0.0004;
const r3 = (n) => Math.round(n * 1000) / 1000;

function perpDist([x, y], [x1, y1], [x2, y2]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  if (len === 0) return Math.hypot(x - x1, y - y1);
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

/** Douglas-Peucker. */
export function simplify(points, tolerance = TOLERANCE) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0;
    let index = -1;
    for (let i = a + 1; i < b; i++) {
      const d = perpDist(points[i], points[a], points[b]);
      if (d > max) [max, index] = [d, i];
    }
    if (max > tolerance) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

export const area = (ring) =>
  Math.abs(
    ring.reduce((s, [x1, y1], i) => {
      const [x2, y2] = ring[(i + 1) % ring.length];
      return s + x1 * y2 - x2 * y1;
    }, 0),
  ) / 2;

/** Anillos exteriores [[lon, lat], …] → anillos simplificados y planos [lon, lat, …], sin las islas chicas. */
export function simplifyRings(all) {
  const big = all.filter((r) => area(r) >= MIN_AREA);
  // Una zona hecha solo de islas chicas (p. ej. en el Delta) conserva al menos la más grande.
  const keep = big.length ? big : [[...all].sort((a, b) => area(b) - area(a))[0]];
  return keep
    .map((r) => simplify(r, TOLERANCE))
    .filter((r) => r.length >= 4)
    .map((r) => r.flatMap(([lon, lat]) => [r3(lon), r3(lat)]));
}

/**
 * Vecinos de cada zona de 2.º nivel (también de otra región): las que tienen algún vértice a menos de ~2,5 km (los contornos están
 * simplificados a ~1 km). Sirven para «Fauna en mi zona» cuando una zona no tiene registros. `regions`: [{ name, depts: [{ name, rings }] }];
 * agrega `neighbors: ["Región|Zona", …]` a cada zona.
 */
export function addNeighbors(regions) {
  const all = regions.flatMap((p) => (p.depts ?? []).map((d) => ({ p: p.name, d })));
  const NEAR = 0.025;
  for (const a of all) {
    let w = 180, e = -180, s = 90, n = -90;
    for (const r of a.d.rings) for (let i = 0; i < r.length; i += 2) { w = Math.min(w, r[i]); e = Math.max(e, r[i]); s = Math.min(s, r[i + 1]); n = Math.max(n, r[i + 1]); }
    a.box = [w - NEAR, s - NEAR, e + NEAR, n + NEAR];
  }
  const touch = (a, b) => {
    for (const ra of a.d.rings)
      for (let i = 0; i < ra.length; i += 2)
        for (const rb of b.d.rings)
          for (let j = 0; j < rb.length; j += 2) if (Math.abs(ra[i] - rb[j]) < NEAR && Math.abs(ra[i + 1] - rb[j + 1]) < NEAR) return true;
    return false;
  };
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i], c = all[j];
      if (a.box[0] > c.box[2] || c.box[0] > a.box[2] || a.box[1] > c.box[3] || c.box[1] > a.box[3]) continue;
      if (!touch(a, c)) continue;
      (a.d.neighbors ??= []).push(`${c.p}|${c.d.name}`);
      (c.d.neighbors ??= []).push(`${a.p}|${a.d.name}`);
    }
}
