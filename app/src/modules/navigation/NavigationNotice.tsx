import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';
import { DismissNoticeButton, useNotice } from '@/ui/Notice';

/** Aviso de toda la sección Navegación: son datos orientativos, nunca oficiales. Se puede dar por leído. */
export function NavigationNotice() {
  const { t } = useTranslation();
  const { hidden, dismiss } = useNotice('navigation.notice');
  if (hidden) return null;
  return (
    <p className="rain-notice" role="note" data-testid="navigation-notice" style={{ margin: 0 }}>
      <TriangleAlert size={20} aria-hidden />
      <span className="update-text">
        <strong>{t('navigation.noticeTitle')}</strong>
        <span className="hint">{t('navigation.notice')}</span>
        <DismissNoticeButton onClick={dismiss} />
      </span>
    </p>
  );
}
