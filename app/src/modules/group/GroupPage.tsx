import { useEffect, useState } from 'react';
import { useSettings } from '@/core/settings/settings';
import { useTranslation } from 'react-i18next';
import { Check, Eye, EyeOff, Globe, MapPin, MapPinOff, Pause, Play, ScanLine, Send, Siren, TriangleAlert, UserPlus, Users, WifiOff, Activity, Plane, Map as MapIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BarcodeScanner } from '@/ui/BarcodeScanner';
import { QrCode } from '@/ui/QrCode';
import { confirmAction } from '@/ui/confirm';
import { CopyButton } from '@/modules/emergency/parts';
import { codeToSecret, inviteQr, parseInviteQr, secretToCode } from './cipher';
import { currentSession, exitGroup, groupDb, hideMessages, markGroupRead, markUrgentSeen, resumeGroup, sendQuick, setArrivals, setDetectImpact, setGroupPaused, setNearAlerts, setPlaceAlerts, setRelay, setShareLocation, startGroup, useGroupVersion } from './active';
import { messageText, QUICK_KEY } from './text';
import { BatteryCard } from './BatteryCard';
import { useMates } from './mates';
import { groupLink } from './nearby';
import { createGroup, hex, joinGroup, loadGroup, memberLabels, needsAck, type GroupRow, type MemberRow, type MessageRow } from './session';
import { isUrgent, MsgType, QuickCode, type Body } from './wire';

/**
 * Modo grupo (celular a celular sin señal, etapa 1): crear o unirse a un grupo con QR o código, ver quiénes están cerca y mandar mensajes,
 * avisos y mensajes rápidos. Con la app abierta; con la app cerrada llega en la etapa 2.
 */
const QUICK = [QuickCode.ok, QuickCode.stopHere, QuickCode.needHelp, QuickCode.comingBack] as const;

interface View {
  group: GroupRow;
  members: Map<string, MemberRow>;
  messages: MessageRow[];
}

export function GroupPage() {
  const version = useGroupVersion();
  const [view, setView] = useState<View | null | undefined>(undefined);
  // En la APK la sesión ya arrancó al abrir la app; en la web (sin radio) arranca acá, para poder mandar y ver lo propio.
  useEffect(() => {
    void resumeGroup();
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const group = await loadGroup(groupDb);
      if (!group) return alive && setView(null);
      const now = Date.now() / 1000;
      const [members, messages] = await Promise.all([groupDb.members.toArray(), groupDb.messages.orderBy('created').reverse().toArray()]);
      if (alive && document.visibilityState === 'visible') void markGroupRead();
      if (alive) setView({ group, members: new Map(members.map((m) => [m.origin, m])), messages: messages.filter((m) => m.expires > now) });
    })();
    return () => {
      alive = false;
    };
  }, [version]);

  if (view === undefined) return null;
  return view ? <ActiveGroup view={view} /> : <NoGroup />;
}

