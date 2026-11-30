import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useSettings } from '@/core/settings/settings';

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
  download(o: { lang: string; url: string; sha256?: string }): Promise<void>;
  remove(o: { lang: string }): Promise<void>;
  start(o: { lang: string; grammar: string[]; timeoutMs?: number }): Promise<void>;
  stop(): Promise<void>;
  addListener(ev: 'result', fn: (r: { text: string; conf: number }) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'timeout' | 'stopped', fn: () => void): Promise<PluginListenerHandle>;
  addListener(ev: 'error', fn: (r: { message: string }) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'progress', fn: (r: { percent: number }) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'partial', fn: (r: { text: string }) => void): Promise<PluginListenerHandle>;
}

export const Vosk = registerPlugin<VoskPlugin>('Vosk');

/** Modelos por idioma (descarga aparte; https://alphacephei.com/vosk/models, Apache-2.0, consultado el 2026-11-28). */
export const VOSK_MODELS = {
  es: {
    file: 'vosk-model-small-es-0.42.zip',
    /** Respaldo: el sitio oficial (el mismo archivo; Last-Modified 2022-08-21). */
    url: 'https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip',
    sha256: '09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f',
    mb: 39,
  },
} as const;
export type VoiceLang = keyof typeof VOSK_MODELS;

/** Baja el modelo de un idioma (descarga aparte, decisión del dueño), avisando el avance de 0 a 100. */
/**
 * De dónde se baja: primero el servidor propio (`/api/voice/…`, con su límite de ancho de banda: si responde 429 o no está, falla y se
 * pasa al siguiente) y después el sitio oficial. El plugin verifica el sha256 al terminar: un archivo cortado o distinto no se instala.
 */
export function voiceModelUrls(lang: VoiceLang, serverUrl: string | null | undefined): string[] {
  const m = VOSK_MODELS[lang];
  const base = serverUrl?.trim().replace(/\/+$/, '');
  return [...(base ? [`${base}/api/voice/${m.file}`] : []), m.url];
}

export async function downloadVoiceModel(lang: VoiceLang, onProgress: (percent: number) => void): Promise<void> {
  const h = await Vosk.addListener('progress', (r) => onProgress(r.percent));
  try {
    let last: unknown;
    for (const url of voiceModelUrls(lang, useSettings.getState().settings.serverUrl)) {
      try {
        onProgress(0);
        await Vosk.download({ lang, url, sha256: VOSK_MODELS[lang].sha256 });
        return;
      } catch (e) {
        last = e;
      }
    }
    throw last;
  } finally {
    void h.remove();
  }
}

/** ¿Hay reconocimiento de voz en esta plataforma? (solo la APK de Android). */
export const voiceModelsAvailable = () => Capacitor.getPlatform() === 'android';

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
export type VoiceMeaning =
  | { kind: 'command'; command: VoiceCommand }
  | { kind: 'option'; index: number }
  /** Una herramienta de la pantalla (hoy el metrónomo de RCP): sus frases las pone ella (`extra` en buildGrammar). */
  | { kind: 'tool'; action: string };

/** Palabras que solas no distinguen una opción de otra. */
const STOPWORDS_ES = new Set(
  'el la los las un una unos unas de del al a o y e u en con sin por para que se su sus es lo le les me te mi tu ya muy hay está son'.split(' '),
);

/** Partes de una opción que sirven como respuesta parcial: palabras sueltas (de 4 letras o más) y tramos de hasta 3 palabras que no
 * terminan en una palabra vacía («es seguro», «brazo o pierna»). Si la opción empieza con «sí» o «no», eso solo también vale. */
function partials(label: string): string[] {
  const w = label.split(' ').filter(Boolean);
  const out = new Set<string>();
  if (w[0] === 'sí' || w[0] === 'si' || w[0] === 'no') out.add(w[0] === 'si' ? 'sí' : w[0]);
  for (let i = 0; i < w.length; i++)
    for (let n = 1; n <= 3 && i + n <= w.length; n++) {
      const part = w.slice(i, i + n);
      // Puede empezar con una palabra vacía («es seguro») pero no terminar en una («a la» metía «la» y se confundía con «no»).
      if (STOPWORDS_ES.has(part[n - 1]!)) continue;
      if (n === 1 && part[0]!.length < 4) continue;
      out.add(part.join(' '));
    }
  return [...out];
}

