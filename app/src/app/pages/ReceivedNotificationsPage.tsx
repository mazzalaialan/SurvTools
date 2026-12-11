import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchReceivedPushes, type ReceivedPush } from '@/core/notifications/received';
import { useSettings } from '@/core/settings/settings';

/**
 * Avisos que el servidor mandó a este dispositivo en los últimos 7 días, con su texto completo. Hace falta sobre todo en la APK: ahí el aviso
 * de la barra solo dice «Tenés avisos nuevos» (por Google no viaja el contenido) y tocarlo abre esta pantalla.
 */
export function ReceivedNotificationsPage() {
  const { t, i18n } = useTranslation();
  const lang = useSettings((s) => s.settings.language);
  const [list, setList] = useState<ReceivedPush[] | null | 'error' | 'loading'>('loading');
  useEffect(() => {
    fetchReceivedPushes(lang).then(setList, () => setList('error'));
  }, [lang]);

  const when = (ms: number) => new Date(ms).toLocaleString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <div className="stack" data-testid="received-notifications">
      <div className="page-head">
        <h1 className="page-title" style={{ flex: 1 }}>{t('notifications.received.title')}</h1>
      </div>
      <p className="hint">{t('notifications.received.intro')}</p>
      {list === 'loading' && <p className="hint">{t('notifications.received.loading')}</p>}
      {list === 'error' && <p className="error">{t('notifications.received.error')}</p>}
      {list === null && <p className="hint">{t('notifications.received.noServer')}</p>}
      {Array.isArray(list) && list.length === 0 && <p className="hint">{t('notifications.received.empty')}</p>}
      {Array.isArray(list) &&
        list.map((n) => (
          <a key={`${n.sentAt}-${n.title}`} className="card" href={n.url} style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>
            <div className="hint" style={{ margin: 0 }}>{when(n.sentAt)}</div>
            <strong>{n.title}</strong>
            {n.body && <div style={{ whiteSpace: 'pre-line' }}>{n.body}</div>}
          </a>
        ))}
    </div>
  );
}
