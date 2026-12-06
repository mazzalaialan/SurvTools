import { useTranslation } from 'react-i18next';
import { OZONE_HOLE_DU, polarXY, type OzoneDay, type PolarView } from './ozone';
import coasts from './polarCoasts.json';

/**
 * Gráfico del agujero de ozono (pedido del dueño, 2026-12-06): el hemisferio sur visto desde el polo, con América del Sur arriba. En el
 * mapa común no se ve (Mercator no llega al polo y estira la Antártida). La imagen del ozono la arma el servidor (CAMS, solo ozono, al
 * sur de 30° S) y acá se le dibujan encima las costas (Natural Earth, dominio público), los paralelos y tu ubicación, con la misma
 * proyección.
 */

const SIZE = 300;
const PARALLELS = [-40, -50, -60, -70, -80];

export function OzoneHoleChart({ day, view, here }: { day: OzoneDay; view: PolarView; here?: { lat: number; lon: number } | null }) {
  const { t, i18n } = useTranslation();
  const n1 = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const xy = (lat: number, lon: number) => {
    const p = polarXY(view, lat, lon);
    return [p.x * SIZE, p.y * SIZE] as const;
  };
  const coastPaths = coasts.lines
    .map((line) => line.map(([lon, lat], i) => `${i ? 'L' : 'M'}${xy(lat!, lon!).map((v) => v.toFixed(1)).join(' ')}`).join(''))
    .join('');
  const radius = (lat: number) => ((lat + 90) / (view.edgeLat + 90)) * (SIZE / 2);
  const showHere = here && here.lat <= view.edgeLat;
  const hole = day.polarMinDu != null && day.polarMinDu < OZONE_HOLE_DU;
  return (
    <figure className="stack" style={{ gap: 'var(--space-2, 0.5rem)', margin: 0 }} data-testid="ozone-hole-chart">
      <figcaption>
        <strong>{t('weatherMap.ozone.holeChart.title')}</strong>
      </figcaption>
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        style={{ width: '100%', maxWidth: 360, alignSelf: 'center' }}
        role="img"
        aria-label={t('weatherMap.ozone.holeChart.aria')}
      >
        <defs>
          <clipPath id="ozone-hole-disc">
            <circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2} />
          </clipPath>
        </defs>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2} fill="var(--surface-2)" />
        <image href={day.polar} x={0} y={0} width={SIZE} height={SIZE} preserveAspectRatio="none" />
        <g fill="none" stroke="var(--text)" strokeOpacity={0.25} strokeWidth={0.6}>
          {PARALLELS.map((lat) => (
            <circle key={lat} cx={SIZE / 2} cy={SIZE / 2} r={radius(lat)} strokeDasharray="2 3" />
          ))}
        </g>
        <path d={coastPaths} fill="none" stroke="var(--text)" strokeWidth={0.9} strokeLinejoin="round" clipPath="url(#ozone-hole-disc)" />
        <circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2 - 0.5} fill="none" stroke="var(--border)" />
        {/* Las latitudes, sobre el océano Índico (a la derecha), donde no tapan costas. */}
        {PARALLELS.filter((lat) => lat >= -70).map((lat) => (
          <text key={lat} x={SIZE / 2 + radius(lat) - 2} y={SIZE / 2 - 3} fontSize={8} textAnchor="end" fill="var(--text)" opacity={0.7}>
            {Math.abs(lat)}°
          </text>
        ))}
        {showHere && (
          <circle cx={xy(here.lat, here.lon)[0]} cy={xy(here.lat, here.lon)[1]} r={4} fill="var(--accent)" stroke="var(--bg)" strokeWidth={1.5} data-testid="ozone-hole-here-dot" />
        )}
      </svg>
      <p style={{ margin: 0 }} data-testid="ozone-hole-summary">
        {day.polarMinDu == null
          ? null
          : hole
            ? t('weatherMap.ozone.holeChart.hole', { min: day.polarMinDu, area: n1.format(day.holeMkm2 ?? 0), du: OZONE_HOLE_DU })
            : t('weatherMap.ozone.holeChart.noHole', { min: day.polarMinDu, du: OZONE_HOLE_DU })}
      </p>
      <p className="hint" style={{ margin: 0 }}>
        {t('weatherMap.ozone.holeChart.note')}
        {showHere ? ` ${t('weatherMap.ozone.holeChart.hereDot')}` : ''}
      </p>
    </figure>
  );
}
