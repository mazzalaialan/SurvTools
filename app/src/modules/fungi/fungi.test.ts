import { describe, expect, it } from 'vitest';
import { dataLang, fungusFields, mergeFungi, type FungiCountryPack, type Fungus } from './fungi';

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

describe('catálogo común y paquete del país', () => {
  const common: Fungus = {
    id: 'x',
    group: 'deadly',
    name: { es: 'Oronja verde' },
    fields: [
      ['como_reconocerlo', 'Anillo y volva.'],
      ['donde_crece', 'Bajo robles.'],
    ],
    sources: [{ org: 'Común' }],
    i18n: { en: { fields: { como_reconocerlo: 'Ring and volva.', donde_crece: 'Under oaks.' }, origin: null } },
  };
  const pack = (own: object): FungiCountryPack => ({ version: 2, generatedAt: '', date: '', country: 'CL', catalog: 'fungi-especies.json', general: [], species: [{ id: 'x', ...own }] });
  it('suma los campos del país en su lugar y reemplaza los que el país trae', () => {
    const f = mergeFungi([common], pack({ fields: [['que_hacer', 'CITUC.'], ['donde_crece', 'Bajo pinos.']], sources: [{ org: 'CITUC' }] })).species[0]!;
    expect(f.fields).toEqual([
      ['como_reconocerlo', 'Anillo y volva.'],
      ['que_hacer', 'CITUC.'],
      ['donde_crece', 'Bajo pinos.'],
    ]);
    expect(f.sources.map((s) => s.org)).toEqual(['Común', 'CITUC']);
    // La traducción del campo que el país reemplazó sin traducir se descarta: queda el castellano del país.
    expect(fungusFields(f, 'en')).toEqual([
      ['como_reconocerlo', 'Ring and volva.'],
      ['que_hacer', 'CITUC.'],
      ['donde_crece', 'Bajo pinos.'],
    ]);
  });
  it('usa la traducción del país cuando la trae', () => {
    const f = mergeFungi([common], pack({ fields: [['que_hacer', 'Llamá al CNI.']], i18n: { en: { fields: { que_hacer: 'Call the CNI.' } } } })).species[0]!;
    expect(fungusFields(f, 'en')[1]).toEqual(['que_hacer', 'Call the CNI.']);
  });
});
