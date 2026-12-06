import { useTranslation } from 'react-i18next';
import { OzoneHoleChart } from './OzoneHoleChart';
import { localDay, OZONE_GRADIENT, OZONE_HOLE_DU, UV_COLORS, uvCategory, type OzoneCache, type OzoneDay } from './ozone';

const UV_KEYS = ['low', 'moderate', 'high', 'veryHigh', 'extreme'] as const;

/**
 * Opciones y explicación de la capa «Ozono y UV» debajo del mapa del clima: qué se dibuja (UV o ozono), qué día, la escala, con el ozono
 * el gráfico del agujero visto desde el polo (OzoneHoleChart), los números de tu ubicación (guardados para verlos sin conexión) y el crédito de Copernicus, que es obligatorio (CC BY 4.0).
 */
export function OzonePanel({
  data,
  days,
  dayIdx,
  setDayIdx,
  mode,
  setMode,
  online,
}: {
  data: OzoneCache | null;
  /** Días de hoy en adelante. */
  days: OzoneDay[];
  dayIdx: number;
  setDayIdx: (i: number) => void;
  mode: 'uv' | 'ozone';
  setMode: (m: 'uv' | 'ozone') => void;
  online: boolean;
}) {
  const { t, i18n } = useTranslation();
  if (!data || days.length === 0) {
    return (
      <p className="hint" style={{ margin: 0 }} data-testid="ozone-status">
        {t(online ? 'weatherMap.ozone.waiting' : 'weatherMap.ozone.noData')}
      </p>
    );
  }
  const n1 = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
  const runFmt = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const dayLabel = (d: OzoneDay, i: number) =>
    days[0]!.date === localDay() && i < 2 ? t(i === 0 ? 'weatherMap.ozone.today' : 'weatherMap.ozone.tomorrow') : weekday.format(new Date(`${d.date}T12:00:00Z`));
  const day = days[dayIdx]!;
  const point = data.point?.days.find((p) => p.date === day.date);
  const year = data.map.run.slice(0, 4);

  return (
    <div className="stack" style={{ gap: 'var(--space-2, 0.5rem)' }} data-testid="ozone-panel">
      <div className="chips" role="group" aria-label={t('weatherMap.ozone.what')}>
        {(['uv', 'ozone'] as const).map((m) => (
          <button key={m} type="button" className="chip" aria-pressed={mode === m} onClick={() => setMode(m)} data-testid={`ozone-mode-${m}`}>
            {t(`weatherMap.ozone.mode.${m}`)}
          </button>
        ))}
      </div>
      <div className="chips" role="group" aria-label={t('weatherMap.ozone.day')}>
        {days.map((d, i) => (
          <button key={d.date} type="button" className="chip" aria-pressed={i === dayIdx} onClick={() => setDayIdx(i)}>
            {dayLabel(d, i)}
          </button>
        ))}
      </div>

      {mode === 'uv' ? (
        <ul className="wmap-legend" aria-label={t('weatherMap.ozone.scale')}>
          {UV_KEYS.map((k) => (
            <li key={k}>
              <span className="wmap-swatch" style={{ background: UV_COLORS[k] }} aria-hidden /> {t(`weatherMap.quick.ozone.uv.${k}`)}
            </li>
          ))}
        </ul>
      ) : (
        <div aria-label={t('weatherMap.ozone.scale')}>
          <div style={{ height: 12, borderRadius: 6, background: OZONE_GRADIENT }} aria-hidden />
          <div className="hint" style={{ display: 'flex', justifyContent: 'space-between', margin: 0 }}>
            <span>150</span>
            <span>{t('weatherMap.ozone.holeMark', { du: OZONE_HOLE_DU })}</span>
            <span>300</span>
            <span>430 DU</span>
          </div>
        </div>
      )}

      <p className="hint" style={{ margin: 0 }}>{t(mode === 'uv' ? 'weatherMap.ozone.uvNote' : 'weatherMap.ozone.ozoneNote', { du: OZONE_HOLE_DU })}</p>

      {mode === 'ozone' && day.polar && data.map.polarView && <OzoneHoleChart day={day} view={data.map.polarView} here={data.point} />}

      {point && (
        <p style={{ margin: 0 }} data-testid="ozone-here">
          {[
            point.uvMax !== null &&
              t('weatherMap.ozone.hereUv', { uv: n1.format(point.uvMax), level: t(`weatherMap.ozone.level.${uvCategory(point.uvMax)}`) }),
            point.uvClearMax !== null && t('weatherMap.ozone.hereClear', { uv: n1.format(point.uvClearMax) }),
            point.ozoneDu !== null && t('weatherMap.ozone.hereOzone', { du: point.ozoneDu }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {point?.ozoneDu != null && point.ozoneDu < OZONE_HOLE_DU && (
        <p className="hint" role="status" style={{ margin: 0 }} data-testid="ozone-hole-here">
          <strong>{t('weatherMap.ozone.holeHere')}</strong>
        </p>
      )}
      {point?.uvMax != null && Math.round(point.uvMax) >= 8 && (
        <p className="hint" style={{ margin: 0 }}>{t('weatherMap.ozone.protect')}</p>
      )}

      <p className="hint" style={{ margin: 0 }} data-testid="ozone-credit">
        {t('weatherMap.ozone.credit', { run: runFmt.format(new Date(data.map.run)), year })}
      </p>
    </div>
  );
}

