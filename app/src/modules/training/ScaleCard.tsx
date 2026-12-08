import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bluetooth } from 'lucide-react';
import { hex, listenScale, scaleSupported, type ScaleError, type ScaleReading } from './scale';

/** Cuánto se escucha como mucho (la balanza anuncia solo mientras pesa y un rato después). */
const LISTEN_MS = 3 * 60_000;

/**
 * Balanza Bluetooth (etapa 1): «Escuchar la balanza», subirse y, cuando el peso queda estable, «Guardar». Muestra los bytes del último
 * anuncio para verificar el formato con la balanza real. Solo en la APK.
 */
export function ScaleCard({ onSave }: { onSave: (kg: number) => Promise<void> }) {
  const { t, i18n } = useTranslation();
  const [listening, setListening] = useState(false);
  const [live, setLive] = useState<ScaleReading | null>(null);
  const [result, setResult] = useState<ScaleReading | null>(null);
  const [raw, setRaw] = useState<string | null>(null);
  const [error, setError] = useState<ScaleError | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const stop = useRef<(() => Promise<void>) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const end = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const s = stop.current;
    stop.current = null;
    setListening(false);
    await s?.();
  };
  useEffect(() => () => void end(), []);

  if (!scaleSupported()) return null;
  const nf = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // El historial guarda un decimal (como la carga a mano).
  const nf1 = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  async function start() {
    setError(null);
    setLive(null);
    setResult(null);
    setSaved(null);
    try {
      stop.current = await listenScale((r, bytes) => {
        setLive(r);
        setRaw(hex(bytes));
        if (r.stable) setResult(r);
      });
      setListening(true);
      timer.current = setTimeout(() => void end(), LISTEN_MS);
    } catch (e) {
      const msg = String((e as { code?: string; message?: string })?.code ?? (e as Error)?.message ?? '');
      setError(/disabled/i.test(msg) ? 'disabled' : /denied|permission/i.test(msg) ? 'denied' : 'failed');
    }
  }

  async function save() {
    if (!result) return;
    await onSave(result.kg);
    setSaved(result.kg);
    await end();
  }

  return (
    <section className="card stack" data-testid="scale-card">
      <h2 className="section-title" style={{ margin: 0 }}>{t('scale.title')}</h2>
      <p className="hint" style={{ margin: 0 }}>{t('scale.intro')}</p>
      {listening && <p style={{ margin: 0 }} role="status">{live ? (live.stable ? t('scale.stable') : t('scale.measuring')) : t('scale.stepOn')}</p>}
      {live && (
        <p className="sleep-total" style={{ opacity: live.stable ? 1 : 0.6 }} data-testid="scale-kg">
          <strong>{nf.format(result?.kg ?? live.kg)}</strong>
          <span>kg</span>
        </p>
      )}
      {result?.impedance != null && <p className="hint" style={{ margin: 0 }}>{t('scale.impedance', { ohm: result.impedance })}</p>}
      {error && <p className="error" style={{ margin: 0 }}>{t(`scale.error.${error}`)}</p>}
      {saved !== null && <p style={{ margin: 0 }} role="status">{t('scale.saved', { kg: nf1.format(saved) })}</p>}
      <div className="row-end wrap">
        {listening ? (
          <button className="btn" type="button" onClick={() => void end()}>{t('scale.stop')}</button>
        ) : (
          <button className="btn" type="button" onClick={() => void start()} data-testid="scale-listen">
            <Bluetooth size={16} aria-hidden /> {t('scale.listen')}
          </button>
        )}
        {result && saved === null && (
          <button className="btn btn-primary" type="button" onClick={() => void save()} data-testid="scale-save">
            {t('scale.save', { kg: nf1.format(result.kg) })}
          </button>
        )}
      </div>
      {raw && (
        <details>
          <summary>{t('scale.raw')}</summary>
          <code style={{ fontSize: '0.85em' }}>{raw}</code>
          {live?.at && <p className="hint" style={{ margin: 0 }}>{t('scale.clock', { at: live.at.replace('T', ' ') })}</p>}
        </details>
      )}
    </section>
  );
}
