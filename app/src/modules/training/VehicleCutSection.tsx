import { Bus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { Track, Workout } from '@/core/model/types';
import { confirmAction } from '@/ui/confirm';
import { useTrainingFormat } from './format';
import { distanceAfter, type VehicleHit } from './vehicle';
import { applySavedCut, savedVehicleHits } from './vehicleCut';

/**
 * «Tramo en vehículo» en la ficha de una sesión guardada (pendiente 29, etapa 3): si el recorrido parece tener un tramo en auto, colectivo o tren
 * (solo caminata, carrera y trekking), lo muestra con «Recortar». El tramo se borra (con confirmación); si después siguió a pie, lo de después
 * queda como otra sesión. Sin tramos no se muestra nada.
 */
export function VehicleCutSection({ workout, track }: { workout: Workout; track: Track }) {
  const { t, i18n } = useTranslation();
  const f = useTrainingFormat();
  const hits = useMemo(() => savedVehicleHits(track, workout.kind), [track, workout.kind]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ rest: Workout | null } | null>(null);
  if (!hits.length && !done) return null;
  const clock = (sec: number) => new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }).format(new Date(sec * 1000));
  const gone = (h: VehicleHit) => f.distance(distanceAfter(track.segments, h.cutS, h.resumeS ?? Infinity));
  const restName = `${track.name} (2)`;

  async function cut(h: VehicleHit) {
    const vars = { from: clock(h.cutS), to: h.resumeS === undefined ? '' : clock(h.resumeS), distance: gone(h), name: restName };
    if (!(await confirmAction(t(h.resumeS === undefined ? 'training.vehicleCut.confirmEnd' : 'training.vehicleCut.confirmMiddle', vars)))) return;
    setBusy(true);
    try {
      const r = await applySavedCut(workout, track, h.cutS, h.resumeS);
      if (r) setDone(r);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack" aria-labelledby="w-vehicle" data-testid="w-vehicle">
      <h2 id="w-vehicle" className="section-title" style={{ margin: 0 }}>
        <Bus size={18} aria-hidden /> {t('training.vehicleCut.title')}
      </h2>
      {done && (
        <p role="status" style={{ margin: 0 }} data-testid="w-vehicle-done">
          {done.rest ? t('training.vehicleCut.doneRest', { name: done.rest.name }) : t('training.vehicleCut.done')}{' '}
          {done.rest && <Link to={`/training/workouts/${done.rest.id}`}>{t('training.vehicleCut.openRest', { name: done.rest.name })}</Link>}
        </p>
      )}
      {hits.map((h) => (
        <div key={h.cutS} className="row-end wrap" data-testid="w-vehicle-hit">
          <span style={{ flex: 1 }}>
            {h.resumeS === undefined
              ? t('training.vehicleCut.end', { from: clock(h.cutS), distance: gone(h) })
              : t('training.vehicleCut.middle', { from: clock(h.cutS), to: clock(h.resumeS), distance: gone(h) })}
          </span>
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void cut(h)} data-testid="w-vehicle-cut">
            {t('training.vehicleCut.cut')}
          </button>
        </div>
      ))}
      {hits.length > 0 && <p className="hint" style={{ margin: 0 }}>{t('training.vehicleCut.hint')}</p>}
    </section>
  );
}
