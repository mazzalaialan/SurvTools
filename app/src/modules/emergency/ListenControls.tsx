import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Play, Radio, Square } from 'lucide-react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { findPhoneRadio, isHls, openPhoneRadio, type PhoneRadioApp } from './radioListen';

export type PlayState = { key: string; name: string; status: 'loading' | 'playing' | 'error' } | null;

/*
 * Reproductor de las transmisiones por internet: una sola emisora a la vez, para toda la app (pedido del dueño, 2026-12-17: sigue sonando al
 * cambiar de pantalla; se para desde la barra de abajo). Sin red no se ofrece (lo decide quien lo usa), y si la conexión se cae mientras
 * suena, sale el error.
 */
let audio: HTMLAudioElement | null = null;
let hls: { destroy(): void } | null = null;
let state: PlayState = null;
const listeners = new Set<() => void>();
const set = (s: PlayState) => {
  state = s;
  listeners.forEach((l) => l());
};

/**
 * En la APK suena desde el servicio nativo (RadioService, etapa 3): sigue con la pantalla apagada, con controles en la notificación, y
 * puede tocar emisoras http. En la web, con un <audio> (solo https: la página no puede cargar http).
 */
interface RadioPlayerPlugin {
  play(o: { url: string; key: string; name: string }): Promise<void>;
  stop(): Promise<void>;
  getState(): Promise<NativeState>;
  addListener(event: 'state', cb: (s: NativeState) => void): Promise<unknown>;
}
type NativeState = { key?: string; name?: string; status?: 'loading' | 'playing' | 'error' };
const native = Capacitor.getPlatform() === 'android' ? registerPlugin<RadioPlayerPlugin>('RadioPlayer') : null;
const fromNative = (n: NativeState): PlayState => (n.key && n.status ? { key: n.key, name: n.name ?? '', status: n.status } : null);
if (native) {
  void native.addListener('state', (n) => set(fromNative(n)));
  // Al abrir la app con la radio sonando (la dejó prendida antes de cerrarla).
  void native.getState().then((n) => set(fromNative(n)), () => undefined);
}

/** ¿Se puede reproducir esta transmisión acá? En la web, solo https. */
export const canPlayUrl = (url: string): boolean => url !== '' && (native !== null || url.startsWith('https://'));

export function stopStream(): void {
  if (native) {
    set(null);
    void native.stop().catch(() => undefined);
    return;
  }
  const a = audio;
  audio = null;
  hls?.destroy();
  hls = null;
  if (a) {
    a.pause();
    // Sin esto el navegador sigue bajando el stream en segundo plano.
    a.removeAttribute('src');
    a.load();
  }
  set(null);
}

/** Reproduce la emisora `key` o, si ya es la que suena, la para. */
export function toggleStream(key: string, url: string, name: string): void {
  const same = state?.key === key && state.status !== 'error';
  if (native) {
    if (same) return stopStream();
    set({ key, name, status: 'loading' });
    void native.play({ url, key, name }).catch(() => set({ key, name, status: 'error' }));
    return;
  }
  stopStream();
  if (same) return;
  const a = new Audio();
  a.preload = 'none';
  audio = a;
  const mine = () => audio === a;
  const fail = () => mine() && set({ key, name, status: 'error' });
  a.addEventListener('playing', () => mine() && set({ key, name, status: 'playing' }));
  a.addEventListener('waiting', () => mine() && set({ key, name, status: 'loading' }));
  a.addEventListener('error', fail);
  set({ key, name, status: 'loading' });
  // HLS (Brasil): el WebView de Android y Safari lo reproducen solos. Si no, se carga hls.js (solo en ese caso, para no sumar ~390 KB).
  if (isHls(url) && !a.canPlayType('application/vnd.apple.mpegurl')) {
    void import('hls.js/light').then(
      ({ default: Hls }) => {
        if (!mine()) return;
        if (!Hls.isSupported()) return fail();
        const h = new Hls();
        hls = h;
        h.on(Hls.Events.ERROR, (_e, d) => d.fatal && fail());
        h.loadSource(url);
        h.attachMedia(a);
        a.play().catch(fail);
      },
      fail,
    );
    return;
  }
  a.src = url;
  a.play().catch(fail);
}

export function useStreamState(): PlayState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** Botón de reproducir o parar la transmisión de una emisora, con su estado (conectando, sonando o error). */
export function StreamButton({ name, id, url }: { name: string; id: string; url: string }) {
  const { t } = useTranslation();
  const state = useStreamState();
  const mine = state?.key === id ? state.status : null;
  const on = mine === 'loading' || mine === 'playing';
  return (
    <button
      type="button"
      className={on ? 'icon-btn radio-listen-on' : 'icon-btn'}
      onClick={() => toggleStream(id, url, name)}
      aria-pressed={on}
      aria-label={t(on ? 'radio.listen.stop' : 'radio.listen.play', { name })}
      title={t(on ? 'radio.listen.stop' : 'radio.listen.play', { name })}
      data-testid="radio-listen"
    >
      {mine === 'loading' ? <Loader2 size={18} className="spin" aria-hidden /> : mine === 'playing' ? <Square size={18} aria-hidden /> : <Play size={18} aria-hidden />}
    </button>
  );
}

/**
 * «Abrir la radio del teléfono», sin red. Solo en la APK de Android. Si hay app de radio, se abre y se dice qué sintonizar. Si no hay, se
 * explica por qué no está el botón. En la web y en el iPhone no se puede saber, así que no se muestra nada.
 */
export function PhoneRadioBlock({ tune }: { tune: { call: string; city: string; fm: string } | null }) {
  const { t } = useTranslation();
  const [app, setApp] = useState<PhoneRadioApp | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void findPhoneRadio().then((r) => live && setApp(r));
    return () => {
      live = false;
    };
  }, []);
  if (app === undefined) return null;
  if (app === null) {
    return (
      <p className="hint" style={{ margin: 0 }} data-testid="phone-radio-none">
        {t('radio.listen.noPhoneRadio')}
      </p>
    );
  }
  return (
    <div className="stack" data-testid="phone-radio">
      <button
        type="button"
        className="btn"
        onClick={() => {
          setFailed(false);
          void openPhoneRadio(app).then((ok) => setFailed(!ok));
        }}
      >
        <Radio size={20} aria-hidden /> {t('radio.listen.openPhoneRadio')}
      </button>
      <p className="hint" style={{ margin: 0 }}>
        {tune ? t('radio.listen.tuneHint', { fm: tune.fm, call: tune.call, city: tune.city, app: app.label }) : t('radio.listen.tuneHintNoFm', { app: app.label })}
      </p>
      {failed && <p className="hint" role="alert" style={{ margin: 0 }}>{t('radio.listen.openFailed')}</p>}
    </div>
  );
}
