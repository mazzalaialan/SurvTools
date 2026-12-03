import { Capacitor, registerPlugin } from '@capacitor/core';
import { COMMERCIAL_BUILD } from '@/modules/navigation/sources';

/**
 * Escuchar la radio desde la app. Hay dos caminos, porque una app común no puede sintonizar el chip FM del teléfono (análisis en
 * docs/investigaciones/radio-fm.md):
 *
 * - **La radio del teléfono** (sin red): en la APK de Android se busca la app de radio FM del fabricante y se la abre (PhoneRadioPlugin.java).
 *   Ninguna de esas apps recibe la frecuencia desde otra app, así que se sintoniza a mano.
 * - **Por internet** (solo con red): la transmisión oficial de cada emisora de Radio Nacional (Argentina).
 */

interface PhoneRadioPlugin {
  find(): Promise<{ package?: string; label?: string }>;
  open(o: { package: string }): Promise<void>;
}

const plugin = Capacitor.getPlatform() === 'android' ? registerPlugin<PhoneRadioPlugin>('PhoneRadio') : null;

export interface PhoneRadioApp {
  package: string;
  label: string;
}

/**
 * La app de radio del teléfono, si hay. `undefined`: no se puede saber, porque es la web o el iPhone y no se muestra nada. `null`: es la APK
 * y no hay ninguna, así que se explica por qué no aparece el botón.
 */
export async function findPhoneRadio(): Promise<PhoneRadioApp | null | undefined> {
  if (!plugin) return undefined;
  const r = await plugin.find().catch(() => ({}) as { package?: string; label?: string });
  return r.package ? { package: r.package, label: r.label || r.package } : null;
}

export function openPhoneRadio(app: PhoneRadioApp): Promise<boolean> {
  return plugin ? plugin.open({ package: app.package }).then(() => true, () => false) : Promise.resolve(false);
}

/**
 * Transmisiones por internet, por país: la URL de cada emisora (por señal distintiva o por ciudad), o una sola para todo el país cuando la red
 * transmite lo mismo en todas partes. `source` es el crédito que se muestra (CLAUDE.md, política de datos: sin licencia declarada, se usa con
 * crédito). De dónde sale cada URL y cuándo se verificó: docs/FUENTES-DE-DATOS.md.
 */
interface StreamRule {
  source: string;
  byCall?: Record<string, string>;
  byCity?: Record<string, string>;
  all?: string;
}

/**
 * Argentina: cada emisora de Radio Nacional tiene su transmisión, sacada del reproductor oficial
 * (https://www.radionacional.com.ar/reproductor/reproductor_lraN_n.php). Se consultó el 2026-12-03: ese día daban 404 LRA 4, LRA 12 y LRA 19.
 * Se dejan igual, porque si falla el error se muestra al tocar. La mayoría siguen el patrón sc_radN y las excepciones están anotadas. LRA 343
 * (Neuquén) no tiene reproductor propio.
 */
const RN_AR = 'https://sa.mp3.icecast.magma.edge-access.net/sc_rad';
const AR_IDS: Record<string, number> = {
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30, 53, 54, 55, 57, 58, 59].map((n) => [`LRA ${n}`, n])),
  'LRA 25': 72, // Tartagal
  'LRA 42': 31, // Gualeguaychú
  'LRA 51': 102, // Jáchal
  'LRA 52': 103, // Chos Malal
  'LRA 56': 34, // Perito Moreno
};

/**
 * Chile: Radio Bío-Bío no tiene una señal nacional, sino 8 zonas. Las URLs salen del reproductor oficial
 * (https://vivo.biobiochile.cl/player/includes/main_ads.js), que pasa por redirector.dps.live; acá va el destino final, en MP3. Cada
 * emisora suena con la señal de su zona si es una de las 8 (Puerto Varas, con la de Puerto Montt) y el resto con la de Santiago, la principal.
 * Es CC BY-NC (pie de biobiochile.cl): se apaga en una copia paga.
 */
