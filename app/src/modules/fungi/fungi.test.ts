import { describe, expect, it } from 'vitest';
import { dataLang, fungusFields, type Fungus } from './fungi';

const f: Fungus = {
  id: 'x',
  group: 'deadly',
  name: { es: 'Oronja verde', en: 'Death cap' },
  fields: [
    ['que_hacer', 'Llamá al 0800-333-0160.'],
    ['latencia', '6 a 24 horas.'],
  ],
  sources: [],
  i18n: { en: { fields: { que_hacer: 'Call 0800-333-0160.' } } },
};

describe('hongos traducidos', () => {
  it('usa la traducción del idioma y deja en castellano lo que falta', () => {
    expect(fungusFields(f, 'en')).toEqual([
      ['que_hacer', 'Call 0800-333-0160.'],
      ['latencia', '6 a 24 horas.'],
    ]);
    expect(fungusFields(f, 'es')).toEqual(f.fields);
    // Sin traducción al portugués: todo en castellano.
    expect(fungusFields(f, 'pt-BR')).toEqual(f.fields);
  });
  it('idioma de los datos', () => {
    expect(dataLang('es')).toBeNull();
    expect(dataLang('en-US')).toBe('en');
    expect(dataLang('pt')).toBe('pt');
  });
});
