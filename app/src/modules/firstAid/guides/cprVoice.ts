/**
 * Puente entre la respuesta por voz de la guía y el metrónomo de RCP: el metrónomo, mientras está en pantalla, deja acá sus controles y la
 * voz los usa («empezar», «parar», «cambiar ritmo», «pitido»…). Quien hace RCP tiene las dos manos en el pecho: la voz le ahorra soltar.
 * Cada control devuelve el nombre de lo elegido, para decirlo en voz alta.
 */
export type CprAction =
  | 'start'
  | 'stop'
  | 'nextRhythm'
  | 'rhythm:queen'
  | 'rhythm:beegees'
  | 'rhythm:min'
  | 'rhythm:max'
  | 'nextSound'
  | 'sound:beep'
  | 'sound:groove'
  | 'sound:both'
  | 'sound:off'
  | 'vibrate';

export interface CprControls {
  isOn(): boolean;
  /** Hace la acción; devuelve qué decir (vacío si el propio sonido ya avisa, como al empezar). */
  run(action: CprAction): string;
}

/**
 * Frases en español → acción. Sin «más rápido» / «más lento» (son de la velocidad de la voz) y con los números dichos en palabras, que el
 * modelo conoce («queen» y «bee gees» no están en su vocabulario).
 */
export const CPR_PHRASES_ES: Record<string, CprAction> = {
  empezar: 'start',
  arrancar: 'start',
  parar: 'stop',
  pausa: 'stop',
  'cambiar ritmo': 'nextRhythm',
  'otro ritmo': 'nextRhythm',
  'ciento diez': 'rhythm:queen',
  'ciento tres': 'rhythm:beegees',
  cien: 'rhythm:min',
  mínimo: 'rhythm:min',
  'ciento veinte': 'rhythm:max',
  máximo: 'rhythm:max',
  'cambiar sonido': 'nextSound',
  'otro sonido': 'nextSound',
  pitido: 'sound:beep',
  'base rítmica': 'sound:groove',
  base: 'sound:groove',
  'los dos': 'sound:both',
  'sin sonido': 'sound:off',
  silencio: 'sound:off',
  vibrar: 'vibrate',
  vibración: 'vibrate',
};

let current: CprControls | null = null;

export function setCprControls(c: CprControls | null): void {
  current = c;
}

export function cprControls(): CprControls | null {
  return current;
}
