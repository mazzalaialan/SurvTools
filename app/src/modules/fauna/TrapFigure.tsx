/**
 * Dibujos propios de las trampas de supervivencia (decisión del dueño, 2026-11-30: pasos numerados y dibujo propio, como los nudos y
 * Fuego, revisados por `vikarg-critico-dibujos`). Un dibujo por `id` de trampa (`traps-AR.json`); mientras no esté, no se muestra nada.
 * Mismas convenciones que `FireFigure` (viewBox 240×160, `currentColor` y los colores `--fire-*`, legibles en los tres temas, sin texto).
 */
import type { ReactElement } from 'react';

const FIGURES: Record<string, () => ReactElement> = {};

export function TrapFigure({ id, small = false }: { id: string; small?: boolean }) {
  const Fig = FIGURES[id];
  if (!Fig) return null;
  return (
    <svg viewBox="0 0 240 160" className={small ? 'fire-svg fire-svg-small' : 'fire-svg'} role="img" aria-hidden={small} data-testid={`trap-svg-${id}`}>
      <Fig />
    </svg>
  );
}

export const hasTrapFigure = (id: string) => id in FIGURES;
