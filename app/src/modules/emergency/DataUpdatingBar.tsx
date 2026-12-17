import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { updatingStore } from './dataFile';

/** Barra fina bajo la cabecera mientras una pantalla espera datos más nuevos (por ejemplo, el catálogo de radios de una APK recién instalada). */
export function DataUpdatingBar() {
  const { t } = useTranslation();
  const on = useSyncExternalStore(updatingStore.subscribe, updatingStore.get);
  if (!on) return null;
  return (
    <div className="data-updating" role="status" data-testid="data-updating">
      <span>{t('common.updatingData')}</span>
      <span className="progress progress-waiting" aria-hidden="true">
        <span className="progress-bar" />
      </span>
    </div>
  );
}