/**
 * Frases que valen en una pantalla: los comandos, cada opción completa, sus partes que no están en otra opción (respuesta parcial:
 * «seguro» por «Sí, es seguro»), «sí» / «no» en las respuestas marcadas y «opción uno», «opción dos»…
 */
export function buildGrammar(options: VoiceOption[], extra: Record<string, string> = {}): Map<string, VoiceMeaning> {
  const m = new Map<string, VoiceMeaning>();
  for (const [phrase, command] of Object.entries(COMMANDS_ES)) m.set(phrase, { kind: 'command', command });
  for (const [phrase, action] of Object.entries(extra)) if (!m.has(phrase)) m.set(phrase, { kind: 'tool', action });
  const labels = options.map((o) => normalize(o.label));
  options.forEach((o, index) => {
    const label = labels[index]!;
    if (label && !m.has(label)) m.set(label, { kind: 'option', index });
    if (o.answer === 'yes' && !m.has('sí')) m.set('sí', { kind: 'option', index });
    if (o.answer === 'no' && !m.has('no')) m.set('no', { kind: 'option', index });
    // Las opciones se leen numeradas («1. Sí, es seguro.»): vale el número solo o «opción uno».
    if (options.length > 1 && index < NUMBERS_ES.length) {
      m.set(`opción ${NUMBERS_ES[index]}`, { kind: 'option', index });
      if (!m.has(NUMBERS_ES[index]!)) m.set(NUMBERS_ES[index]!, { kind: 'option', index });
    }
  });
  // Respuestas parciales: solo las partes de UNA opción (si está en dos, no se sabe cuál es) y que no choquen con un comando.
  const owners = new Map<string, Set<number>>();
  labels.forEach((label, index) => {
    for (const part of partials(label)) {
      if (!owners.has(part)) owners.set(part, new Set());
      owners.get(part)!.add(index);
    }
  });
  for (const [part, who] of owners) if (who.size === 1 && !m.has(part)) m.set(part, { kind: 'option', index: [...who][0]! });
  return m;
}

/** Mientras la app lee: solo se escucha para cortar e ir a la pregunta (pocas frases: el propio texto leído casi nunca las dice). */
export function skipGrammar(extra: Record<string, string> = {}): Map<string, VoiceMeaning> {
  const m = new Map<string, VoiceMeaning>([
    ['saltear', { kind: 'command', command: 'question' }],
    ['pregunta', { kind: 'command', command: 'question' }],
  ]);
  // Las de la herramienta también valen mientras lee («empezar» el metrónomo sin esperar a que termine de leer el paso).
  for (const [phrase, action] of Object.entries(extra)) if (!m.has(phrase)) m.set(phrase, { kind: 'tool', action });
  return m;
}

/** Mientras la app pide la confirmación: solo «confirmo» y «cancelar» (las palabras que la voz corta nunca dice). */
export function bargeConfirmGrammar(): Map<string, VoiceMeaning> {
  return new Map<string, VoiceMeaning>([
    ['confirmo', { kind: 'command', command: 'confirm' }],
    ['cancelar', { kind: 'command', command: 'cancel' }],
  ]);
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

const UNITS_ES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'];
const TEENS_ES = ['diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve'];
const TWENTIES_ES = ['veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const TENS_ES = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const HUNDREDS_ES = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function under100Es(n: number): string {
  if (n < 10) return UNITS_ES[n]!;
  if (n < 20) return TEENS_ES[n - 10]!;
  if (n < 30) return TWENTIES_ES[n - 20]!;
  const u = n % 10;
  return TENS_ES[Math.floor(n / 10)]! + (u ? ` y ${UNITS_ES[u]}` : '');
}

/**
 * Cómo se puede decir un número de teléfono corto en español: con palabras («novecientos once», «ciento siete», «cien») y cifra por cifra
 * («nueve uno uno»). Los de más de 4 cifras devuelven nada: se piden por su nombre («llamar toxicología»).
 */
export function numberPhrasesEs(number: string): string[] {
  const digits = number.replace(/\D/g, '');
  if (!digits || digits.length > 4) return [];
  const out = [digits.split('').map((d) => UNITS_ES[Number(d)]!).join(' ')];
  if (digits.length === 3 && digits[0] !== '0') {
    const n = Number(digits);
    const rest = n % 100;
    out.unshift(n === 100 ? 'cien' : [HUNDREDS_ES[Math.floor(n / 100)]!, rest ? under100Es(rest) : ''].filter(Boolean).join(' '));
  }
  return out;
}
