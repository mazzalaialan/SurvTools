import { describe, expect, it } from 'vitest';
import { buildGrammar, interpret } from '@/core/speech/voiceAnswer';
import { callPhrasesEs } from './callVoice';

describe('llamar por voz', () => {
  const calls = [
    { key: 'emergency' as const, number: '911' },
    { key: 'same' as const, number: '107' },
    { key: 'poison' as const, number: '0800-333-0160' },
  ];
  const g = buildGrammar([], callPhrasesEs(calls));

  it('por número (con palabras o cifra por cifra) y por nombre', () => {
    expect(interpret('llamar novecientos once', 0.9, g)).toEqual({ kind: 'tool', action: 'call:911' });
    expect(interpret('llamar al nueve uno uno', 0.9, g)).toEqual({ kind: 'tool', action: 'call:911' });
    expect(interpret('llamar emergencia', 0.9, g)).toEqual({ kind: 'tool', action: 'call:911' });
    expect(interpret('llamar a emergencias', 0.9, g)).toEqual({ kind: 'tool', action: 'call:911' });
    expect(interpret('llamar ciento siete', 0.9, g)).toEqual({ kind: 'tool', action: 'call:107' });
    expect(interpret('llamar a la ambulancia', 0.9, g)).toEqual({ kind: 'tool', action: 'call:107' });
    // Los largos, solo por nombre.
    expect(interpret('llamar toxicología', 0.9, g)).toEqual({ kind: 'tool', action: 'call:0800-333-0160' });
  });

  it('solo los números del paso, y «llamar» solo cuando hay uno', () => {
    expect(interpret('llamar bomberos', 0.9, g)).toBeNull();
    expect(interpret('llamar', 0.9, g)).toBeNull();
    const one = buildGrammar([], callPhrasesEs([{ key: 'emergency', number: '911' }]));
    expect(interpret('llamar', 0.9, one)).toEqual({ kind: 'tool', action: 'call:911' });
  });
});
