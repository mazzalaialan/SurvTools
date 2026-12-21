const r5 = (n) => Math.round(n * 1e5) / 1e5;

/**
 * Rectángulo de una pista: sus dos puntos más alejados (las cabeceras, en una línea o en un polígono) se estiran `ext` metros por
 * cada punta sobre el eje y `half` metros a cada lado. Plano local (equirectangular): para unos km alcanza.
 * shortcut: en una pista dibujada como polígono toma la diagonal (desvío de ~1°, menos de 100 m en la punta); si hiciera falta, usar el eje.
 */
export function runwayBox(pts, ext, half) {
  let a = pts[0], b = pts[0], best = -1;
  for (const p of pts) for (const q of pts) {
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
    if (d > best) [a, b, best] = [p, q, d];
  }
  const kx = 111_320 * Math.cos((a[1] * Math.PI) / 180), ky = 110_540;
  const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky;
  const len = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / len, dy / len];
  const at = (s, w) => [r5(a[0] + (ux * s - uy * w) / kx), r5(a[1] + (uy * s + ux * w) / ky)];
  return [at(-ext, -half), at(len + ext, -half), at(len + ext, half), at(-ext, half), at(-ext, -half)];
}

/** Cabeceras de una pista dibujada como rectángulo (4 esquinas y la de cierre): los puntos medios de los dos lados cortos. */
export function runwayEnds(ring) {
  const [a, b, c, d] = ring;
  const d2 = (p, q) => ((p[0] - q[0]) * Math.cos((p[1] * Math.PI) / 180)) ** 2 + (p[1] - q[1]) ** 2;
  const mid = (p, q) => [r5((p[0] + q[0]) / 2), r5((p[1] + q[1]) / 2)];
  return d2(a, b) < d2(b, c) ? [...mid(a, b), ...mid(c, d)] : [...mid(b, c), ...mid(d, a)];
}
