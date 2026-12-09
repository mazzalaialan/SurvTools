import { Clock, Pause, Play, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Track } from '@/core/model/types';
import { useSettings } from '@/core/settings/settings';
import { formatAltitude, formatDistance } from '@/core/units/units';
import { ACTIVITIES } from '@/modules/training/activities';
import { formatClock, formatPace } from '@/modules/training/stats';
import { buildTimeline, heartAt, playedLines, positionAt, speedAt } from './timeline';
import { useTimelineCursor } from './timelineStore';

/** Velocidades de reproducción: cuántos segundos del recorrido pasan por cada segundo. */
const SPEEDS = [10, 30, 60] as const;
/** Sin hora en los puntos se reproduce como si se caminara a este paso (m/s), multiplicado por la velocidad elegida. */
const WALK_MS = 1.4;

/**
 * Línea de tiempo de un recorrido (o de los de una salida) en el mapa (pendiente 28): una barra para deslizar, con ▶/⏸, que marca en el mapa
 * dónde estabas en ese momento y pinta lo ya recorrido. Abajo se lee la hora, el tiempo desde el inicio, la distancia, la altura, el ritmo o la
 * velocidad y el pulso. Etapa T1: el mapa queda quieto y solo se corre si la marca sale de la vista.
 */
export function TrackTimeline({ tracks }: { tracks: Track[] }) {
  const { t, i18n } = useTranslation();
  const units = useSettings((s) => s.settings.units);
  const tl = useMemo(() => buildTimeline(tracks.map((tr) => ({ segments: tr.segments, heart: tr.heart }))), [tracks]);
  const [open, setOpen] = useState(true);
  const [value, setValue] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(30);
  const v = tl ? (value ?? tl.start) : 0;
  const first = tracks[0];
  const pace = !first?.vehicle && (first?.activity ? ACTIVITIES[first.activity]?.measure !== 'speed' : true);

  // La marca en el mapa (sin volver a dibujar la pantalla del mapa: ver timelineStore).
  const pos = tl ? positionAt(tl, v) : null;
  useEffect(() => {
    if (!tl || !pos || !open) {
      useTimelineCursor.setState({ cursor: null });
      return;
    }
    useTimelineCursor.setState({ cursor: { at: [pos.lon, pos.lat], played: playedLines(tl, pos) } });
  }, [tl, v, open]);
  useEffect(() => () => useTimelineCursor.setState({ cursor: null }), []);

  // Reproducción: avanza con cada cuadro según el tiempo real que pasó.
  const current = useRef(v);
  current.current = v;
  useEffect(() => {
    if (!playing || !tl) return;
    let frame = 0;
    let last: number | null = null;
    const step = (now: number) => {
      const dt = last === null ? 0 : Math.min(0.25, (now - last) / 1000);
      last = now;
      const next = Math.min(tl.end, current.current + dt * speed * (tl.by === 'time' ? 1 : WALK_MS));
      current.current = next;
      setValue(next);
      if (next >= tl.end) setPlaying(false);
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, tl]);

  if (!tl || !pos) return null;
  if (!open)
    return (
      <button className="btn track-timeline-open" type="button" onClick={() => setOpen(true)} data-testid="timeline-open">
        <Clock size={16} /> {t('tracks.timeline.open')}
      </button>
    );

  const parts: string[] = [];
  if (pos.t !== null) {
    parts.push(new Date(pos.t * 1000).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    parts.push(t('tracks.timeline.elapsed', { time: formatClock(pos.t - tl.start) }));
  }
  parts.push(formatDistance(pos.d, units, i18n.language));
  if (pos.ele !== null) parts.push(formatAltitude(pos.ele, units, i18n.language));
  const ms = speedAt(tl, v);
  if (ms !== null && ms > 0.2) parts.push(pace ? t('tracks.timeline.pace', { pace: formatPace(1000 / ms) }) : t('tracks.timeline.speed', { speed: (ms * 3.6).toLocaleString(i18n.language, { maximumFractionDigits: 1 }) }));
  const bpm = heartAt(tl.heart, pos.t);
  if (bpm !== null) parts.push(t('tracks.timeline.bpm', { n: bpm }));
  if (pos.inGap) parts.push(t('tracks.timeline.gap'));
  const readout = parts.join(' · ');

  return (
    <div className="card track-timeline" role="group" aria-label={t('tracks.timeline.label')} data-testid="track-timeline" onPointerDown={(e) => e.stopPropagation()}>
      <div className="track-timeline-row">
        <button
          className="icon-btn"
          type="button"
          onClick={() => {
            if (!playing && v >= tl.end) setValue(tl.start);
            setPlaying((p) => !p);
          }}
          aria-label={t(playing ? 'tracks.timeline.pause' : 'tracks.timeline.play')}
          title={t(playing ? 'tracks.timeline.pause' : 'tracks.timeline.play')}
          data-testid="timeline-play"
        >
          {playing ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <input
          className="track-timeline-range"
          type="range"
          min={tl.start}
          max={tl.end}
          step={tl.by === 'time' ? 1 : Math.max(1, (tl.end - tl.start) / 2000)}
          value={v}
          onChange={(e) => {
            setPlaying(false);
            setValue(Number(e.target.value));
          }}
          aria-label={t(tl.by === 'time' ? 'tracks.timeline.byTime' : 'tracks.timeline.byDistance')}
          aria-valuetext={readout}
          data-testid="timeline-range"
        />
        <button className="icon-btn" type="button" onClick={() => setOpen(false)} aria-label={t('tracks.timeline.close')} title={t('tracks.timeline.close')} data-testid="timeline-close">
          <X size={18} />
        </button>
      </div>
      <div className="track-timeline-row">
        <p className="track-timeline-readout" aria-live="off" data-testid="timeline-readout">
          {readout}
        </p>
        <div className="track-timeline-speeds" role="group" aria-label={t('tracks.timeline.speedLabel')}>
          {SPEEDS.map((n) => (
            <button key={n} type="button" className="chip" aria-pressed={speed === n} onClick={() => setSpeed(n)} data-testid={`timeline-speed-${n}`}>
              ×{n}
            </button>
          ))}
        </div>
      </div>
      {tl.by === 'distance' && <p className="hint track-timeline-note">{t('tracks.timeline.noTime')}</p>}
    </div>
  );
}
