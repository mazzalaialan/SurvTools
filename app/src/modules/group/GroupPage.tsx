import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, Pause, Play, ScanLine, Send, UserPlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { currentPosition } from '@/core/geo/useGeolocation';
import { BarcodeScanner } from '@/ui/BarcodeScanner';
import { QrCode } from '@/ui/QrCode';
import { confirmAction } from '@/ui/confirm';
import { CopyButton } from '@/modules/emergency/parts';
import { codeToSecret, inviteQr, parseInviteQr, secretToCode } from './cipher';
import { currentSession, exitGroup, groupDb, resumeGroup, setGroupPaused, startGroup, useGroupVersion } from './active';
import { BatteryCard } from './BatteryCard';
import { groupLink } from './nearby';
import { createGroup, hex, joinGroup, loadGroup, memberLabels, type GroupRow, type MemberRow, type MessageRow } from './session';
import { isUrgent, MsgType, QuickCode, type Body } from './wire';

/**
 * Modo grupo (celular a celular sin señal, etapa 1): crear o unirse a un grupo con QR o código, ver quiénes están cerca y mandar mensajes,
 * avisos y mensajes rápidos. Con la app abierta; con la app cerrada llega en la etapa 2.
 */
const QUICK = [QuickCode.ok, QuickCode.stopHere, QuickCode.needHelp, QuickCode.comingBack] as const;
const QUICK_KEY: Record<number, string> = { [QuickCode.ok]: 'ok', [QuickCode.stopHere]: 'stopHere', [QuickCode.needHelp]: 'needHelp', [QuickCode.comingBack]: 'comingBack' };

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
      <h1 className="page-title">{t('group.title')}</h1>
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
  const peers = session?.peers.length ?? 0;
  const urgent = messages.filter((m) => !m.mine && isUrgent(m.body));

  const labels = memberLabels(members.values());
  const author = (m: MessageRow) => (m.origin === mine ? t('group.me') : (labels.get(m.origin) ?? t('group.someone')));
  const time = (s: number) => new Date(s * 1000).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const bodyText = (b: Body) =>
    b.type === MsgType.text || b.type === MsgType.alert
      ? b.text
      : b.type === MsgType.quick
        ? t(`group.quick.${QUICK_KEY[b.code]}`)
        : b.type === MsgType.position
          ? t('group.position', { accuracy: Math.round(b.accuracy) })
          : '';

  const send = (b: Body) => void session?.send(b);
  /** «Necesito ayuda» sale enseguida y atrás la posición, cuando el GPS la dé (sin GPS sale igual el pedido). */
  async function quick(code: QuickCode) {
    send({ type: MsgType.quick, code });
    if (code !== QuickCode.needHelp) return;
    const f = await currentPosition().catch(() => null);
    if (f) send({ type: MsgType.position, lat: f.lat, lon: f.lon, alt: f.alt, accuracy: f.accuracy, time: Math.round(f.timestamp / 1000), battery: null });
  }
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
  const status = paused ? t('group.paused') : !groupLink ? t('group.webOnly') : session?.error ? t('group.notRunning', { error: session.error }) : t('group.nearby', { count: peers });
  const code = secretToCode(group.secret);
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
        <button
          type="button"
          className={paused ? 'btn btn-primary' : 'btn'}
          onClick={() => void setGroupPaused(!paused)}
          data-testid="group-pause"
        >
          {paused ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />} {paused ? t('group.resume') : t('group.pause')}
        </button>
        {!paused && (
          <p className="hint" style={{ margin: 0 }}>
            {t('group.pauseHint')}
          </p>
        )}
        {!paused && groupLink && session?.error && (
          <button type="button" className="btn" onClick={() => void retry()} data-testid="group-retry">
            {t('group.retry')}
          </button>
        )}
      </section>

      {urgent.map((m) => (
        <section key={m.id} className="card stack" role="alert" data-testid="group-urgent" style={{ borderColor: 'var(--danger, #c62828)' }}>
          <strong>
            {author(m)} · {time(m.created)}
          </strong>
          <span>{bodyText(m.body)}</span>
          {(() => {
            const p = lastPosition(m.origin);
            return (
              p && (
                <Link className="btn" to={mapLink(p)} data-testid="group-urgent-map">
                  <MapPin size={18} aria-hidden /> {t('group.openMap')}
                </Link>
              )
            );
          })()}
        </section>
      ))}

      <div className="row wrap" role="group" aria-label={t('group.quickLabel')}>
        {QUICK.map((code) => (
          <button
            key={code}
            type="button"
            className={code === QuickCode.needHelp ? 'btn btn-danger-outline' : 'btn'}
            style={{ flex: '1 1 45%', minHeight: 56 }}
            disabled={paused}
            onClick={() => void quick(code)}
            data-testid={`group-quick-${QUICK_KEY[code]}`}
          >
            {t(`group.quick.${QUICK_KEY[code]}`)}
          </button>
        ))}
      </div>

      <section className="card stack">
        <div className="field">
          <label htmlFor="group-text">{t('group.message')}</label>
          <textarea id="group-text" rows={2} value={text} maxLength={140} onChange={(e) => setText(e.target.value)} data-testid="group-text" />
        </div>
        <div className="row-between">
          <label className="row">
            <input type="checkbox" checked={alert} onChange={(e) => setAlert(e.target.checked)} data-testid="group-alert" /> {t('group.asAlert')}
          </label>
          <button type="button" className="btn btn-primary" disabled={paused || !text.trim()} onClick={sendText} data-testid="group-send">
            <Send size={18} aria-hidden /> {t('group.send')}
          </button>
        </div>
      </section>

      <ul className="list" data-testid="group-messages">
        {messages.map((m) => (
          <li key={m.id} data-testid="group-message">
            <span className="hint">
              {author(m)} · {time(m.created)}
              {m.body.type === MsgType.alert ? ` · ${t('group.alert')}` : ''}
            </span>
            <div>{bodyText(m.body)}</div>
            {m.body.type === MsgType.position && (
              <Link to={mapLink(m)} data-testid="group-message-map">
                {t('group.openMap')}
              </Link>
            )}
          </li>
        ))}
        {!messages.length && <li className="hint">{t('group.empty')}</li>}
      </ul>

      <button type="button" className="btn btn-block" onClick={() => setInviting(!inviting)} aria-expanded={inviting} data-testid="group-invite">
        <UserPlus size={18} aria-hidden /> {t('group.invite')}
      </button>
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
      <button type="button" className="btn btn-danger-outline btn-block" onClick={() => void leave()} data-testid="group-leave">
        {t('group.leave')}
      </button>

      {/* Al final: es configuración de una sola vez y no tiene que tapar los mensajes. */}
      <BatteryCard />
    </div>
  );
}
