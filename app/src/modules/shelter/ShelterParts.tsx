/**
 * Piezas comunes de los dibujos de Refugios (para que se vean como una familia). Vista de costado o de tres cuartos, suelo abajo
 * (y ≈ 130 en el `viewBox 0 0 240 160`), viento desde la izquierda. Colores del tema, contornos con `currentColor`.
 */
export const TARP = 'var(--shelter-tarp)';
export const SNOW = 'var(--shelter-snow)';
export const WOOD = 'var(--fire-wood)';
export const GROUND = 'var(--fire-ground)';

/** Línea del suelo. */
export function Ground({ y = 130 }: { y?: number }) {
  return <line x1={8} y1={y} x2={232} y2={y} stroke={GROUND} strokeWidth={3} strokeLinecap="round" />;
}

/** Tronco de árbol vertical (de costado), de `top` a `y`. */
export function Trunk({ x, top = 20, y = 130, w = 10 }: { x: number; top?: number; y?: number; w?: number }) {
  return <rect x={x - w / 2} y={top} width={w} height={y - top} fill={WOOD} stroke="currentColor" strokeWidth={2} rx={2} />;
}

/** Cuerda fina (cumbrera, vientos). */
export function Cord({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={1.4} strokeDasharray="0" />;
}

/** Estaca clavada en el suelo, inclinada hacia afuera. */
export function Stake({ x, y = 130, lean = 0 }: { x: number; y?: number; lean?: number }) {
  return <line x1={x} y1={y + 6} x2={x + lean} y2={y - 6} stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" />;
}

/** Lona: un polígono con el color del tarp y borde. `points` como en SVG. */
export function Tarp({ points, shade = false }: { points: string; shade?: boolean }) {
  return <polygon points={points} fill={TARP} fillOpacity={shade ? 0.6 : 1} stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />;
}

/** Flechas de viento (desde la izquierda). */
export function Wind({ x = 14, y = 50 }: { x?: number; y?: number }) {
  return (
    <g stroke="currentColor" strokeWidth={1.8} fill="none" strokeLinecap="round" opacity={0.75}>
      {[0, 12, 24].map((d) => (
        <path key={d} d={`M${x},${y + d} h22 m-6,-4 l6,4 l-6,4`} />
      ))}
    </g>
  );
}
