import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Radio } from 'lucide-react';
import type { Country } from '@/core/settings/settings';
import { useOnline } from '@/core/useOnline';
import { loadCountryData } from './country';
import { usePlaceCountries } from './usePlaceCountry';
import { nearestRadio, type EmergencyData } from './data';
import { formatDistance } from './parts';
import { nearestFm, streamSource, streamUrl } from './radioListen';
import { PhoneRadioBlock, StreamButton, useStreamState } from './ListenControls';
import { FavoriteButton } from './radioFavorites';

/**
 * Radio Nacional (o la red pública de cada país) más cercana al lugar elegido: AM y FM para una radio a pilas y, con red, la transmisión por
 * internet. Estaba en Radio; desde el 2026-12-17 va en Radio AM/FM (Comunicaciones).
 */
export function NationalStations({ place }: { place: { lat: number; lon: number } | null }) {
  const { t, i18n } = useTranslation();
  // El país es el del lugar elegido, no el de Ajustes; a menos de 50 km de la frontera, también las emisoras del país vecino.
  const { country, near } = usePlaceCountries(place);
  const nearKey = near.join(',');
  const [data, setData] = useState<Partial<Record<Country, EmergencyData>>>({});
  const [packageMissing, setPackageMissing] = useState(false);
  useEffect(() => {
    let live = true;
    setPackageMissing(false);
    void Promise.all(
      near.map((c) =>
        loadCountryData(c).then(
          (d) => [c, d.emergency] as const,
          () => [c, null] as const,
        ),
      ),
    ).then((res) => {
      if (!live) return;
      // Sin el paquete del país del lugar (sin conexión y sin bajar) se avisa; el de un vecino que falta simplemente no suma.
      setPackageMissing(res.some(([c, d]) => c === country && d === null));
      setData(Object.fromEntries(res.filter((r): r is readonly [Country, EmergencyData] => r[1] !== null)));
    });
    return () => {
      live = false;
    };
  }, [nearKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Argentina: "Radio Nacional"; los demás países, con su título y su aclaración.
  const radioKey = (key: 'nacionalTitle') => (country === 'AR' ? `radio.${key}` : `radio.${key}${country}`);
  // Las más cercanas del país del lugar y de los países vecinos a menos de 50 km de su frontera: siempre la más cercana de cada país
  // (aunque del otro lado queden más lejos que las tres de este) y el resto hasta tres, por distancia.
  const stations = useMemo(() => {
    if (!place) return [];
    const perCountry = near.flatMap((c) => (data[c] ? [nearestRadio(data[c]!, place.lat, place.lon).map((s) => ({ ...s, country: c }))] : []));
    const first = perCountry.flatMap((l) => (l[0] ? [l[0]] : []));
    const rest = perCountry.flat().filter((s) => !first.includes(s)).sort((x, y) => x.distance - y.distance);
    return [...first, ...rest].slice(0, Math.max(3, first.length)).sort((x, y) => x.distance - y.distance);
  }, [data, nearKey, place?.lat, place?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const several = near.length > 1 && new Set(stations.map((s) => s.country)).size > 1;
  const fm = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const online = useOnline();
  const player = useStreamState();
  const tuneTo = nearestFm(stations);
  const streamCountries = online ? [...new Set(stations.filter((s) => streamUrl(s) !== null).map((s) => s.country))] : [];
  const failedStream = player?.status === 'error' ? stations.find((s) => `${s.country}-${s.call}-${s.city}` === player.key) : undefined;

  return (
      <section className="card stack" aria-labelledby="rn-title">
        <h2 id="rn-title" className="section-title" style={{ margin: 0 }}>{t(several ? 'radio.nacionalTitleMany' : radioKey('nacionalTitle'))}</h2>
        <p className="hint" style={{ margin: 0 }}>{t('radio.nacionalHint')}</p>
        {packageMissing ? (
          <p className="empty">{t('radio.packageMissing', { country: t(`country.${country}`) })}</p>
        ) : !place ? (
          <p className="empty">{t('emergency.needPlace')}</p>
        ) : (
          <ul className="list" data-testid="radio-stations">
            {stations.map((s, i) => (
              <li key={`${s.call}-${s.city}`} className="contact-row">
                <Radio size={22} aria-hidden className={i === 0 ? 'contact-icon contact-icon-fire' : 'contact-icon'} />
                <span className="list-main">
                  <span className="list-title">
                    {s.call} · {s.city}
                  </span>
                  <span className="list-sub">
                    {[several ? t(`country.${s.country}`) : null, s.province, t('radio.distance', { distance: formatDistance(s.distance, i18n.language) })].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="contact-actions">
                  <span className="radio-freqs">
                    {s.am !== null && <strong>AM {s.am}</strong>}
                    {s.fm !== null && <strong>FM {fm.format(s.fm)}</strong>}
                  </span>
                  {online && streamUrl(s) && (
                    <>
                      <FavoriteButton station={{ key: `${s.country}-${s.call}-${s.city}`, name: `${s.call} · ${s.city}`, sub: s.province ?? '', url: streamUrl(s)! }} />
                      <StreamButton name={`${s.call} · ${s.city}`} id={`${s.country}-${s.call}-${s.city}`} url={streamUrl(s)!} />
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {failedStream && (
          <p className="hint" role="alert" style={{ margin: 0 }} data-testid="radio-listen-error">
            {t('radio.listen.error', { name: `${failedStream.call} · ${failedStream.city}` })}
          </p>
        )}
        {streamCountries.length > 0 && (
          <p className="hint" style={{ margin: 0 }}>{t('radio.listen.streamNote', { source: streamCountries.map((c) => streamSource(c)).join(' · ') })}</p>
        )}
        {place && !packageMissing && <PhoneRadioBlock tune={tuneTo ? { call: tuneTo.call, city: tuneTo.city, fm: fm.format(tuneTo.fm) } : null} />}
        {(several ? [...new Set(stations.map((s) => s.country))] : [country]).map((c) => (
          <p key={c} className="hint" style={{ margin: 0 }}>{t(c === 'AR' ? 'radio.nacionalNote' : `radio.nacionalNote${c}`)}</p>
        ))}
      </section>
  );
}
