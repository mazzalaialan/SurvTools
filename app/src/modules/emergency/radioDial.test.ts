import { describe, expect, it } from 'vitest';

// Frecuencia del dial de las emisoras de Radio AM/FM (tools/radio-data/build.mjs).
const toolPath = new URL('../../../../tools/radio-data/build.mjs', import.meta.url).href;
type St = { id: string; n: string; u?: string; f?: string; s?: string; l?: string; t?: string; lat?: number; lon?: number };
type Reg = { f: string; n: string; l: string; s: string; lat?: number; lon?: number; c?: string };
const { dial, merge } = (await import(/* @vite-ignore */ toolPath)) as {
  dial(text: string, url?: string): string | undefined;
  merge(stations: St[], reg: Reg[]): { stations: St[]; filled: number; added: number };
};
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

describe('merge (catálogo + registro oficial)', () => {
  const reg: Reg[] = [
    { f: 'FM 94.7', n: 'Antena Um Radiodifusao', l: 'São Paulo', s: 'São Paulo', c: 'ZYD823' },
    { f: 'FM 92.9', n: 'Massa Fm', l: 'São Paulo', s: 'São Paulo' },
    { f: 'FM 97.1', n: 'Tv Gazeta', l: 'São Paulo', s: 'São Paulo' },
    { f: 'FM 100.9', n: 'Radio Inconfidencia', l: 'Belo Horizonte', s: 'Minas Gerais' },
    { f: 'FM 99.9', n: 'Radio Uno', l: 'Campinas', s: 'São Paulo', lat: -22.9, lon: -47.06 },
    { f: 'FM 99.9', n: 'Radio Dos', l: 'Presidente Prudente', s: 'São Paulo', lat: -22.12, lon: -51.39 },
  ];
  const run = (st: St[]) => merge(st.map((x) => ({ ...x })), reg);

  it('por señal distintiva y por nombre con el lugar', () => {
    const { stations } = run([
      { id: 'a', n: 'Antena 1 SP (ZYD823)', u: 'https://a', s: 'São Paulo' },
      { id: 'b', n: 'Massa FM São Paulo', u: 'https://b', s: 'São Paulo' },
    ]);
    expect(stations.find((x) => x.id === 'a')?.f).toBe('FM 94.7');
    expect(stations.find((x) => x.id === 'b')?.f).toBe('FM 92.9');
    expect(stations.some((x) => x.n === 'Antena Um Radiodifusao')).toBe(false); // ya está: no se repite
  });

  it('no inventa: una palabra suelta sin el lugar, o la banda cruzada', () => {
    const { stations } = run([
      { id: 'g', n: 'Rádio Gazeta', u: 'https://g', s: 'São Paulo' },
      { id: 'i', n: 'Radio Inconfidência AM', u: 'https://i', s: 'Minas Gerais' },
    ]);
    expect(stations.find((x) => x.id === 'g')?.f).toBeUndefined();
    expect(stations.find((x) => x.id === 'i')?.f).toBeUndefined();
  });

  it('las del registro que quedan se suman solo por el dial, sin dirección', () => {
    const { stations, added } = run([{ id: 'u', n: 'Radio Uno 99.9', u: 'https://u', f: 'FM 99.9', s: 'São Paulo', lat: -22.9, lon: -47.06 }]);
    const extra = stations.filter((x) => !x.u);
    expect(added).toBe(extra.length);
    // La 99.9 de Campinas es la misma; la de Presidente Prudente (lejos) queda.
    expect(extra.map((x) => x.n)).toContain('Radio Dos');
    expect(extra.map((x) => x.n)).not.toContain('Radio Uno');
    expect(extra.find((x) => x.n === 'Radio Dos')).toMatchObject({ f: 'FM 99.9', l: 'Presidente Prudente', s: 'São Paulo' });
  });
});

describe('parseConatel (PDF de Paraguay)', async () => {
  const regPath = new URL('../../../../tools/radio-data/registry.mjs', import.meta.url).href;
  type Spec = { band: string; name: RegExp; loc: RegExp; dep: RegExp };
  const { parseConatel } = (await import(/* @vite-ignore */ regPath)) as { parseConatel(text: string, spec: Spec): Reg[] };
  const AM = { band: 'AM', name: /^ESTACI/i, loc: /^LOCALIDAD/i, dep: /^DEPARTAMENTO/i };
  const RNST = { band: 'FM', name: /^Estaci/i, loc: /^Localidad/i, dep: /^Dpto/i };

  it('AM: nombre partido en dos líneas y el departamento corrido de columna', () => {
    const text = [
      'Indicativo         ESTACIONES                   LICENCIATARIO                      RESPONSABLE               FREC (kHz)   POT(D)   DEPARTAMENTO         LOCALIDAD',
      '             RADIO ITAPIRU, LA RADIO',
      '  ZP26                                          ITAPIRÚ S.R.L.                  Antonio Aranda Encina           660        10       Alto Paraná       Ciudad del Este',
      '                     DEL SOL',
      ' ZP7        RADIO CARDINAL           EDITORIAL AZETA S.A.            Natalia Ma. Zucolillo Pappalardo   730    25       Pdte. Hayes              Chaco\'i',
    ].join('\n');
    expect(parseConatel(text, AM)).toEqual([
      { f: 'AM 660', n: 'Radio Itapiru, la Radio del Sol', l: 'Ciudad del Este', s: 'Alto Paraná', c: 'ZP26' },
      { f: 'AM 730', n: 'Radio Cardinal', l: "Chaco'i", s: 'Presidente Hayes', c: 'ZP7' },
    ]);
  });

  it('comunitarias: sin el número de resolución en la localidad', () => {
    const text = [
      '     Indicativo                Estaciones                           Autorizado                Frec MHz        Responsable                   Teléfono                                   Localidad               Dpto.',
      '3     ZPC341      CETRO FM                       ASOCIACIÓN RADIO COMUNITARIA CETRO             90,5          Julián Coronel         061-502645 - 0984 221745       15/2009          Ciudad del Este         Alto Paraná',
    ].join('\n');
    expect(parseConatel(text, RNST)).toEqual([{ f: 'FM 90.5', n: 'Cetro FM', l: 'Ciudad del Este', s: 'Alto Paraná', c: 'ZPC341' }]);
  });
});