function NoGroup() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [groupName, setGroupName] = useState('');
  const [myName, setMyName] = useState('');
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    await createGroup(groupDb, groupName, myName);
    await startGroup();
  }

  async function join(secret = codeToSecret(code), name = groupName) {
    if (!secret) return setError(t('group.badCode'));
    await joinGroup(groupDb, name.trim() || t('group.defaultName'), myName, secret);
    await startGroup();
  }

  function scanned(text: string) {
    const invite = parseInviteQr(text);
    if (!invite) return setError(t('group.badQr'));
    setScanning(false);
    if (!myName.trim()) {
      setGroupName(invite.name);
      setCode(secretToCode(invite.secret));
      return setError(t('group.needMyName'));
    }
    void join(invite.secret, invite.name);
  }

  const ready = myName.trim() && (mode === 'join' || groupName.trim());
  return (
    <div className="stack" data-testid="group-page">
      <h1 className="page-title">{t('modules.group.title')}</h1>
      <p className="hint" style={{ margin: 0 }}>
        {t('group.intro')}
      </p>
      <div className="segmented" role="group" aria-label={t('group.title')}>
        {(['create', 'join'] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => (setMode(m), setError(''))} data-testid={`group-mode-${m}`}>
            {t(`group.${m}`)}
          </button>
        ))}
      </div>
      <section className="card stack">
        <div className="field">
          <label htmlFor="group-my-name">{t('group.myName')}</label>
          <input id="group-my-name" value={myName} maxLength={40} onChange={(e) => setMyName(e.target.value)} autoComplete="nickname" />
        </div>
        <div className="field">
          <label htmlFor="group-name">{t(mode === 'create' ? 'group.groupName' : 'group.groupNameJoin')}</label>
          <input id="group-name" value={groupName} maxLength={40} onChange={(e) => setGroupName(e.target.value)} placeholder={t('group.groupNamePlaceholder')} />
        </div>
        {mode === 'join' && (
          <>
            <button type="button" className="btn btn-block" onClick={() => (setError(''), setScanning(true))} data-testid="group-scan">
              <ScanLine size={18} aria-hidden /> {t('group.scan')}
            </button>
            <div className="field">
              <label htmlFor="group-code">{t('group.code')}</label>
              <input
                id="group-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="K7QM-2XPA-…"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                style={{ fontFamily: 'monospace' }}
              />
            </div>
          </>
        )}
        {error && (
          <p className="hint" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        )}
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={!ready || (mode === 'join' && !code.trim())}
          onClick={() => void (mode === 'create' ? create() : join())}
          data-testid="group-submit"
        >
          {t(mode === 'create' ? 'group.createButton' : 'group.joinButton')}
        </button>
      </section>
      {scanning && <BarcodeScanner onDetected={scanned} onClose={() => setScanning(false)} />}
    </div>
  );
}

