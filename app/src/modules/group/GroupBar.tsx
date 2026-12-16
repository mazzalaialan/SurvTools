import { Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { currentSession, groupUnread, useGroupVersion } from './active';
import { groupLink } from './nearby';
import { GROUP_PATH } from './text';

/** Barra fina, en todas las pantallas, mientras el grupo está prendido (como la de grabación, pero de una línea). Solo en la APK: en la web no conecta. */
export function GroupBar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  useGroupVersion();
  const session = currentSession();
  if (!groupLink || !session || pathname === GROUP_PATH) return null;
  const peers = session.peers.length;
  const state = session.error ? 'off' : peers > 0 ? 'on' : 'searching';
  const text = state === 'off' ? t('group.bar.off') : state === 'on' ? t('group.nearby', { count: peers }) : t('group.bar.searching');
  const { count, urgent } = groupUnread();
  const pill = count ? t(urgent ? 'group.bar.urgent' : 'group.bar.unread', { count }) : '';
  const label = [t('group.bar.open'), text, pill].filter(Boolean).join(': ');
  return (
    <Link to={GROUP_PATH} className={`group-bar group-${state}${count && urgent ? ' group-bar-urgent' : ''}`} aria-label={label} data-testid="group-bar">
      <span className="group-dot" aria-hidden />
      <Users size={16} aria-hidden />
      <strong>{t('group.title')}</strong>
      <span className="group-bar-text">{text}</span>
      {count > 0 && (
        <span className={`group-unread${urgent ? ' urgent' : ''}`} aria-hidden data-testid="group-unread">
          {pill}
        </span>
      )}
    </Link>
  );
}
