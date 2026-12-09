import { create } from 'zustand';

/**
 * La marca de la línea de tiempo en el mapa (ver timeline.ts). Va en un estado aparte y el mapa lo escucha directo: al reproducir cambia ~30 veces
 * por segundo, y pasarlo por las propiedades de la pantalla del mapa la volvería a dibujar entera cada vez.
 */
export interface TimelineCursor {
  /** Dónde estabas, en [lon, lat]. */
  at: [number, number];
  /** Lo ya recorrido hasta ahí, por tramo, en [lon, lat]. */
  played: [number, number][][];
}

export const useTimelineCursor = create<{ cursor: TimelineCursor | null }>(() => ({ cursor: null }));
