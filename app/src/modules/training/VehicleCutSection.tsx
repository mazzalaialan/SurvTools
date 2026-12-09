import { Bus, Scissors } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { Track, Workout } from '@/core/model/types';
import { confirmAction } from '@/ui/confirm';
import { useTrainingFormat } from './format';
import { distanceAfter, type VehicleHit } from './vehicle';
import { applySavedCut, savedVehicleHits, timeRange } from './vehicleCut';

/**
 * Recortar una sesión guardada (pendiente 29, etapa 3), en su ficha. Arriba, los tramos que parecen en auto, colectivo o tren (solo caminata,
 * carrera y trekking), cada uno con «Recortar». Abajo, el recorte a mano para cualquier actividad con GPS: dos extremos, y lo del medio se borra.
 * Siempre con confirmación y sin deshacer; si el tramo está en el medio, lo de después queda como otra sesión (decisión del dueño, 2026-12-09).
 */
export function VehicleCutSection({ workout, track }: { workout: Workout; track: Track }) {
  const { t, i18n } = useTranslation();
  const f = useTrainingFormat();
  const hits = useMemo(() => savedVehicleHits(track, workout.kind), [track, workout.kind]);
  const range = useMemo(() => timeRange(track.segments), [track.segments]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ rest: Workout | null } | null>(null);
  const [manual, setManual] = useState<[number, number] | null>(null);
  if (!range) return null;
  const clock = (sec: number, seconds = false) =>
    new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) }).format(new Date(sec * 1000));
  const km = (from: number, to: number) => f.distance(distanceAfter(track.segments, from, to));
  const restName = `${track.name} (2)`;

  async function run(message: string, cutS: number, resumeS?: number) {
    if (!(await confirmAction(message))) return;
    setBusy(true);
    try {
      const r = await applySavedCut(workout, track, cutS, resumeS);
      if (r) {
        setDone(r);
        setManual(null);
      }
    } finally {
      setBusy(false);
    }
  }

  const cutHit = (h: VehicleHit) => {
    const vars = { from: clock(h.cutS), to: h.resumeS === undefined ? '' : clock(h.resumeS), distance: km(h.cutS, h.resumeS ?? Infinity), name: restName };
    void run(t(h.resumeS === undefined ? 'training.vehicleCut.confirmEnd' : 'training.vehicleCut.confirmMiddle', vars), h.cutS, h.resumeS);
  };

  // El recorte a mano: lo que queda entre los dos extremos se borra. Pegado al principio, la sesión empieza después; pegado al final, termina antes.
  const [start, end] = range;
  const [from, to] = manual ?? [start, end];
  const head = from <= start;
  const tail = to >= end;
  const what = head && tail
    ? null
    : head
      ? t('training.vehicleCut.manualHead', { to: clock(to, true), distance: km(start - 1, to) })
      : tail
        ? t('training.vehicleCut.manualTail', { from: clock(from, true), distance: km(from, end) })
        : t('training.vehicleCut.manualMiddle', { from: clock(from, true), to: clock(to, true), distance: km(from, to), name: restName });
  const cutManual = () => {
    if (!what) return;
    // El corte se queda con el punto del extremo; lo borrado es lo de adentro. Al principio no queda nada antes del corte.
    void run(t('training.vehicleCut.manualConfirm', { what }), head ? start - 1 : from, tail ? undefined : to);
  };

  return (
    <section className="card stack" aria-labelledby="w-vehicle" data-testid="w-vehicle">
      <h2 id="w-vehicle" className="section-title" style={{ margin: 0 }}>
        {hits.length ? <Bus size={18} aria-hidden /> : <Scissors size={18} aria-hidden />} {t(hits.length ? 'training.vehicleCut.title' : 'training.vehicleCut.titleManual')}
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
              ? t('training.vehicleCut.end', { from: clock(h.cutS), distance: km(h.cutS, Infinity) })
              : t('training.vehicleCut.middle', { from: clock(h.cutS), to: clock(h.resumeS), distance: km(h.cutS, h.resumeS) })}
          </span>
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => cutHit(h)} data-testid="w-vehicle-cut">
            {t('training.vehicleCut.cut')}
          </button>
        </div>
      ))}
      {manual === null ? (
        <div className="row-end">
          <button className="btn" type="button" onClick={() => setManual([Math.round(start + (end - start) * 0.9), end])} data-testid="w-cut-manual">
            <Scissors size={18} aria-hidden /> {t('training.vehicleCut.manual')}
          </button>
        </div>
      ) : (
        <div className="stack" data-testid="w-cut-manual-box">
          <p className="hint" style={{ margin: 0 }}>{t('training.vehicleCut.manualHint')}</p>
          <div className="field">
            <label htmlFor="w-cut-from">{t('training.vehicleCut.from', { time: clock(from, true) })}</label>
            <input id="w-cut-from" type="range" min={start} max={end} step={1} value={from} onChange={(e) => setManual([Math.min(Number(e.target.value), to), to])} data-testid="w-cut-from" />
          </div>
          <div className="field">
            <label htmlFor="w-cut-to">{t('training.vehicleCut.to', { time: clock(to, true) })}</label>
            <input id="w-cut-to" type="range" min={start} max={end} step={1} value={to} onChange={(e) => setManual([from, Math.max(Number(e.target.value), from)])} data-testid="w-cut-to" />
          </div>
          <p style={{ margin: 0 }} data-testid="w-cut-what">{what ?? t('training.vehicleCut.manualAll')}</p>
          <div className="row-end wrap">
            <button className="btn" type="button" onClick={() => setManual(null)}>
              {t('common.cancel')}
            </button>
            <button className="btn btn-primary" type="button" disabled={busy || !what || from === to} onClick={cutManual} data-testid="w-cut-manual-ok">
              {t('training.vehicleCut.cut')}
            </button>
          </div>
        </div>
      )}
      <p className="hint" style={{ margin: 0 }}>{t('training.vehicleCut.hint')}</p>
    </section>
  );
}
