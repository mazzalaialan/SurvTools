/**
 * Dibujos de «Anclajes para el refugio» (decisión del dueño, 2026-12-02): hombre muerto en nieve, ángulo de la estaca, atar a una
 * piedra grande y estaca en T en nieve. Mismas convenciones que `ShelterFigure.tsx` (viewBox 0 0 240 160, colores del tema).
 */
import type { ReactElement } from 'react';

export const ANCHOR_FIGURES: Record<string, () => ReactElement> = {};

export function AnchorFigure({ id }: { id: string }) {
  const Fig = ANCHOR_FIGURES[id];
  if (!Fig) return null;
  return (
    <svg viewBox="0 0 240 160" className="fire-svg" role="img" aria-hidden data-testid={`anchor-svg-${id}`}>
      <Fig />
    </svg>
  );
}

export const hasAnchorFigure = (id: string) => id in ANCHOR_FIGURES;
