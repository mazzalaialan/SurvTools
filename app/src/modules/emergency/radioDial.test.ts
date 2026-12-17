import { describe, expect, it } from 'vitest';

// Frecuencia del dial de las emisoras de Radio AM/FM (tools/radio-data/build.mjs).
const toolPath = new URL('../../../../tools/radio-data/build.mjs', import.meta.url).href;
const { dial } = (await import(/* @vite-ignore */ toolPath)) as { dial(text: string, url?: string): string | undefined };
const STW = 'https://playerservices.streamtheworld.com/api/livestream-redirect/';

describe('dial (frecuencia para la radio a pila)', () => {
  it.each([
    ['La 100 - 99.9 FM - Grupo Clarín', '', 'FM 99.9'],
    ['FM ESPERANZA 107,1 MHZ', '', 'FM 107.1'],
    ['FM98.3', '', 'FM 98.3'],
    ['Blue FM 100.7. Ciudad de Buenos Aires', '', 'FM 100.7'],
    ['Cadena AM 1470', '', 'AM 1470'],
    ['Radio 2 1230 AM', '', 'AM 1230'],
    ['Radio Mitre', `${STW}AM790_56AAC`, 'AM 790'],
    ['La 100', `${STW}FM999_56.mp3`, 'FM 99.9'],
  ])('%s → %s', (name, url, want) => expect(dial(name, url)).toBe(want));

  it.each(['Radio 10', 'Top 40 2.0', 'Radio 1000 hits', 'Rádio 5.1 surround', 'Radio 1200'])('sin frecuencia: %s', (name) => expect(dial(name)).toBeUndefined());
});
