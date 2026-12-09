import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { distanceMeters } from '@/core/geo/geo';
import type { Track } from '@/core/model/types';
import { useSettings } from '@/core/settings/settings';
import { formatAltitude, formatDistance } from '@/core/units/units';
import { ScrubChart, type ScrubPoint } from '@/ui/ScrubChart';
import { displayHeights } from './gpx';

/**
 * Perfil de altura: distancia recorrida contra altura. La fuente es la altura del suelo guardada en el recorrido (`Track.ground`, ver `displayHeights`) y,
 * si no la tiene, la que midió el GPS, ya alisada (la cruda tiene saltos de ±20 m que el terreno no tiene: ver `smoothElevations`). El pie dice el rango
 * del mismo perfil que se dibuja (y si es la altura del suelo); al tocarlo, la altura y la distancia de ese punto.
 */
export function ElevationProfile({ track }: { track: Track }) {
  const { t, i18n } = useTranslation();
  const units = useSettings((s) => s.settings.units);
  const chart = useMemo(() => {
    const pts: [number, number][] = [];
    let acc = 0;
    const { source, heights } = displayHeights(track.segments, track.ground);
    track.segments.forEach((seg, k) => {
      const smooth = heights[k]!;
      for (let i = 0; i < seg.length; i++) {
        const [lat, lon] = seg[i]!;
        if (i > 0) acc += distanceMeters({ lat: seg[i - 1]![0], lon: seg[i - 1]![1] }, { lat, lon });
        const e = smooth[i];
        if (e !== null && e !== undefined) pts.push([acc, e]);
      }
    });
    if (pts.length < 2) return null;
    const min = Math.min(...pts.map((p) => p[1]));
    const max = Math.max(...pts.map((p) => p[1]));
    const W = 300;
    const H = 80;
    const span = Math.max(1, max - min);
    const total = Math.max(1, acc);
    const xy: ScrubPoint[] = pts.map(([d, e]) => ({ x: (d / total) * W, y: H - ((e - min) / span) * (H - 6) - 3 }));
    const line = xy.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    return { line, area: `0,${H} ${line} ${W},${H}`, min, max, pts, xy, source };
  }, [track]);
  if (!chart) return null;
  return (
    <figure className="track-profile" data-testid="track-profile">
      <ScrubChart
        points={chart.xy}
        label={t('tracks.profile')}
        testId="track-profile"
        readout={(i) => {
          const [d, e] = chart.pts[i]!;
          return t('tracks.profileAt', { alt: formatAltitude(e, units, i18n.language), dist: formatDistance(d, units, i18n.language) });
        }}
        caption={t(chart.source === 'terrain' ? 'tracks.profileRangeGround' : 'tracks.profileRange', {
          min: formatAltitude(chart.min, units, i18n.language),
          max: formatAltitude(chart.max, units, i18n.language),
        })}
      >
        <polygon points={chart.area} className="track-profile-area" />
        <polyline points={chart.line} className="track-profile-line" fill="none" />
      </ScrubChart>
    </figure>
  );
}
