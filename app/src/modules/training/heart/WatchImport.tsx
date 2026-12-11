import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Watch } from 'lucide-react';
import type { Track, Workout } from '@/core/model/types';
import { useSettings } from '@/core/settings/settings';
import { useTracks } from '@/modules/tracks/store';
import { useTraining } from '../store';
import { healthConnect } from './healthConnect';
import { sustainedMax } from './hr';
import { findWatchOuting, heartFromWatch, searchWindow, segmentsFromWatch, withWatchHeart, withWatchRoute, type WatchOuting } from './watchImport';

/** Nombre de la app que escribió el entrenamiento (el paquete, si no es una conocida). */
const ORIGINS: Record<string, string> = {
  'com.xiaomi.wearable': 'Mi Fitness',
  'com.mc.miband1': 'Notify for Mi Band',
  'com.samsung.android.wear.shealth': 'Samsung Health',
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.google.android.apps.fitness': 'Google Fit',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.huami.watch.hmwatchmanager': 'Zepp',
};

type Phase = { kind: 'idle' } | { kind: 'busy' } | { kind: 'found'; outing: WatchOuting } | { kind: 'msg'; text: string; settings?: boolean };

/**
 * «Traer del reloj» en el resumen de una actividad: busca en Health Connect el entrenamiento del reloj que le corresponde y suma su pulso
 * y, si se elige, su ruta (ver watchImport.ts). Solo en la APK de Android 14 o más nuevo; en lo demás no se muestra.
 */
export function WatchImport({ workout: w, track }: { workout: Workout; track: Track | undefined }) {
  const { t, i18n } = useTranslation();
  const saveWorkout = useTraining((s) => s.saveWorkout);
  const saveTrack = useTracks((s) => s.saveTrack);
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [useRoute, setUseRoute] = useState(!track);
  const band = !!track?.heart?.length && w.source !== 'watch';

  useEffect(() => {
    if (!healthConnect.native) return;
    let alive = true;
    void healthConnect.status().then((s) => alive && setAvailable(s.available));
    return () => {
      alive = false;
    };
  }, []);
  if (!available) return null;

  const time = (ms: number) => new Date(ms).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });

  async function search() {
    setPhase({ kind: 'busy' });
    try {
      let st = await healthConnect.status();
      if (st.permissions?.exercise !== 'granted' || st.permissions.heartRate !== 'granted') st = await healthConnect.requestAccess();
      if (st.permissions?.exercise !== 'granted') {
        setPhase({ kind: 'msg', text: t('training.watch.noAccess'), settings: true });
        return;
      }
      const win = searchWindow(w);
      const outing = await findWatchOuting(await healthConnect.sessions(win.from, win.to), w, healthConnect.route);
      if (!outing) {
        setPhase({ kind: 'msg', text: t('training.watch.none') });
        return;
      }
      setUseRoute(!track && outing.session.hasRoute);
      setPhase({ kind: 'found', outing });
    } catch {
      setPhase({ kind: 'msg', text: t('training.watch.error') });
    }
  }

  async function apply({ session, points }: WatchOuting) {
    setPhase({ kind: 'busy' });
    try {
      let workout = w;
      let tr = track;
      const done: string[] = [];
      if (useRoute && session.hasRoute) {
        const r = points ? { points, declined: false } : await healthConnect.route(session);
        if (r.points.length > 1) {
          const segments = await segmentsFromWatch(r.points);
          ({ workout, track: tr } = withWatchRoute(workout, tr, segments, session));
          const withHeight = segments.flat().some((p) => p[2] !== null);
          done.push(t(withHeight ? 'training.watch.gotRoute' : 'training.watch.gotRouteNoHeight', { km: (workout.distanceM / 1000).toLocaleString(i18n.language, { maximumFractionDigits: 2 }) }));
        } else done.push(t(r.declined ? 'training.watch.routeDeclined' : 'training.watch.routeEmpty'));
      }
      let heart: number[] = [];
      if (!band && (await healthConnect.status()).permissions?.heartRate === 'granted') {
        heart = heartFromWatch(await healthConnect.heartRate(session.start, session.end));
        if (heart.length >= 4) {
          const h = withWatchHeart(workout, tr, heart);
          workout = h.workout;
          if (h.track) tr = h.track;
          done.push(t('training.watch.gotHeart', { avg: workout.avgHr, max: workout.maxHr }));
          const seen = sustainedMax(heart);
          const prev = useSettings.getState().settings.hrMaxSeen;
          if (seen !== null && (prev === null || seen > prev)) void useSettings.getState().update({ hrMaxSeen: seen });
        } else done.push(t('training.watch.noHeart'));
      } else if (band) done.push(t('training.watch.keptBand'));
      if (tr && tr !== track) await saveTrack(tr);
      if (workout !== w) await saveWorkout(workout);
      setPhase({ kind: 'msg', text: done.join(' ') });
    } catch {
      setPhase({ kind: 'msg', text: t('training.watch.error') });
    }
  }

  return (
    <section className="card stack" aria-labelledby="w-watch" data-testid="w-watch">
      <h2 id="w-watch" className="section-title" style={{ margin: 0 }}>
        {t('training.watch.title')}
      </h2>
      {phase.kind === 'found' ? (
        <>
          <p style={{ margin: 0 }} data-testid="w-watch-found">
            {t('training.watch.found', { app: ORIGINS[phase.outing.session.origin] ?? phase.outing.session.origin, from: time(phase.outing.session.start), to: time(phase.outing.session.end) })}
          </p>
          {phase.outing.parts > 1 && (
            <p className="hint" style={{ margin: 0 }} data-testid="w-watch-joined">
              {t('training.watch.joined', { count: phase.outing.parts })}
            </p>
          )}
          <p className="hint" style={{ margin: 0 }}>
            {band ? t('training.watch.bandWins') : t('training.watch.heartWill')}
          </p>
          {phase.outing.session.hasRoute ? (
            <label className="check">
              <input type="checkbox" checked={useRoute} onChange={(e) => setUseRoute(e.target.checked)} data-testid="w-watch-route" />
              <span>{track ? t('training.watch.replaceRoute') : t('training.watch.addRoute')}</span>
            </label>
          ) : (
            <p className="hint" style={{ margin: 0 }}>{t('training.watch.noRoute')}</p>
          )}
          {useRoute && <p className="hint" style={{ margin: 0 }}>{t('training.watch.heightHint')}</p>}
          <div className="row-end wrap">
            <button className="btn" type="button" onClick={() => setPhase({ kind: 'idle' })}>
              {t('common.cancel')}
            </button>
            <button className="btn btn-primary" type="button" disabled={band && !useRoute} onClick={() => void apply(phase.outing)} data-testid="w-watch-apply">
              {t('training.watch.apply')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hint" style={{ margin: 0 }}>{t('training.watch.hint')}</p>
          {phase.kind === 'msg' && (
            <p style={{ margin: 0 }} role="status" data-testid="w-watch-msg">
              {phase.text}
            </p>
          )}
          <div className="row-end wrap">
            {phase.kind === 'msg' && phase.settings && (
              <button className="btn" type="button" onClick={() => void healthConnect.openSettings()}>
                {t('training.watch.settings')}
              </button>
            )}
            <button className="btn" type="button" disabled={phase.kind === 'busy'} onClick={() => void search()} data-testid="w-watch-btn">
              <Watch size={18} /> {phase.kind === 'busy' ? t('training.watch.searching') : t('training.watch.button')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
