import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bluetooth } from 'lucide-react';
import { hex, listenScale, scaleSupported, type ScaleError, type ScaleReading } from './scale';
import { disableWatch, drainWeighings, enableWatch, NEAR_KG, sortWeighings, watchStatus, type ScaleWeighing } from './scaleWatch';
import { localDay } from './weight';

/** Cuánto se escucha como mucho (la balanza anuncia solo mientras pesa y un rato después). */
const LISTEN_MS = 3 * 60_000;

/** Una pesada guardada a mano y la misma escuchada por el lado nativo: mismo peso y a menos de 10 minutos. */
const SAME_MS = 10 * 60_000;

/**
 * Balanza Bluetooth. Etapa 1: «Escuchar la balanza», subirse y, cuando el peso queda estable, «Guardar». Muestra los bytes del último
 * anuncio para verificar el formato con la balanza real. Etapa 2: «Guardar sola cada pesada» recuerda la balanza y el lado nativo la
 * escucha también con la app cerrada; al abrir esta ficha se guardan las pesadas cerca del último peso y se preguntan las demás (la
 * balanza la puede usar otra persona de la casa). Solo en la APK.
 */
export function ScaleCard({ onSave, lastKg }: { onSave: (kg: number, day: string, impedance: number | null) => Promise<void>; lastKg: number | null }) {
  const { t, i18n } = useTranslation();
  const [listening, setListening] = useState(false);
  const [live, setLive] = useState<ScaleReading | null>(null);
  const [result, setResult] = useState<ScaleReading | null>(null);
  const [raw, setRaw] = useState<string | null>(null);
  const [error, setError] = useState<ScaleError | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [device, setDevice] = useState<string | null>(null);
  const [watching, setWatching] = useState<{ enabled: boolean; address: string | null } | null>(null);
  const [autoSaved, setAutoSaved] = useState<ScaleWeighing[]>([]);
  const [ask, setAsk] = useState<ScaleWeighing[]>([]);
  const stop = useRef<(() => Promise<void>) | null>(null);
  const lastRef = useRef(lastKg);
  lastRef.current = lastKg;
  // Las pesadas se traen también al volver a la app: con el guardado de la última pantalla dibujada (la ficha médica puede cargar después).
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const importing = useRef(false);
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

  /** Trae lo que escuchó el lado nativo: guarda lo que está cerca del último peso y deja el resto para preguntar. */
  async function importWeighings() {
    if (importing.current) return;
    importing.current = true;
    try {
      const st = await watchStatus();
      setWatching(st);
      const list = await drainWeighings();
      if (!list.length) return setAsk([]);
      const { auto, ask: rest } = sortWeighings(list, lastRef.current);
      for (const w of auto) await saveRef.current(w.kg, localDay(new Date(w.at)), w.impedance);
      if (auto.length) await drainWeighings(auto.map((w) => w.key));
      setAutoSaved((prev) => [...prev, ...auto]);
      setAsk(rest);
    } catch {
      // Sin el plugin (navegador) o preferencias dañadas: no hay nada que traer.
    } finally {
      importing.current = false;
    }
  }

  useEffect(() => {
    if (!scaleSupported()) return;
    void importWeighings();
    const onVisible = () => document.visibilityState === 'visible' && void importWeighings();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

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
      stop.current = await listenScale((r, bytes, id) => {
        setLive(r);
        setRaw(hex(bytes));
        if (r.stable) {
          // Un anuncio estable sin impedancia después de uno con impedancia (misma pesada) no la borra.
          setResult((prev) => (r.impedance === null && prev?.impedance != null && prev.kg === r.kg ? { ...r, impedance: prev.impedance } : r));
          setDevice(id);
        }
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
    await onSave(result.kg, localDay(), result.impedance);
    setSaved(result.kg);
    await end();
    // Con «guardar sola» prendido el lado nativo también la escuchó: se descarta esa copia para no guardarla dos veces.
    const dup = (await drainWeighings().catch(() => [])).filter((w) => Math.abs(w.kg - result.kg) < 0.05 && Date.now() - w.at < SAME_MS);
    if (dup.length) await drainWeighings(dup.map((w) => w.key)).catch(() => undefined);
  }

  async function turnOn() {
    const address = device ?? watching?.address;
    if (!address) return;
    try {
      const running = await enableWatch(address);
      setWatching({ enabled: true, address });
      if (!running) setError('failed');
    } catch {
      setError('failed');
    }
  }

  async function turnOff() {
    await disableWatch().catch(() => undefined);
    setWatching((w) => (w ? { ...w, enabled: false } : w));
  }

  async function decide(w: ScaleWeighing, keep: boolean) {
    if (keep) await onSave(w.kg, localDay(new Date(w.at)), w.impedance);
    await drainWeighings([w.key]).catch(() => undefined);
    setAsk((list) => list.filter((x) => x.key !== w.key));
    if (keep) setAutoSaved((prev) => [...prev, w]);
  }

  const when = (at: number) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(at);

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
      {autoSaved.length > 0 && (
        <p style={{ margin: 0 }} role="status" data-testid="scale-auto-saved">
          {t('scale.autoSaved', { list: autoSaved.map((w) => `${nf1.format(w.kg)} kg (${when(w.at)})`).join(', ') })}
        </p>
      )}
      {ask.map((w) => (
        <div key={w.key} className="row wrap" data-testid="scale-ask">
          <span style={{ flex: 1 }}>{t('scale.ask', { kg: nf1.format(w.kg), when: when(w.at) })}</span>
          <button className="btn" type="button" onClick={() => void decide(w, true)}>{t('scale.askKeep')}</button>
          <button className="btn" type="button" onClick={() => void decide(w, false)}>{t('scale.askDrop')}</button>
        </div>
      ))}
      {watching?.enabled ? (
        <div className="row wrap">
          <p className="hint" style={{ margin: 0, flex: 1 }} data-testid="scale-watch-on">{t('scale.watchOn')}</p>
          <button className="btn" type="button" onClick={() => void turnOff()}>{t('scale.watchOff')}</button>
        </div>
      ) : (
        (device ?? watching?.address) && (
          <div className="row wrap">
            <p className="hint" style={{ margin: 0, flex: 1 }}>{t('scale.watchIntro', { near: NEAR_KG })}</p>
            <button className="btn" type="button" onClick={() => void turnOn()} data-testid="scale-watch">{t('scale.watch')}</button>
          </div>
        )
      )}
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
