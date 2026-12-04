import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings, type Country } from '@/core/settings/settings';
import { useCountryPackStore } from '@/modules/emergency/useCountryPacks';
import { storedPackFiles } from '@/modules/emergency/countryDownload';
import { hasFaunaData, isCountryPack, loadFaunaData } from '@/modules/fauna/fauna';
import { hasLimits, LIMITS_COUNTRIES, limitsFile, loadLimits, type LimitsData } from './limits';

type State = { status: 'loading' } | { status: 'none' } | { status: 'notDownloaded' } | { status: 'ready'; data: LimitsData };

/**
 * Los límites de 2.º nivel del país, si están guardados. Vienen con el paquete de fauna y con el de plantas: si uno de esos está bajado
 * pero los límites todavía no (paquetes bajados antes de que fueran un archivo aparte), se bajan ahora. Sin conexión, un `fauna-AR.json`
 * viejo (con los departamentos adentro) sirve igual.
 */
async function readLimits(country: Country): Promise<LimitsData | null> {
  if (await hasLimits(country)) return loadLimits(country);
  if (await hasFaunaData(country)) {
    const fauna = await loadFaunaData(country);
    if (fauna && !isCountryPack(fauna) && fauna.provinces.some((p) => p.departments?.length))
      return {
        version: 1,
        generatedAt: fauna.generatedAt,
        country,
        levels: ['provincia', 'departamento'],
        source: { name: 'Instituto Geográfico Nacional (IGN)', license: 'CC BY 4.0' },
        regions: fauna.provinces.filter((p) => p.departments?.length).map((p) => ({ name: p.name, depts: p.departments! })),
      };
  }
  if ((await storedPackFiles([country])).includes(limitsFile(country))) return loadLimits(country);
  return null;
}

export function useLimits(): State {
  const country = useSettings((s) => s.settings.country);
  const [state, setState] = useState<State>({ status: 'loading' });
  // Se vuelve a leer cuando se baja o se borra uno de los paquetes que traen los límites.
  const version = useCountryPackStore((s) => (s.busyFauna || s.busyPlants ? -1 : JSON.stringify([s.fauna[country] ?? null, s.plants[country] ?? null])));
  useEffect(() => {
    if (!LIMITS_COUNTRIES.includes(country)) {
      setState({ status: 'none' });
      return;
    }
    let alive = true;
    void readLimits(country)
      .catch(() => null)
      .then((data) => alive && setState(data ? { status: 'ready', data } : { status: 'notDownloaded' }));
    return () => {
      alive = false;
    };
  }, [country, version]);
  return state;
}

/**
 * Muestra su contenido con los límites del país. Sin ellos, `offer` (el botón para bajar un paquete que los trae); en un país sin
 * límites cargados, nada.
 */
export function LimitsGate({ children, offer }: { children: (limits: LimitsData) => ReactNode; offer: ReactNode }) {
  const { t } = useTranslation();
  const state = useLimits();
  if (state.status === 'loading') return <p className="muted">{t('fauna.loading')}</p>;
  if (state.status === 'none') return null;
  if (state.status === 'notDownloaded') return <>{offer}</>;
  return <>{children(state.data)}</>;
}
