import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, Check, Loader2, Mic } from 'lucide-react';
import { downloadVoiceModel, Vosk, VOSK_MODELS, voiceModelsAvailable, type VoiceLang } from '@/core/speech/voiceAnswer';

/**
 * Ajustes → Idioma: el paquete de voz de cada idioma (para responder la guía de primeros auxilios por voz, sin conexión). Es una descarga
 * aparte (decisión del dueño, 2026-11-28), con su peso a la vista y botón para borrarlo, como los paquetes de país. Solo en la APK de
 * Android y, por ahora, solo en español (los otros idiomas aparecen como «próximamente»).
 */
export function VoiceModelField() {
  const { t } = useTranslation();
  const [ready, setReady] = useState<Partial<Record<VoiceLang, boolean>>>({});
  const [busy, setBusy] = useState<VoiceLang | null>(null);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState(false);
  const langs = Object.keys(VOSK_MODELS) as VoiceLang[];

  const refresh = useCallback(async () => {
    const out: Partial<Record<VoiceLang, boolean>> = {};
    for (const l of langs) out[l] = await Vosk.status({ lang: l }).then((s) => s.downloaded, () => false);
    setReady(out);
  }, []); // `langs` es fija (sale de VOSK_MODELS)

  useEffect(() => {
    if (voiceModelsAvailable()) void refresh();
  }, [refresh]);

  if (!voiceModelsAvailable()) return null;

  const get = async (l: VoiceLang) => {
    setError(false);
    setPercent(0);
    setBusy(l);
    try {
      await downloadVoiceModel(l, setPercent);
    } catch {
      setError(true);
    } finally {
      setBusy(null);
      void refresh();
    }
  };
  const remove = async (l: VoiceLang) => {
    if (!window.confirm(t('settings.voiceModel.deleteAsk', { lang: t(`language.${l}`), mb: VOSK_MODELS[l].mb }))) return;
    await Vosk.remove({ lang: l }).catch(() => undefined);
    void refresh();
  };

  return (
    <div className="voice-models" data-testid="voice-models">
      <p className="field-label" style={{ margin: 0 }}>
        {t('settings.voiceModel.title')}
      </p>
      <div className="voice-models-row">
        {langs.map((l) => {
          const name = t('settings.voiceModel.name', { lang: t(`language.${l}`) });
          if (busy === l)
            return (
              <span key={l} className="btn voice-model" role="status">
                <Loader2 size={18} className="spin" aria-hidden /> {name} · {percent} %
              </span>
            );
          return ready[l] ? (
            <button
              key={l}
              type="button"
              className="btn voice-model"
              aria-pressed="true"
              data-testid={`voice-model-del-${l}`}
              title={t('settings.voiceModel.delete', { name })}
              onClick={() => void remove(l)}
            >
              <Mic size={18} aria-hidden />
              <Check size={16} aria-hidden /> {name}
            </button>
          ) : (
            <button
              key={l}
              type="button"
              className="btn voice-model"
              data-testid={`voice-model-get-${l}`}
              title={t('settings.voiceModel.download', { name })}
              onClick={() => void get(l)}
            >
              <Mic size={18} aria-hidden />
              <ArrowDownToLine size={16} aria-hidden /> {name} ({VOSK_MODELS[l].mb} MB)
            </button>
          );
        })}
      </div>
      <p className="hint" style={{ margin: 0 }}>
        {error ? t('settings.voiceModel.error') : t('settings.voiceModel.hint')}
      </p>
    </div>
  );
}
