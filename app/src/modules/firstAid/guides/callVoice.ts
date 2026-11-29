import { numberPhrasesEs } from '@/core/speech/voiceAnswer';
import type { CallKey } from './types';

/** Cómo se nombra cada número al pedirlo por voz («llamar ambulancia»): sirve también para los largos (0800…). */
const CALL_WORDS_ES: Record<CallKey, string[]> = {
  emergency: ['emergencias', 'emergencia'],
  same: ['ambulancia'],
  fire: ['bomberos'],
  poison: ['toxicología', 'intoxicaciones'],
  poisonKids: ['toxicología infantil'],
  burns: ['quemados'],
};

/** La acción de llamar a un número (la ejecuta useVoiceAnswers, siempre después de «confirmo»). */
export const CALL_PREFIX = 'call:';

/**
 * Frases para llamar a los números que muestra ESTE paso: «llamar 911» (dicho «llamar novecientos once» o «llamar nueve uno uno»),
 * «llamar al 911» y «llamar ambulancia». Solo los de la pantalla, así no se puede marcar un número que la guía no indica.
 */
export function callPhrasesEs(calls: { key: CallKey; number: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of calls) {
    const action = CALL_PREFIX + c.number;
    for (const n of numberPhrasesEs(c.number)) {
      out[`llamar ${n}`] = action;
      out[`llamar al ${n}`] = action;
    }
    for (const w of CALL_WORDS_ES[c.key] ?? []) {
      out[`llamar ${w}`] ??= action;
      out[`llamar a ${w}`] ??= action;
      out[`llamar a la ${w}`] ??= action;
      out[`llamar a los ${w}`] ??= action;
    }
  }
  // Con un solo número, «llamar» solo también vale.
  if (calls.length === 1) out['llamar'] = CALL_PREFIX + calls[0]!.number;
  return out;
}
