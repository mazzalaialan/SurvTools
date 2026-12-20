import { useTranslation } from 'react-i18next';
import { UnofficialNotice } from './Notice';
import { useSettings, type Country } from '@/core/settings/settings';

/**
 * Aclaración pedida por el SMN: en Argentina, las alertas meteorológicas y
 * los avisos oficiales a la población son competencia exclusiva del SMN; la
 * app usa datos meteorológicos solo como información orientativa.
 * En Brasil la aclaración es la equivalente con el INMET y la Defesa Civil (las alertas del INMET se reproducen como informativas).
 * En los demás países (relevamiento del 2026-12-03, docs/investigaciones/cobertura-por-pais.md) se nombra al servicio meteorológico oficial
 * de cada uno, con el enlace a sus alertas: antes veían el texto del SMN, que habla del «territorio argentino».
 */
const OTHER: Partial<Record<Country, { org: string; url: string }>> = {
  CL: { org: 'Dirección Meteorológica de Chile (DMC)', url: 'https://www.meteochile.gob.cl' },
  UY: { org: 'Instituto Uruguayo de Meteorología (INUMET)', url: 'https://www.inumet.gub.uy/alerta' },
  BO: { org: 'Servicio Nacional de Meteorología e Hidrología (SENAMHI)', url: 'https://senamhi.gob.bo' },
  PE: { org: 'Servicio Nacional de Meteorología e Hidrología del Perú (SENAMHI)', url: 'https://www.senamhi.gob.pe' },
  PY: { org: 'Dirección de Meteorología e Hidrología (DMH)', url: 'https://www.meteorologia.gov.py' },
};

/** `dismissible`: en Clima y en el mapa del clima se puede ocultar (uno solo para las dos pantallas); en «Acerca de» y Licencias queda fijo. */
export function OfficialWeatherNotice({ dismissible = false }: { dismissible?: boolean }) {
  const { t } = useTranslation();
  const country = useSettings((s) => s.settings.country);
  const other = OTHER[country];
  const [text, link, url] =
    country === 'BR'
      ? [t('legal.br'), t('legal.brLink'), 'https://alertas2.inmet.gov.br']
      : other
        ? [t('legal.other', { org: other.org }), t('legal.otherLink', { org: other.org }), other.url]
        : [t('legal.smn'), t('legal.smnLink'), 'https://www.smn.gob.ar/alertas'];
  return (
    <UnofficialNotice id={dismissible ? 'legal.weather' : undefined} testId="official-weather-notice">
      {text}{' '}
      <a href={url} target="_blank" rel="noreferrer">
        {link}
      </a>
    </UnofficialNotice>
  );
}
