import { describe, expect, it } from 'vitest';
import { bargeConfirmGrammar, buildGrammar, numberPhrasesEs, voiceModelUrls, confirmGrammar, grammarList, interpret, normalize, RATES, skipGrammar, step, VOLUMES } from './voiceAnswer';

describe('responder por voz', () => {
  const g = buildGrammar([
    { label: 'Sí, respira', answer: 'yes' },
    { label: 'No', answer: 'no' },
  ]);

  it('acepta solo frases exactas con confianza alta', () => {
    expect(interpret('sí', 0.95, g)).toEqual({ kind: 'option', index: 0 });
    expect(interpret('sí respira', 0.9, g)).toEqual({ kind: 'option', index: 0 });
    expect(interpret('no', 0.9, g)).toEqual({ kind: 'option', index: 1 });
    expect(interpret('más rápido', 0.9, g)).toEqual({ kind: 'command', command: 'faster' });
    // Secuencias sueltas y palabras desconocidas no se toman (en la prueba, «no saltear» salía de «no sé qué hacer»).
    expect(interpret('no saltear', 0.99, g)).toBeNull();
    expect(interpret('[unk] sí', 0.99, g)).toBeNull();
    expect(interpret('sí', 0.5, g)).toBeNull();
    expect(interpret('', 1, g)).toBeNull();
  });

  it('no mete palabras cortas sueltas en la gramática', () => {
    const list = grammarList(g);
    expect(list).toContain('[unk]');
    expect(list).not.toContain('a la pregunta');
    expect(list).toContain('pregunta');
  });

  it('acepta respuestas parciales que distinguen una sola opción', () => {
    const g2 = buildGrammar([
      { label: 'Sí, es seguro', answer: 'yes' },
      { label: 'No', answer: 'no' },
    ]);
    expect(interpret('seguro', 0.9, g2)).toEqual({ kind: 'option', index: 0 });
    expect(interpret('es seguro', 0.9, g2)).toEqual({ kind: 'option', index: 0 });
    expect(interpret('sí', 0.9, g2)).toEqual({ kind: 'option', index: 0 });
    expect(interpret('opción dos', 0.9, g2)).toEqual({ kind: 'option', index: 1 });
    expect(interpret('uno', 0.9, g2)).toEqual({ kind: 'option', index: 0 });
    expect(grammarList(g2)).not.toContain('es');
    // Una palabra que está en dos opciones no sirve para elegir.
    const g3 = buildGrammar([{ label: 'Sangra poco' }, { label: 'Sangra mucho' }, { label: 'No sangra' }]);
    expect(interpret('sangra', 0.9, g3)).toBeNull();
    expect(interpret('poco', 0.9, g3)).toEqual({ kind: 'option', index: 0 });
    expect(grammarList(buildGrammar([{ label: 'Con sol' }, { label: 'Sin luz' }]))).not.toContain('sol'); // menos de 4 letras sola
    expect(grammarList(buildGrammar([{ label: 'Con sol' }, { label: 'Sin luz' }]))).not.toContain('con');
    expect(interpret('sangra poco', 0.9, g3)).toEqual({ kind: 'option', index: 0 });
    expect(interpret('mucho', 0.9, g3)).toEqual({ kind: 'option', index: 1 });
    expect(interpret('no', 0.9, g3)).toEqual({ kind: 'option', index: 2 });
  });

  it('las frases de una herramienta (metrónomo) valen en la pantalla y mientras lee, sin pisar los comandos', () => {
    const tool = { empezar: 'start', parar: 'stop', 'cambiar ritmo': 'nextRhythm', repetir: 'pisado' };
    const gt = buildGrammar([{ label: 'Sí', answer: 'yes' }, { label: 'No', answer: 'no' }], tool);
    expect(interpret('empezar', 0.9, gt)).toEqual({ kind: 'tool', action: 'start' });
    expect(interpret('cambiar ritmo', 0.9, gt)).toEqual({ kind: 'tool', action: 'nextRhythm' });
    expect(interpret('repetir', 0.9, gt)).toEqual({ kind: 'command', command: 'repeat' });
    expect(interpret('parar', 0.9, skipGrammar(tool))).toEqual({ kind: 'tool', action: 'stop' });
  });

  it('mientras lee, solo se puede saltear a la pregunta', () => {
    const s = skipGrammar();
    expect(interpret('saltear', 0.9, s)).toEqual({ kind: 'command', command: 'question' });
    expect(interpret('pregunta', 0.9, s)).toEqual({ kind: 'command', command: 'question' });
    expect(interpret('sí', 0.9, s)).toBeNull();
  });

  it('con más de dos opciones vale «opción N»', () => {
    const g3 = buildGrammar([{ label: 'Brazo o pierna' }, { label: 'Cabeza' }, { label: 'Pecho o panza (abdomen)' }]);
    expect(interpret('opción tres', 0.9, g3)).toEqual({ kind: 'option', index: 2 });
    expect(interpret('brazo o pierna', 0.9, g3)).toEqual({ kind: 'option', index: 0 });
    expect(normalize('Pecho o panza (abdomen)')).toBe('pecho o panza abdomen');
  });

  it('mientras pide la confirmación solo valen «confirmo» y «cancelar» (no «sí» / «no», que la voz repite)', () => {
    const b = bargeConfirmGrammar();
    expect(interpret('confirmo', 0.9, b)).toEqual({ kind: 'command', command: 'confirm' });
    expect(interpret('cancelar', 0.9, b)).toEqual({ kind: 'command', command: 'cancel' });
    expect(interpret('no', 0.9, b)).toBeNull();
    expect(interpret('sí', 0.9, b)).toBeNull();
  });

  it('confirmar y cancelar', () => {
    const c = confirmGrammar();
    expect(interpret('confirmo', 0.9, c)).toEqual({ kind: 'command', command: 'confirm' });
    expect(interpret('no', 0.9, c)).toEqual({ kind: 'command', command: 'cancel' });
    expect(interpret('más rápido', 0.9, c)).toBeNull();
  });

  it('velocidad y volumen de a pasos, sin pasarse', () => {
    expect(step(RATES, 0.95, 1)).toBe(1.2);
    expect(step(RATES, 1.5, 1)).toBe(1.5);
    expect(step(RATES, 0.8, -1)).toBe(0.8);
    expect(step(VOLUMES, 1, -1)).toBe(0.7);
    expect(step(RATES, 1, 1)).toBe(1.2);
  });
});

describe('números de teléfono dichos en voz', () => {
  it('con palabras y cifra por cifra', () => {
    expect(numberPhrasesEs('911')).toEqual(['novecientos once', 'nueve uno uno']);
    expect(numberPhrasesEs('107')).toEqual(['ciento siete', 'uno cero siete']);
    expect(numberPhrasesEs('100')).toEqual(['cien', 'uno cero cero']);
    expect(numberPhrasesEs('132')).toEqual(['ciento treinta y dos', 'uno tres dos']);
    expect(numberPhrasesEs('1722')).toEqual(['uno siete dos dos']);
    expect(numberPhrasesEs('0800-333-0160')).toEqual([]);
  });
});

describe('de dónde se baja el modelo de voz', () => {
  it('primero el servidor propio, después el sitio oficial', () => {
    expect(voiceModelUrls('es', 'https://mi.servidor/')).toEqual(['https://mi.servidor/api/voice/vosk-model-small-es-0.42.zip', 'https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip']);
    expect(voiceModelUrls('es', null)).toEqual(['https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip']);
  });
});
