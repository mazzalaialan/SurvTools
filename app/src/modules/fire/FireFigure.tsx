/**
 * Dibujos propios de la sección Fuego (decisión del dueño, 2026-11-30: los 16 en la primera versión, revisados por
 * `vikarg-critico-dibujos` contra fotos reales): las 9 formas de armar la fogata y las 7 de encender. Un dibujo por `id` de técnica
 * (`fire-AR.json`); mientras no esté, no se muestra nada.
 *
 * Convenciones (las mismas para los 16): SVG con `viewBox="0 0 240 160"`, trazos con `currentColor` y los colores de la app
 * (`var(--fire-wood)`, `var(--fire-flame)`, `var(--fire-tinder)`, `var(--fire-ground)`), legibles en los temas claro, oscuro y rojo
 * nocturno; sin texto adentro (los rótulos, si hacen falta, van en el paso).
 */
import type { ReactElement } from 'react';

const FIGURES: Record<string, () => ReactElement> = {};

export function FireFigure({ id, small = false }: { id: string; small?: boolean }) {
  const Fig = FIGURES[id];
  if (!Fig) return null;
  return (
    <svg viewBox="0 0 240 160" className={small ? 'fire-svg fire-svg-small' : 'fire-svg'} role="img" aria-hidden={small} data-testid={`fire-svg-${id}`}>
      <Fig />
    </svg>
  );
}

export const hasFireFigure = (id: string) => id in FIGURES;
