import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Capacitor } from '@capacitor/core';
import { Eraser } from 'lucide-react';
import { deleteServerAccount, ServerError } from '@/core/notifications/notifications';
import { readNotificationState } from '@/core/notifications/state';
import { useVault } from '@/core/security/useVault';
import { verifyPassword } from '@/core/security/vault';
import { wipeDevice } from '@/core/security/wipeDevice';
import { Dialog } from '@/ui/Dialog';

/**
 * «Borrar todos mis datos de este teléfono» (pedido del dueño, 2026-12-09), dentro de «Eliminar mi cuenta». Primero la cuenta del servidor,
 * si la hay (sin conexión no se borra nada, salvo que se elija borrar igual en el teléfono), después todo lo local (core/security/wipeDevice.ts).
 * Pide la contraseña de la app (o escribir BORRAR, sin contraseña), como el borrado de la cuenta.
 */
export function WipeDevice() {
  const { t } = useTranslation();
  const openVault = useVault((s) => s.open);
  const confirmWord = t('account.confirmWord');
  const native = Capacitor.isNativePlatform();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [keepDownloads, setKeepDownloads] = useState(false);
  const [documents, setDocuments] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Código del dispositivo cuya cuenta no se pudo borrar del servidor (para ofrecer borrar igual). */
  const [orphan, setOrphan] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);

  const close = () => {
    setOpen(false);
    setPassword('');
    setError(null);
    setOrphan(null);
  };

  async function wipe() {
    setBusy(true);
    if (native && !keepDownloads) setClosing(true);
    await wipeDevice({ keepDownloads, documents });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (openVault ? password.trim().toUpperCase() !== confirmWord.toUpperCase() : !(await verifyPassword(password)))
        return setError(t(openVault ? 'account.wrongWord' : 'account.wrongPassword', { word: confirmWord }));
      const { push, pendingDeletes } = await readNotificationState();
      try {
        await deleteServerAccount();
      } catch (err) {
        if (!(err instanceof ServerError)) throw err;
        setError(t('wipe.serverFailed'));
        return setOrphan(push?.deviceId ?? pendingDeletes[0]?.deviceId ?? '?');
      }
      await wipe();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 'var(--sp-2)' }} data-testid="wipe-device">
      <p className="hint" style={{ margin: 0 }}>{t('wipe.intro')}</p>
      <button className="btn btn-danger-outline" type="button" onClick={() => setOpen(true)}>
        <Eraser size={18} aria-hidden /> {t('wipe.button')}
      </button>
      {open && (
        <Dialog title={t('wipe.button')} onClose={close}>
          {closing ? (
            <p role="status">{t('wipe.closing')}</p>
          ) : (
            <form className="stack" onSubmit={submit}>
              <p style={{ margin: 0 }}>{t('wipe.confirmText')}</p>
              <label className="check">
                <input type="checkbox" checked={keepDownloads} onChange={(e) => setKeepDownloads(e.target.checked)} />
                {t('wipe.keepDownloads')}
              </label>
              {native && (
                <label className="check">
                  <input type="checkbox" checked={documents} onChange={(e) => setDocuments(e.target.checked)} />
                  {t('wipe.documents')}
                </label>
              )}
              <div className="field">
                <label htmlFor="wipe-password">{openVault ? t('account.typeWord', { word: confirmWord }) : t('account.password')}</label>
                <input
                  id="wipe-password"
                  className="input"
                  type={openVault ? 'text' : 'password'}
                  autoComplete={openVault ? 'off' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus
                />
              </div>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              {orphan ? (
                <button className="btn btn-danger" type="button" disabled={busy} onClick={() => void wipe()}>
                  <Eraser size={18} aria-hidden /> {t('wipe.anyway', { id: orphan })}
                </button>
              ) : (
                <button className="btn btn-danger" type="submit" disabled={!password || busy}>
                  <Eraser size={18} aria-hidden /> {busy ? t('wipe.busy') : t('wipe.confirm')}
                </button>
              )}
              <button className="btn" type="button" onClick={close}>
                {t('common.cancel')}
              </button>
            </form>
          )}
        </Dialog>
      )}
    </div>
  );
}
