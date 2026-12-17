import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { RadioReceiver, Square } from 'lucide-react';
import { stopStream, useStreamState } from './ListenControls';

const PAGE = '/comms/radio-am-fm';

/** Barra fina, en todas las pantallas, mientras suena una emisora (como la del grupo): lleva a Radio AM/FM y la para. */
export function NowPlayingBar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const state = useStreamState();
  if (!state || pathname === PAGE) return null;
  const text = t(`radio.amFm.status.${state.status}`);
  return (
    <div className="group-bar now-playing" data-testid="now-playing">
      <Link to={PAGE} className="now-playing-link" aria-label={`${t('modules.radioAmFm.title')}: ${state.name}, ${text}`}>
        <RadioReceiver size={16} aria-hidden />
        <strong className="group-bar-text">{state.name}</strong>
        <span className="group-bar-text">{text}</span>
      </Link>
      <button type="button" className="icon-btn" onClick={stopStream} aria-label={t('radio.listen.stop', { name: state.name })} data-testid="now-playing-stop">
        <Square size={16} aria-hidden />
      </button>
    </div>
  );
}
