import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BatteryWarning } from 'lucide-react';
import { groupLink, type GroupLinkStatus } from './nearby';

/**
 * Pedido de exclusión del ahorro de batería del modo grupo, con los pasos de cada marca (etapa 0, docs/investigaciones/celular-a-celular.md
 * §7: en el Redmi, MIUI cortaba la conexión con el ahorro por defecto y llegó a cerrar la app aun con «Sin restricciones»). Solo en la APK.
 * Xiaomi lo pide aunque ya esté excluida (falta el inicio automático y el candado), hasta que la persona toque «Listo».
 */
export type Brand = 'xiaomi' | 'samsung' | 'other';

/** Redmi y POCO informan «Xiaomi» como fabricante; se aceptan igual por si algún modelo los informa aparte. */
export function brandOf(manufacturer: string): Brand {
  const m = manufacturer.toLowerCase();
  if (/xiaomi|redmi|poco/.test(m)) return 'xiaomi';
  return m.includes('samsung') ? 'samsung' : 'other';
}

const DONE_KEY = 'vikarg.group.batteryStepsDone';

export function BatteryCard() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<GroupLinkStatus | null>(null);
  const [done, setDone] = useState(() => localStorage.getItem(DONE_KEY) === '1');

  const refresh = useCallback(() => void groupLink?.status().then(setStatus, () => undefined), []);
  useEffect(() => {
    refresh();
    // Al volver de los ajustes del sistema.
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  if (!groupLink || !status) return null;
  const plugin = groupLink;
  const brand = brandOf(status.manufacturer);
  if (status.batteryExempt && (brand !== 'xiaomi' || done)) return null;

  return (
    <section className="card stack" data-testid="group-battery">
      <h2 className="section-title" style={{ marginTop: 0 }}>
        <BatteryWarning size={18} aria-hidden /> {t('group.battery.title')}
      </h2>
      <p style={{ margin: 0 }}>{t('group.battery.intro')}</p>
      {!status.batteryExempt && (
        <button type="button" className="btn btn-primary" onClick={() => void plugin.requestBatteryExemption()} data-testid="group-battery-allow">
          {t('group.battery.allow')}
        </button>
      )}
      <p className="hint" style={{ margin: 0 }}>
        {t(`group.battery.steps.${brand}`)}
      </p>
      <div className="row wrap">
        {brand === 'xiaomi' && (
          <button type="button" className="btn" onClick={() => void plugin.openAppSettings({ autostart: true })}>
            {t('group.battery.openAutostart')}
          </button>
        )}
        <button type="button" className="btn" onClick={() => void plugin.openAppSettings({ autostart: false })}>
          {t('group.battery.openApp')}
        </button>
        {brand === 'xiaomi' && status.batteryExempt && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              localStorage.setItem(DONE_KEY, '1');
              setDone(true);
            }}
          >
            {t('group.battery.done')}
          </button>
        )}
      </div>
    </section>
  );
}
