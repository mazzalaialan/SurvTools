import { useTranslation } from 'react-i18next';
import { useSettings } from '@/core/settings/settings';
import { countryHelp, telOf } from './types';

/** Los teléfonos de ayuda del país elegido en Ajustes, en el idioma de la app (ver `countryHelp`). */
export function useCountryHelp() {
  const country = useSettings((s) => s.settings.country);
  const lang = useSettings((s) => s.settings.language);
  return countryHelp(country, lang);
}

/**
 * Botones «Llamar al centro toxicológico» y «Llamar a la ambulancia» del país (plantas y hongos). Si el país no tiene centro toxicológico
 * cargado, queda solo el de la ambulancia, como principal.
 */
export function PoisonCallButtons({ testId }: { testId: string }) {
  const { t } = useTranslation();
  const h = useCountryHelp();
  return (
    <div className="farm-actions">
      {h.poison && (
        <a className="btn btn-primary" href={telOf(h.poison)} data-testid={testId}>
          {t('plants.callCni', { name: h.poisonName, number: h.poison })}
        </a>
      )}
      <a className={h.poison ? 'btn' : 'btn btn-primary'} href={telOf(h.ambulance)}>
        {t('plants.call107', { number: h.ambulance })}
      </a>
    </div>
  );
}