const BIOBIO = (zone: string) => `https://unlimited2-ar.dps.live/biobio${zone}/mp3/icecast.audio`;
const CL_ZONES: Record<string, string> = {
  Santiago: 'santiago',
  Valparaíso: 'valparaiso',
  Concepción: 'concepcion',
  'Los Ángeles': 'losangeles',
  Temuco: 'temuco',
  Osorno: 'osorno',
  Valdivia: 'valdivia',
  'Puerto Montt': 'puertomontt',
  'Puerto Varas': 'puertomontt',
};

const STREAMS: Partial<Record<string, StreamRule>> = {
  AR: { source: 'Radio Nacional (radionacional.com.ar)', byCall: Object.fromEntries(Object.entries(AR_IDS).map(([c, n]) => [c, `${RN_AR}${n}`])) },
  // Uruguay: una sola transmisión para Radio Uruguay y todas sus repetidoras (reproductor de https://mediospublicos.uy/radio-uruguay-vivo/).
  UY: { source: 'Radio Uruguay (mediospublicos.uy)', all: 'https://radios.iwstreaming.uy/8036/stream' },
  // Paraguay: una por emisora, del reproductor de https://mediosdelestado.gov.py/en-vivo/.
  PY: {
    source: 'Radio Nacional del Paraguay (mediosdelestado.gov.py)',
    byCity: {
      Asunción: 'https://audio.radionacional.gov.py/920',
      'San Pedro': 'https://audio2.radionacional.gov.py/sanpedro',
      Pilar: 'https://audio.radionacional.gov.py/700am',
    },
  },
  /*
   * Brasil: Rádio Nacional de la EBC, en HLS (.m3u8). Las URLs salen de la API del propio sitio
   * (https://radionacional.ebc.com.br/++api++/emissoras/<id>, campo stream_url). El pie dice «© Todos os direitos reservados pela EBC», pero sus
   * términos (punto 1.e) autorizan la reproducción indicando la fuente: decisión del dueño del 2026-12-03, se usa con el crédito. Para
   * Brasília se usa la AM 980 (Rádio Nacional de Brasília); la FM 96.1 es otra programación (Rádio Nacional FM).
   */
  BR: {
    source: 'Rádio Nacional / EBC (radionacional.ebc.com.br)',
    byCity: {
      Brasília: 'https://radionacionalbrasilia-stream.ebc.com.br/index.m3u8',
      'Rio de Janeiro': 'https://radionacionalrio-stream.ebc.com.br/ebc/radionacionalriodejaneiro/playlist.m3u8',
      'São Paulo': 'https://radionacionalfmsp-stream.ebc.com.br/ebc/radionacionalfmsp/playlist.m3u8',
      'São Luís': 'https://radionacionalfmsl-stream.ebc.com.br/index.m3u8',
      Tabatinga: 'https://radionacionalaltosolimoes-stream.ebc.com.br/ebc/radionacionalaltosolimoes/playlist.m3u8',
    },
  },
  ...(COMMERCIAL_BUILD
    ? {}
    : {
        CL: {
          source: 'Radio Bío-Bío (biobiochile.cl, CC BY-NC)',
          byCity: Object.fromEntries(Object.entries(CL_ZONES).map(([c, z]) => [c, BIOBIO(z)])),
          all: BIOBIO('santiago'),
        },
      }),
};

/** URL de la transmisión por internet de una emisora, o null si no tiene. */
export function streamUrl(s: { country: string; call: string; city: string }): string | null {
  const r = STREAMS[s.country];
  if (!r) return null;
  return r.byCall?.[s.call] ?? r.byCity?.[s.city] ?? r.all ?? null;
}

/** El crédito de las transmisiones de un país. */
export function streamSource(country: string): string | null {
  return STREAMS[country]?.source ?? null;
}

/** La emisora con FM más cercana, para decir qué sintonizar en la radio del teléfono (la lista viene ordenada por distancia). */
export function nearestFm<T extends { fm: number | null }>(stations: T[]): (T & { fm: number }) | null {
  return (stations.find((s) => s.fm !== null) as (T & { fm: number }) | undefined) ?? null;
}

/** ¿Es una transmisión HLS (.m3u8)? Esas necesitan hls.js donde el navegador no las reproduce solo (Chrome de escritorio, Firefox). */
export function isHls(url: string): boolean {
  return /\.m3u8(\?|$)/.test(url);
}
