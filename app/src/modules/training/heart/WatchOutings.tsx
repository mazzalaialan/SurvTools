import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Watch } from 'lucide-react';
import type { WorkoutKind } from '@/core/model/types';
import { useTracks } from '@/modules/tracks/store';
import { blankWorkout, useTraining } from '../store';
import { healthConnect } from './healthConnect';
import { heartFromWatch, joinWatchParts, segmentsFromWatch, workoutFromWatch, type WatchOuting } from './watchImport';

/** Cuántos días atrás se buscan: Health Connect deja leer los últimos 30. */
const DAYS = 30;

type Phase = { kind: 'idle' } | { kind: 'busy' } | { kind: 'list'; outings: WatchOuting[] } | { kind: 'msg'; text: string };

/**
 * «Traer del reloj» en Entrenamiento: una salida que grabó el reloj y no el teléfono pasa a ser una actividad, con su ruta y su pulso.
 * Las partes en que el reloj cortó la salida se unen si cada una empieza donde terminó la anterior (watchImport.ts). Solo en la APK con
 * Health Connect; en lo demás no se muestra. El tipo de actividad es el elegido arriba en la pantalla.
 */
export function WatchOutings({ kind, weightKg }: { kind: WorkoutKind; weightKg: number | null }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const saveWorkout = useTraining((s) => s.saveWorkout);
  const saveTrack = useTracks((s) => s.saveTrack);
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });

  useEffect(() => {
    if (!healthConnect.native) return;
    let alive = true;
    void healthConnect.status().then((s) => alive && setAvailable(s.available));
    return () => {
      alive = false;
    };
  }, []);
  if (!available) return null;

  const when = (o: WatchOuting) => {
    const day = new Date(o.session.start).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' });
    const hm = (ms: number) => new Date(ms).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
    return `${day}, ${hm(o.session.start)}–${hm(o.session.end)}`;
  };

  async function search() {
    setPhase({ kind: 'busy' });
    try {
      let st = await healthConnect.status();
      if (st.permissions?.exercise !== 'granted' || st.permissions.heartRate !== 'granted') st = await healthConnect.requestAccess();
      if (st.permissions?.exercise !== 'granted') return setPhase({ kind: 'msg', text: t('training.watch.noAccess') });
      const now = Date.now();
      const outings = (await joinWatchParts(await healthConnect.sessions(now - DAYS * 86_400_000, now), healthConnect.route)).reverse();
      setPhase(outings.length ? { kind: 'list', outings } : { kind: 'msg', text: t('training.watch.noneRecent') });
    } catch {
      setPhase({ kind: 'msg', text: t('training.watch.error') });
    }
  }

  async function create(o: WatchOuting) {
    setPhase({ kind: 'busy' });
    try {
      const points = o.points ?? (o.session.hasRoute ? (await healthConnect.route(o.session)).points : []);
      const segments = points.length > 1 ? await segmentsFromWatch(points) : [];
      const heart = (await healthConnect.status()).permissions?.heartRate === 'granted' ? heartFromWatch(await healthConnect.heartRate(o.session.start, o.session.end)) : [];
      const base = { ...blankWorkout(kind, t(`training.kind.${kind}`)), weightKg };
      const { workout, track } = workoutFromWatch(base, o, segments, heart);
      if (track) await saveTrack(track);
      await saveWorkout(workout);
      navigate(`/training/workouts/${workout.id}`);
    } catch {
      setPhase({ kind: 'msg', text: t('training.watch.error') });
    }
  }

  return (
    <div className="stack" data-testid="watch-outings">
      {phase.kind === 'list' ? (
        <>
          <p className="hint" style={{ margin: 0 }}>{t('training.watch.pick', { kind: t(`training.kind.${kind}`) })}</p>
          {phase.outings.map((o) => (
            <button key={o.session.id} className="list-row" type="button" onClick={() => void create(o)} data-testid="watch-outing">
              <span>{when(o)}</span>
              <span className="hint">
                {[o.session.hasRoute ? t('training.watch.withRoute') : t('training.watch.withoutRoute'), o.parts > 1 ? t('training.watch.parts', { count: o.parts }) : ''].filter(Boolean).join(' · ')}
              </span>
            </button>
          ))}
          <div className="row-end">
            <button className="btn" type="button" onClick={() => setPhase({ kind: 'idle' })}>
              {t('common.cancel')}
            </button>
          </div>
        </>
      ) : (
        <>
          {phase.kind === 'msg' && (
            <p style={{ margin: 0 }} role="status">
              {phase.text}
            </p>
          )}
          <div className="row wrap row-fill">
            <button className="btn" type="button" disabled={phase.kind === 'busy'} onClick={() => void search()} data-testid="watch-outings-btn">
              <Watch size={18} /> {phase.kind === 'busy' ? t('training.watch.searching') : t('training.watch.fromWatch')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