function ActiveGroup({ view }: { view: View }) {
  const { t, i18n } = useTranslation();
  const { group, members, messages } = view;
  const session = currentSession();
  const mine = hex(group.origin);
  const [text, setText] = useState('');
  const [alert, setAlert] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const peers = session?.peers.length ?? 0;
  // Lo oculto no aparece en la lista (salvo «Mostrar ocultos») ni queda destacado arriba.
  const visible = messages.filter((m) => !m.hidden);
  const hiddenCount = messages.length - visible.length;
  const listed = showHidden ? messages : visible;
  const urgent = visible.filter((m) => !m.mine && isUrgent(m.body));

  const labels = memberLabels(members.values());
  // Compañeros con posición: el botón «Ver en el mapa» abre el mapa encuadrándolos (MapsPage, ?companeros=1).
  const { mates } = useMates();
  const author = (m: MessageRow) => (m.origin === mine ? t('group.me') : (labels.get(m.origin) ?? t('group.someone')));
  const time = (s: number) => new Date(s * 1000).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const bodyText = (b: Body) => messageText(t, b);

  const send = (b: Body) => void session?.send(b);
  const quick = (code: QuickCode) => void sendQuick(code);
  /** La última posición que mandó ese teléfono (los mensajes van del más nuevo al más viejo). */
  const lastPosition = (origin: string) => messages.find((p) => p.origin === origin && p.body.type === MsgType.position);
  const mapLink = (m: MessageRow) =>
    m.body.type === MsgType.position
      ? `/orientation/go?lat=${m.body.lat.toFixed(6)}&lon=${m.body.lon.toFixed(6)}&name=${encodeURIComponent(author(m))}&view=map&back=/first-aid/group`
      : '';
  function sendText() {
    if (!text.trim()) return;
    send(alert ? { type: MsgType.alert, text: text.trim(), eventAt: 0, loud: false } : { type: MsgType.text, text: text.trim() });
    setText('');
    setAlert(false);
  }

  async function retry() {
    if (groupLink && (await groupLink.requestAll()).granted === false) return;
    await startGroup();
  }

  async function leave() {
    if (await confirmAction(t('group.leaveConfirm'))) await exitGroup();
  }

  const paused = !!group.paused;
  const sharing = group.shareLocation !== false;
  const internet = group.relay !== false;
  const detecting = !!group.detectImpact;
  const arrivals = group.arrivals !== false;
  const placeAlerts = group.placeAlerts !== false;
  const nearAlerts = group.nearAlerts !== false;
  const serverUrl = useSettings((s) => s.settings.serverUrl)?.trim();
  const status = paused ? t('group.paused') : !groupLink ? t(internet && serverUrl ? 'group.webRelay' : 'group.webOnly') : session?.error ? t('group.notRunning', { error: session.error }) : t('group.nearby', { count: peers });
  const code = secretToCode(group.secret);
  // El último pedido urgente de otro que no se marcó «Visto» (los mensajes van del más nuevo al más viejo); el resto queda en la lista.
  const pending = urgent.find((m) => m.created > (group.urgentSeenAt ?? 0));
  const pendingPosition = pending && lastPosition(pending.origin);
  // «Visto» se habilita 1,5 s después de que aparece la tarjeta: al aparecer empuja la pantalla y un toque que iba a «Necesito ayuda»
  // caía en «Visto» y la cerraba (prueba del 2026-12-16).
  const [armed, setArmed] = useState('');
  useEffect(() => {
    if (!pending) return;
    const id = setTimeout(() => setArmed(pending.id), 1_500);
    return () => clearTimeout(id);
  }, [pending?.id]);
  const [help, ...others] = [QuickCode.needHelp, ...QUICK.filter((c) => c !== QuickCode.needHelp)];
  return (
    <div className="stack" data-testid="group-page">
      <h1 className="page-title">{group.name}</h1>
      <section className="card stack" data-testid="group-status">
        <p style={{ margin: 0 }}>
          <strong>{status}</strong>
        </p>
        {members.size > 0 && (
          <p className="hint" style={{ margin: 0 }}>
            {t('group.members', { names: [...labels.values()].join(', ') })}
          </p>
        )}
        {mates.length > 0 && (
          <Link className="btn btn-block" to="/orientation/maps?companeros=1" data-testid="group-mates-map">
            <MapIcon size={18} aria-hidden /> {t('group.mapMates', { count: mates.length })}
          </Link>
        )}
        <div className="row">
          <button type="button" className={paused ? 'btn btn-primary' : 'btn'} style={{ flex: 1 }} onClick={() => void setGroupPaused(!paused)} data-testid="group-pause">
            {paused ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />} {paused ? t('group.resume') : t('group.pause')}
          </button>
          <button type="button" className="btn" style={{ flex: 1 }} onClick={() => setInviting(!inviting)} aria-expanded={inviting} data-testid="group-invite">
            <UserPlus size={18} aria-hidden /> {t('group.invite')}
          </button>
        </div>
        {!paused && (
          <p className="hint" style={{ margin: 0 }}>
            {t('group.pauseHint')}
          </p>
        )}
        <button type="button" className="btn group-alert-toggle" aria-pressed={sharing} onClick={() => void setShareLocation(!sharing)} data-testid="group-share-location">
          {sharing ? <MapPin size={18} aria-hidden /> : <MapPinOff size={18} aria-hidden />} {t(sharing ? 'group.locationShared' : 'group.locationOff')}
        </button>
        <p className="hint" style={{ margin: 0 }} data-testid="group-share-hint">
          {t(sharing ? 'group.shareLocationOn' : 'group.shareLocationOff')}
        </p>
        <button type="button" className="btn group-alert-toggle" aria-pressed={internet} onClick={() => void setRelay(!internet)} data-testid="group-internet">
          {internet ? <Globe size={18} aria-hidden /> : <WifiOff size={18} aria-hidden />} {t(internet ? 'group.internet' : 'group.internetOff')}
        </button>
        <p className="hint" style={{ margin: 0 }} data-testid="group-internet-hint">
          {t(!internet ? 'group.internetOffHint' : serverUrl ? 'group.internetHint' : 'group.internetNoServer')}
        </p>
        <button type="button" className="btn group-alert-toggle" aria-pressed={placeAlerts} onClick={() => void setPlaceAlerts(!placeAlerts)} data-testid="group-place-alerts">
          <MapPin size={18} aria-hidden /> {t(placeAlerts ? 'group.placeAlertsOn' : 'group.placeAlertsOff')}
        </button>
        <p className="hint" style={{ margin: 0 }} data-testid="group-place-alerts-hint">
          {t(placeAlerts ? 'group.placeAlertsOnHint' : 'group.placeAlertsOffHint')}
        </p>
        <button type="button" className="btn group-alert-toggle" aria-pressed={nearAlerts} onClick={() => void setNearAlerts(!nearAlerts)} data-testid="group-near-alerts">
          <Users size={18} aria-hidden /> {t(nearAlerts ? 'group.nearAlertsOn' : 'group.nearAlertsOff')}
        </button>
        <p className="hint" style={{ margin: 0 }} data-testid="group-near-alerts-hint">
          {t(!nearAlerts ? 'group.nearAlertsOffHint' : sharing ? 'group.nearAlertsOnHint' : 'group.nearAlertsNeedLocation')}
        </p>
        {groupLink && (
          <>
            <button type="button" className="btn group-alert-toggle" aria-pressed={detecting} onClick={() => void setDetectImpact(!detecting)} data-testid="group-impact">
              <Activity size={18} aria-hidden /> {t(detecting ? 'group.impactOn' : 'group.impactOff')}
            </button>
            <p className="hint" style={{ margin: 0 }}>
              {t(detecting ? 'group.impactOnHint' : 'group.impactOffHint')}
            </p>
            <button type="button" className="btn group-alert-toggle" aria-pressed={arrivals} onClick={() => void setArrivals(!arrivals)} data-testid="group-arrivals">
              <Plane size={18} aria-hidden /> {t(arrivals ? 'group.arrivalsOn' : 'group.arrivalsOff')}
            </button>
            <p className="hint" style={{ margin: 0 }}>
              {t(!arrivals ? 'group.arrivalsOffHint' : sharing ? 'group.arrivalsOnHint' : 'group.arrivalsNeedLocation')}
            </p>
          </>
        )}
        {!paused && groupLink && session?.error && (
          <button type="button" className="btn" onClick={() => void retry()} data-testid="group-retry">
            {t('group.retry')}
          </button>
        )}
      </section>
      {inviting && (
        <section className="card stack" data-testid="group-invite-card">
          <p className="hint" style={{ margin: 0 }}>
            {t('group.inviteHint')}
          </p>
          <QrCode text={inviteQr(group.name, group.secret)} label={t('group.qrLabel')} />
          <p style={{ margin: 0, fontFamily: 'monospace', fontSize: '1.1rem', textAlign: 'center' }} data-testid="group-code">
            {code}
          </p>
          <CopyButton text={code} label={t('group.copyCode')} />
        </section>
      )}

      {pending && (
        <section className="card stack group-urgent" role="status" aria-live="polite" data-testid="group-urgent">
          <strong>
            {author(pending)} · {time(pending.created)}
          </strong>
          <span>{bodyText(pending.body)}</span>
          <div className="row">
            {pendingPosition && (
              <Link className="btn" style={{ flex: 1 }} to={mapLink(pendingPosition)} data-testid="group-urgent-map">
                <MapPin size={18} aria-hidden /> {t('group.openMap')}
              </Link>
            )}
            <button type="button" className="btn" style={{ flex: 1 }} disabled={armed !== pending.id} onClick={() => void markUrgentSeen(pending.created)} data-testid="group-urgent-seen">
              <Check size={18} aria-hidden /> {t('group.seen')}
            </button>
          </div>
        </section>
      )}

      <div className="stack" role="group" aria-label={t('group.quickLabel')}>
        <button type="button" className="btn btn-danger btn-block" style={{ minHeight: 56 }} disabled={paused} onClick={() => void quick(help)} data-testid={`group-quick-${QUICK_KEY[help]}`}>
          <Siren size={20} aria-hidden /> {t(`group.quick.${QUICK_KEY[help]}`)}
        </button>
        <div className="row">
          {others.map((c) => (
            <button key={c} type="button" className="btn" style={{ flex: 1, minHeight: 56 }} disabled={paused} onClick={() => void quick(c)} data-testid={`group-quick-${QUICK_KEY[c]}`}>
              {t(`group.quick.${QUICK_KEY[c]}`)}
            </button>
          ))}
        </div>
      </div>

      {(visible.length > 0 || hiddenCount > 0) && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {visible.length > 0 && (
            <button type="button" className="btn" onClick={() => {
                setShowHidden(false);
                void hideMessages(visible.map((m) => m.id), true);
              }} data-testid="group-hide-all">
              <EyeOff size={18} aria-hidden /> {t('group.hideAll')}
            </button>
          )}
          {hiddenCount > 0 && (
            <button type="button" className="btn" aria-pressed={showHidden} onClick={() => setShowHidden(!showHidden)} data-testid="group-show-hidden">
              <Eye size={18} aria-hidden /> {showHidden ? t('group.rehide') : t('group.showHidden', { count: hiddenCount })}
            </button>
          )}
        </div>
      )}
      <ul className="group-msgs" data-testid="group-messages">
        {listed.map((m) => (
          <li key={m.id} className={`group-msg${m.mine ? ' mine' : ''}${m.body.type === MsgType.alert ? ' is-alert' : ''}${m.hidden ? ' is-hidden' : ''}`} data-testid="group-message">
            <span className="group-msg-meta">
              <span>
                {m.mine ? time(m.created) : `${author(m)} · ${time(m.created)}`}
                {m.body.type === MsgType.alert && <strong className="group-alert-tag"> · {t('group.alert')}</strong>}
              </span>
              <button
                type="button"
                className={m.hidden ? 'btn group-msg-unhide' : 'icon-btn group-msg-hide'}
                onClick={() => void hideMessages([m.id], !m.hidden)}
                aria-label={t(m.hidden ? 'group.unhide' : 'group.hide')}
                title={t(m.hidden ? 'group.unhide' : 'group.hide')}
                data-testid="group-message-hide"
              >
                {m.hidden ? (
                  <>
                    <Eye size={16} aria-hidden /> {t('group.unhideShort')}
                  </>
                ) : (
                  <EyeOff size={16} aria-hidden />
                )}
              </button>
            </span>
            <div>{bodyText(m.body)}</div>
            {m.mine && needsAck(m.body) && (members.size > 0 || !!m.ackedBy?.length) && (
              <span className="group-msg-meta" title={(m.ackedBy ?? []).map((o) => labels.get(o) ?? t('group.someone')).join(', ')} data-testid="group-message-acks">
                {m.ackedBy?.length ? t('group.received', { count: m.ackedBy.length, total: new Set([...members.keys(), ...m.ackedBy]).size }) : t('group.receivedNone')}
              </span>
            )}
            {m.body.type === MsgType.position && (
              <Link className="btn" to={mapLink(m)} data-testid="group-message-map">
                <MapPin size={18} aria-hidden /> {t('group.openMap')}
              </Link>
            )}
          </li>
        ))}
        {!listed.length && <li className="hint">{t(messages.length ? 'group.allHidden' : 'group.empty')}</li>}
      </ul>

      <section className="card stack">
        <div className="field">
          <label htmlFor="group-text">{t('group.message')}</label>
          <textarea id="group-text" rows={2} value={text} maxLength={140} onChange={(e) => setText(e.target.value)} data-testid="group-text" />
        </div>
        <div className="row">
          <button type="button" className="btn group-alert-toggle" aria-pressed={alert} onClick={() => setAlert(!alert)} data-testid="group-alert">
            <TriangleAlert size={18} aria-hidden /> {t('group.asAlert')}
          </button>
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={paused || !text.trim()} onClick={sendText} data-testid="group-send">
            <Send size={18} aria-hidden /> {t('group.send')}
          </button>
        </div>
      </section>

      <button type="button" className="btn btn-danger-outline btn-block" onClick={() => void leave()} data-testid="group-leave">
        {t('group.leave')}
      </button>

      {/* Al final: es configuración de una sola vez y no tiene que tapar los mensajes. */}
      <BatteryCard />
    </div>
  );
}
