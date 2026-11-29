import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Responder la guía de primeros auxilios EN VOZ ALTA, sin conexión (Vosk; plugin nativo en android/.../VoskPlugin.java).
 * Prototipo experimental, solo en la APK y en español. Las reglas salen de la prueba del 2026-11-28
 * (docs/investigaciones/guia-respuesta-por-voz.md, «Prueba real del modelo de español»):
 *  - gramática cerrada: solo las frases de la pantalla y los comandos;
 *  - se acepta solo si lo oído es EXACTAMENTE una frase de la gramática y la confianza mínima es ≥ 0,8;
 *  - una respuesta (o «atrás») nunca avanza sin «confirmo»: los comandos de lectura sí, porque equivocarse ahí no hace daño.
 */

export interface VoskPlugin {
  status(o: { lang: string }): Promise<{ downloaded: boolean; mic: boolean }>;
  download(o: { lang: string; url: string }): Promise<void>;
  remove(o: { lang: string }): Promise<void>;
  start(o: { lang: string; grammar: string[]; timeoutMs?: number }): Promise<void>;
  stop(): Promise<void>;
  addListener(ev: 'result', fn: (r: { text: string; conf: number }) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'timeout' | 'stopped', fn: () => void): Promise<PluginListenerHandle>;
  addListener(ev: 'error', fn: (r: { message: string }) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'progress', fn: (r: { percent: number }) => void): Promise<PluginListenerHandle>;
}

export const Vosk = registerPlugin<VoskPlugin>('Vosk');

/** Modelos por idioma (descarga aparte; https://alphacephei.com/vosk/models, Apache-2.0, consultado el 2026-11-28). */
export const VOSK_MODELS = {
  es: { url: 'https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip', mb: 39 },
} as const;
export type VoiceLang = keyof typeof VOSK_MODELS;

/** ¿Se puede responder por voz en este idioma y plataforma? (solo la APK de Android y, por ahora, español). */
export function voiceAnswerSupported(lang: string): lang is VoiceLang {
  return Capacitor.getPlatform() === 'android' && lang in VOSK_MODELS;
}

export const MIN_CONF = 0.8;

export type VoiceCommand = 'faster' | 'slower' | 'question' | 'louder' | 'quieter' | 'repeat' | 'back' | 'confirm' | 'cancel';

/** Comandos en español. Sin frases que dejen palabras cortas sueltas («a la pregunta» metía «la» y se confundía con «no»). */
const COMMANDS_ES: Record<string, VoiceCommand> = {
  'más rápido': 'faster',
  'más lento': 'slower',
  pregunta: 'question',
  saltear: 'question',
  'más fuerte': 'louder',
  'más bajo': 'quieter',
  repetir: 'repeat',
  atrás: 'back',
  confirmo: 'confirm',
  cancelar: 'cancel',
};
const NUMBERS_ES = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];

/** Texto en minúsculas, sin signos, con los espacios ordenados (las tildes se dejan: el vocabulario del modelo las tiene). */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[¿?¡!.,;:()«»"'…/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface VoiceOption {
  label: string;
  answer?: 'yes' | 'no';
}

/** Frase → qué significa, para una pantalla. */
export type VoiceMeaning = { kind: 'command'; command: VoiceCommand } | { kind: 'option'; index: number };

export function buildGrammar(options: VoiceOption[]): Map<string, VoiceMeaning> {
  const m = new Map<string, VoiceMeaning>();
  for (const [phrase, command] of Object.entries(COMMANDS_ES)) m.set(phrase, { kind: 'command', command });
  options.forEach((o, index) => {
    const label = normalize(o.label);
    if (label && !m.has(label)) m.set(label, { kind: 'option', index });
    if (o.answer === 'yes' && !m.has('sí')) m.set('sí', { kind: 'option', index });
    if (o.answer === 'no' && !m.has('no')) m.set('no', { kind: 'option', index });
    // Con más de dos opciones también vale «opción dos» (las opciones largas son difíciles de decir igual).
    if (options.length > 2 && index < NUMBERS_ES.length) m.set(`opción ${NUMBERS_ES[index]}`, { kind: 'option', index });
  });
  return m;
}

/** Gramática para confirmar: solo confirmar o cancelar (y «sí» / «no» como sinónimos). */
export function confirmGrammar(): Map<string, VoiceMeaning> {
  return new Map<string, VoiceMeaning>([
    ['confirmo', { kind: 'command', command: 'confirm' }],
    ['sí', { kind: 'command', command: 'confirm' }],
    ['cancelar', { kind: 'command', command: 'cancel' }],
    ['no', { kind: 'command', command: 'cancel' }],
  ]);
}

/** Lista para el reconocedor: las frases más «[unk]» (lo que no está en la gramática cae ahí y no se toma). */
export function grammarList(g: Map<string, VoiceMeaning>): string[] {
  return [...g.keys(), '[unk]'];
}

/** Qué significa lo oído, o `null` si no se acepta (no es exactamente una frase, o la confianza es baja). */
export function interpret(text: string, conf: number, g: Map<string, VoiceMeaning>): VoiceMeaning | null {
  if (conf < MIN_CONF) return null;
  const heard = normalize(text);
  if (!heard || heard.includes('[unk]') || heard.includes('unk')) return null;
  return g.get(heard) ?? null;
}

/** Velocidades y volúmenes de la voz, de a pasos. */
export const RATES = [0.8, 0.95, 1.2, 1.5];
export const VOLUMES = [0.4, 0.7, 1];
export function step(list: number[], current: number, dir: 1 | -1): number {
  let i = list.findIndex((x) => Math.abs(x - current) < 0.01);
  if (i === -1) i = list.findIndex((x) => x > current) - 1;
  if (i < 0) i = 0;
  return list[Math.max(0, Math.min(list.length - 1, i + dir))]!;
}
