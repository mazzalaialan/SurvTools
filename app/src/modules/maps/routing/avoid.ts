import { edgePoints, edgesInBox, type RouteGraph } from './graph';

/**
 * Esquivar zonas (punto 24, decisión del dueño del 2026-12-13: los barrios populares, a 100, 200 o 500 m, 200 por defecto). Cada arista
 * que pasa a menos de `marginM` de un polígono (o lo cruza) cuesta AVOID_FACTOR veces su tiempo: no se prohíbe, así que si el destino está
 * adentro o no hay otro camino la ruta sale igual (y `penalizedMeters` dice cuánto pasa cerca).
 *
 * Las autopistas y autovías (clases 0 y 1) no se penalizan nunca (decisión del dueño del 2026-12-13): suele haber barrios al costado,
 * pero en ellas no se para, y esquivarlas por calles comunes es más riesgoso. Medido con AMBA: Obelisco → Ezeiza pasaba de 26 a 54 min.
 */

export const AVOID_FACTOR = 20;
export const AVOID_MARGINS = [100, 200, 500] as const;
export const DEFAULT_AVOID_MARGIN = 200;

const M_PER_DEG = 111_320;

/** Polígono como anillo exterior de GeoJSON ([lon, lat]); los agujeros no se usan (se esquiva el barrio entero). */
export type Ring = [number, number][];

/** El factor de cada arista (1 lejos de las zonas). */
export function zonePenalty(g: RouteGraph, rings: Ring[], marginM: number, factor = AVOID_FACTOR): Float32Array {
  const pen = new Float32Array(g.e).fill(1);
  for (const ring of rings) {
    if (ring.length < 3) continue;
    let la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
    for (const [lo, la] of ring) (la0 = Math.min(la0, la)), (la1 = Math.max(la1, la)), (lo0 = Math.min(lo0, lo)), (lo1 = Math.max(lo1, lo));
    const k = Math.cos((((la0 + la1) / 2) * Math.PI) / 180);
    const dLat = marginM / M_PER_DEG, dLon = marginM / (M_PER_DEG * k);
    // Todo en metros planos alrededor del polígono.
    const xy = (la: number, lo: number): [number, number] => [lo * M_PER_DEG * k, la * M_PER_DEG];
    const poly = ring.map(([lo, la]) => xy(la, lo));
    edgesInBox(g, la0 - dLat, la1 + dLat, lo0 - dLon, lo1 + dLon, (e) => {
      if (pen[e] !== 1 || (g.flags[e]! & 15) <= 1) return;
      const pts = edgePoints(g, e).map(([la, lo]) => xy(la, lo));
      for (let i = 0; i < pts.length; i++) {
        if (inside(pts[i]!, poly) || (i > 0 && nearPoly(pts[i - 1]!, pts[i]!, poly, marginM))) {
          pen[e] = factor;
          return;
        }
      }
    });
  }
  return pen;
}

/** En la búsqueda por jerarquía, las calles comunes a menos de esto de un barrio se pueden usar para rodearlo. */
export const ZONE_MINOR_M = 1000;

/**
 * 1 en las aristas a menos de `marginM` de alguna zona. shortcut: mide contra el rectángulo de cada polígono (agranda un poco la zona,
 * solo suma calles); si hiciera falta exacto, usar inside/nearPoly como zonePenalty, que en el teléfono tarda varias veces más.
 */
export function nearZones(g: RouteGraph, rings: Ring[], marginM: number): Uint8Array {
  const near = new Uint8Array(g.e);
  for (const ring of rings) {
    if (ring.length < 3) continue;
    let la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
    for (const [lo, la] of ring) (la0 = Math.min(la0, la)), (la1 = Math.max(la1, la)), (lo0 = Math.min(lo0, lo)), (lo1 = Math.max(lo1, lo));
    const dLat = marginM / M_PER_DEG, dLon = marginM / (M_PER_DEG * Math.cos((((la0 + la1) / 2) * Math.PI) / 180));
    edgesInBox(g, la0 - dLat, la1 + dLat, lo0 - dLon, lo1 + dLon, (e) => void (near[e] = 1));
  }
  return near;
}

type P = [number, number];

function inside(p: P, poly: P[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

function nearPoly(a: P, b: P, poly: P[], m: number): boolean {
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (segSegDist(a, b, poly[j]!, poly[i]!) <= m) return true;
  return false;
}

function ptSeg(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const u = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
}

const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function segSegDist(a: P, b: P, c: P, d: P): number {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));
}
