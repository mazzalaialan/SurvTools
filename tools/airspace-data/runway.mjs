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
