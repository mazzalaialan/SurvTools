import { useTranslation } from 'react-i18next';
import { RadioReceiver, WifiOff } from 'lucide-react';
import { usePlacePicker } from '@/modules/waypoints/PlacePicker';
import { useOnline } from '@/core/useOnline';
import { NationalStations } from './NationalStations';
import { StationCatalog } from './StationCatalog';
import { usePlaceCountry } from './usePlaceCountry';
import { canPlayUrl, PhoneRadioBlock, StreamButton } from './ListenControls';
import { FavoriteButton, useFavorites } from './radioFavorites';

/**
 * Radio AM/FM (Comunicaciones, pedido del dueño, 2026-12-17): tus emisoras favoritas y la Radio Nacional más cercana, por internet o para
 * sintonizar en la radio del teléfono, y el catálogo de emisoras del país (StationCatalog). Lo que suena sigue al cambiar de pantalla
 * (NowPlayingBar).
 */
export function RadioAmFmPage() {
  const { t } = useTranslation();
  const { place, picker } = usePlacePicker();
  const online = useOnline();
  const favorites = useFavorites();
  const country = usePlaceCountry(place);
  return (
    <div className="stack">
      <h1 className="page-title">{t('modules.radioAmFm.title')}</h1>
      {!online && (
        <section className="card stack" role="status" data-testid="radio-offline">
          <h2 className="section-title" style={{ margin: 0 }}>
            <WifiOff size={16} aria-hidden /> {t('radio.amFm.offlineTitle')}
          </h2>
          <p className="hint" style={{ margin: 0 }}>{t('radio.amFm.offline')}</p>
          <PhoneRadioBlock tune={null} />
        </section>
      )}
      <section className="card stack" aria-labelledby="fav-title" data-testid="radio-favorites">
        <h2 id="fav-title" className="section-title" style={{ margin: 0 }}>{t('radio.amFm.favorites')}</h2>
        {favorites.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>{t('radio.amFm.favoritesEmpty')}</p>
        ) : (
          <ul className="list">
            {favorites.map((f) => (
              <li key={f.key} className="contact-row">
                <RadioReceiver size={22} aria-hidden className="contact-icon" />
                <span className="list-main">
                  <span className="list-title">{f.name}</span>
                  <span className="list-sub">{online || !f.url ? f.sub : [f.sub, t('radio.amFm.needsNet')].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="contact-actions">
                  <FavoriteButton station={f} />
                  {online && canPlayUrl(f.url) && <StreamButton name={f.name} id={f.key} url={f.url} />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {picker}
      {/* Lo de emergencia primero: la Radio Nacional más cercana, después el resto de las emisoras. */}
      <NationalStations place={place} />
      <StationCatalog country={country} place={place} />
    </div>
  );
}
