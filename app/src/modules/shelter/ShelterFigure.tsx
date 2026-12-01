/**
 * Dibujos propios de la sección Refugios (como Fuego y las trampas): un dibujo por `id` de refugio (`shelter-AR.json`), revisados por
 * `vikarg-critico-dibujos` contra fotos reales; mientras no esté, no se muestra nada. Están repartidos por grupo (con tarp, en nieve,
 * con lo que hay) y comparten las piezas de `ShelterParts.tsx`.
 *
 * Convenciones: SVG con `viewBox="0 0 240 160"`, trazos con `currentColor` y los colores de la app (`var(--shelter-tarp)`,
 * `var(--shelter-snow)`, `var(--fire-wood)`, `var(--fire-ground)`), legibles en los temas claro, oscuro y rojo nocturno; sin texto
 * adentro. El viento, cuando importa, viene siempre de la izquierda.
 */
import type { ReactElement } from 'react';
import { TARP_FIGURES } from './TarpFigures';
import { SNOW_FIGURES } from './SnowFigures';
import { OTHER_FIGURES } from './OtherFigures';

const FIGURES: Record<string, () => ReactElement> = { ...TARP_FIGURES, ...SNOW_FIGURES, ...OTHER_FIGURES };

export function ShelterFigure({ id, small = false }: { id: string; small?: boolean }) {
  const Fig = FIGURES[id];
  if (!Fig) return null;
  return (
    <svg viewBox="0 0 240 160" className={small ? 'fire-svg fire-svg-small' : 'fire-svg'} role="img" aria-hidden={small} data-testid={`shelter-svg-${id}`}>
      <Fig />
    </svg>
  );
}

export const hasShelterFigure = (id: string) => id in FIGURES;
