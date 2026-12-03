import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Play, Radio, Square } from 'lucide-react';
import { findPhoneRadio, isHls, openPhoneRadio, type PhoneRadioApp } from './radioListen';

export type PlayState = { key: string; status: 'loading' | 'playing' | 'error' } | null;

/**
 * Reproductor de las transmisiones por internet: una sola emisora a la vez. Al salir de la pantalla se corta. Sin red no se ofrece (lo decide
 * quien lo usa), y si la conexión se cae mientras suena, sale el error.
 */
export function useStreamPlayer() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const hls = useRef<{ destroy(): void } | null>(null);
  const [state, setState] = useState<PlayState>(null);

  const stop = useCallback(() => {
    const a = audio.current;
    audio.current = null;
    hls.current?.destroy();
    hls.current = null;
    if (a) {
      a.pause();
      // Sin esto el navegador sigue bajando el stream en segundo plano.
      a.removeAttribute('src');
      a.load();
    }
    setState(null);
  }, []);

  const toggle = useCallback(
    (key: string, url: string) => {
      const same = state?.key === key && state.status !== 'error';
      stop();
      if (same) return;
      const a = new Audio();
      a.preload = 'none';
      audio.current = a;
      const mine = () => audio.current === a;
      a.addEventListener('playing', () => mine() && setState({ key, status: 'playing' }));
      a.addEventListener('waiting', () => mine() && setState({ key, status: 'loading' }));
      a.addEventListener('error', () => mine() && setState({ key, status: 'error' }));
      setState({ key, status: 'loading' });
      const fail = () => mine() && setState({ key, status: 'error' });
      // HLS (Brasil): el WebView de Android y Safari lo reproducen solos. Si no, se carga hls.js (solo en ese caso, para no sumar ~390 KB).
      if (isHls(url) && !a.canPlayType('application/vnd.apple.mpegurl')) {
        void import('hls.js/light').then(
          ({ default: Hls }) => {
            if (!mine()) return;
            if (!Hls.isSupported()) return fail();
            const h = new Hls();
            hls.current = h;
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
    },
    [state, stop],
  );

  useEffect(() => stop, [stop]);
  return { state, toggle, stop };
}

/** Botón de reproducir o parar la transmisión de una emisora, con su estado (conectando, sonando o error). */
export function StreamButton({ name, id, state, onToggle }: { name: string; id: string; state: PlayState; onToggle: () => void }) {
  const { t } = useTranslation();
  const mine = state?.key === id ? state.status : null;
  const on = mine === 'loading' || mine === 'playing';
  return (
    <button
      type="button"
      className={on ? 'icon-btn radio-listen-on' : 'icon-btn'}
      onClick={onToggle}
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
