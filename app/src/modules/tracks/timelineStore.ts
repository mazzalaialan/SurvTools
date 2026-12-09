import { create } from 'zustand';

/**
 * La marca de la línea de tiempo en el mapa (ver timeline.ts). Va en un estado aparte y el mapa lo escucha directo: al reproducir cambia ~30 veces
 * por segundo, y pasarlo por las propiedades de la pantalla del mapa la volvería a dibujar entera cada vez.
 */
export type TimelineMode = 'full' | 'chase' | 'pano';

export interface TimelineCursor {
  /** Dónde estabas, en [lon, lat]. */
  at: [number, number];
  /** Lo ya recorrido hasta ahí, por tramo, en [lon, lat]. */
  played: [number, number][][];
  /**
   * `full`: el recorrido entero y el mapa quieto; `chase`: la cámara va detrás de la marca, inclinada, como el GPS del auto; `pano`: el recorrido
   * entero inclinado y con el relieve en 3D (y, con `orbit`, la cámara da vueltas despacio alrededor).
   */
  mode: TimelineMode;
  /** Rectángulo del recorrido [oeste, sur, este, norte], para encuadrarlo en la panorámica. */
  bounds: [number, number, number, number];
  orbit: boolean;
  /** Hacia dónde se iba (grados, ya suavizado), para girar la cámara en `chase`. */
  bearing: number | null;
  /** Alto (px) de la barra de la línea de tiempo sobre el mapa: la cámara desde atrás deja la marca en lo que queda libre. */
  inset: number;
}

export const useTimelineCursor = create<{ cursor: TimelineCursor | null }>(() => ({ cursor: null }));
