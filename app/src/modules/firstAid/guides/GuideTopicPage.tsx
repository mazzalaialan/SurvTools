import { CprMetronome } from './CprMetronome';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useEffect, useRef, type MouseEvent } from 'react';
import { Ban, Check, ChevronRight, LocateFixed, Mic, MicOff, SkipForward, Repeat, RotateCcw, Undo2, Volume2, VolumeX, X } from 'lucide-react';
import { speak, stopSpeaking, useSpeechVoice } from '@/core/speech/speech';
import { useSettings } from '@/core/settings/settings';
import { useCountry } from '@/modules/emergency/currentCountry';
import { PhoneActions } from '@/modules/emergency/parts';
import { resolveNext, TOPIC_BY_ID } from './content';
import { EnvSwitch, TOPIC_ICON, useLang } from './parts';
import { CALLS, fillGuideText } from './types';
import { Notice } from '@/ui/Notice';
import { useVoiceAnswers } from './useVoiceAnswers';
import { CPR_PHRASES_ES, cprControls, type CprAction } from './cprVoice';
import { callPhrasesEs } from './callVoice';

/** Un tema de la guía, paso a paso: cada respuesta lleva al paso siguiente (y "volver" deshace). */
export function GuideTopicPage() {
  const { topicId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const lang = useLang();
  const env = useSettings((s) => s.settings.firstAidEnv);
  const country = useCountry();
  const voiceOn = useSettings((s) => s.settings.guideVoice);
  const voiceRate = useSettings((s) => s.settings.guideVoiceRate);
  const voiceVolume = useSettings((s) => s.settings.guideVoiceVolume);
  const update = useSettings((s) => s.update);
  const voice = useSpeechVoice(lang);
  const topic = topicId ? TOPIC_BY_ID.get(topicId) : undefined;
  const nodeId = params.get('paso') ?? topic?.start ?? '';
  const node = topic?.nodes[nodeId];

  // Lo que se lee del paso actual: título, instrucciones, pregunta y opciones.
  const spoken = useRef<string[]>([]);
  const fillText = (text: string) => fillGuideText(text, country, lang);
  // La pregunta y sus opciones: cada opción en su propia frase y numerada («Opción 1. Sí, es seguro.»), así se oye dónde termina una y
  // empieza la otra (antes iban todas en una frase separadas por comas, y las comas de adentro de cada opción las mezclaban).
  const spokenQuestion = node
    ? [
        node.question ? fillText(node.question[lang]) : '',
        ...(node.options && node.options.length > 1
          ? node.options.map((o, i) => t('guides.optionSpoken', { n: i + 1, label: fillText(o.label[lang]).replace(/[.:;,\s]+$/, '') }))
          : []),
      ].filter(Boolean)
    : [];
  spoken.current = node
    ? [
        fillText(node.title[lang]),
        ...node.steps.filter((s) => !s.env || s.env === env).map((s) => (s.dont ? `${t('guides.dontSpoken')} ` : '') + fillText(s.text[lang])),
        ...spokenQuestion,
      ]
    : [];

  // El recorrido de pasos de esta evaluación (en el estado de la navegación): permite «Volver al paso anterior» si se eligió mal, aunque se haya
  // pasado a otra guía, sin depender del botón «atrás» del teléfono. Al llegar de otro lado (la lista, un enlace) no hay recorrido y no se ofrece.
  const stateTrail = (location.state as { trail?: unknown } | null)?.trail;
  const trail = Array.isArray(stateTrail) ? stateTrail.filter((x): x is string => typeof x === 'string') : [];
  const here = `${location.pathname}${location.search}`;
  const go = (next: string) => {
    if (!topic) return;
    const target = resolveNext(topic.id, next);
    const startOfTopic = TOPIC_BY_ID.get(target.topic)?.start;
    navigate(`/first-aid/guides/${target.topic}${target.node === startOfTopic ? '' : `?paso=${target.node}`}`, {
      state: { trail: [...trail, here].slice(-40) },
    });
  };
  const goBack = () => {
    const previous = trail.at(-1);
    if (previous) navigate(previous, { state: { trail: trail.slice(0, -1) } });
  };

  // Los números del país, sin repetir (en Uruguay casi todo es el 911).
  const calls = (node?.calls ?? [])
    .map((k) => ({ key: k, number: CALLS[country][k] }))
    .filter((c, i, all): c is { key: typeof c.key; number: string } => !!c.number && all.findIndex((x) => x.number === c.number) === i);
  const isCpr = node?.tool === 'cprMetronome';

  // Responder por voz (prototipo, APK y español): cuando está activa, ella lee el paso y escucha al terminar.
  const va = useVoiceAnswers({
    lang,
    voice,
    nodeKey: `${topicId}/${nodeId}/${env}/${lang}`,
    spokenAll: spoken.current,
    spokenQuestion,
    options: (node?.options ?? []).map((o) => ({ label: fillText(o.label[lang]), answer: o.answer })),
    canGoBack: trail.length > 0,
    onOption: (i) => {
      const o = node?.options?.[i];
      if (o) go(o.next);
    },
    onBack: goBack,
    // «llamar 911», «llamar ambulancia»… (solo los números de este paso; siempre con «confirmo») y, en el paso con metrónomo de RCP,
    // «empezar», «parar», «cambiar ritmo», «pitido»… (las manos están en el pecho).
    toolPhrases: { ...callPhrasesEs(calls), ...(isCpr ? CPR_PHRASES_ES : {}) },
    runTool: (a: string) => (isCpr ? (cprControls()?.run(a as CprAction) ?? '') : ''),
    toolBusy: () => isCpr && (cprControls()?.isOn() ?? false),
  });

  // Al llegar a un paso, se lee (si está activado y la app está a la vista). Con la respuesta por voz activa, lee ella.
  useEffect(() => {
    if (va.active || !voiceOn || !voice || document.visibilityState !== 'visible') return;
    speak(spoken.current, voice, voiceRate, { volume: voiceVolume });
    return stopSpeaking;
  }, [voiceOn, voice, topicId, nodeId, env, lang, va.active]);

  // Si la app pasa a segundo plano (se abrió el marcador, otra app) se corta, y al volver no sigue sola.
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && stopSpeaking();
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      stopSpeaking();
    };
  }, []);

  /** Al tocar un botón de llamar se calla enseguida: no puede sonar encima de la llamada. */
  const stopOnCall = (e: MouseEvent) => {
    if ((e.target as Element).closest('a[href^="tel:"]')) stopSpeaking();
  };

  if (!topic || !node) {
    return (
      <p className="empty">
        {t('guides.notFound')} <Link to="/first-aid/guides">{t('common.back')}</Link>
      </p>
    );
  }

  const steps = node.steps.filter((s) => !s.env || s.env === env);
  const fill = fillText;

  return (
    <div className="stack guide" onClickCapture={stopOnCall}>
      <div className="page-head">
        <h1 className="page-title guide-topic">{topic.title[lang]}</h1>
        {voice && voiceOn && (
          <button
            className="icon-btn"
            type="button"
            onClick={() => speak(spoken.current, voice, voiceRate, { volume: voiceVolume })}
            aria-label={t('guides.voiceRepeat')}
            title={t('guides.voiceRepeat')}
          >
            <Repeat size={20} />
          </button>
        )}
      </div>

      {/* Interruptores con texto: el ícono solo (parlante tachado) no decía si estaba prendido o qué hacía al tocarlo. */}
      {(voice || va.supported) && (
        <div className="guide-toggles" data-testid="guide-toggles">
          {voice && (
            <button
              className="btn guide-toggle"
              type="button"
              aria-pressed={voiceOn}
              data-testid="guide-voice-toggle"
              onClick={() => {
                if (voiceOn) stopSpeaking();
                void update({ guideVoice: !voiceOn });
              }}
            >
              {voiceOn ? <Volume2 size={20} aria-hidden /> : <VolumeX size={20} aria-hidden />}
              <span>
                {t('guides.voice')}: <strong>{voiceOn ? t('guides.toggleOn') : t('guides.toggleOff')}</strong>
              </span>
            </button>
          )}
          {voice && voiceOn && spokenQuestion.length > 0 && (
            <button
              className="btn guide-toggle"
              type="button"
              data-testid="guide-skip-to-question"
              onClick={() => (va.active ? va.skipToQuestion() : speak(spokenQuestion, voice, voiceRate, { volume: voiceVolume }))}
            >
              <SkipForward size={20} aria-hidden />
              <span>{t('guides.skipToQuestion')}</span>
            </button>
          )}
          {va.supported && (
            <button
              className="btn guide-toggle"
              type="button"
              aria-pressed={va.on}
              data-testid="guide-mic-toggle"
              disabled={va.phase === 'downloading'}
              onClick={() => void va.toggle()}
            >
              {va.on ? <Mic size={20} aria-hidden /> : <MicOff size={20} aria-hidden />}
              <span>
                {t('guides.voiceAnswer.toggle')}: <strong>{va.on ? t('guides.toggleOn') : t('guides.toggleOff')}</strong>
              </span>
            </button>
          )}
        </div>
      )}

      <EnvSwitch compact />

      <section className="card guide-node" aria-labelledby="guide-node-title" data-testid="guide-node">
        {/* Dónde está: «Paso N» según lo recorrido (solo cuenta si se llegó contestando; desde la lista es el 1). */}
        <p className="guide-eyebrow">{t('guides.step', { n: trail.length + 1 })}</p>
        <h2 id="guide-node-title" className="guide-node-title">
          {fill(node.title[lang])}
        </h2>

        {/* Lo vital arriba: a quién llamar, antes de leer los pasos. El primero (el que más urge) va sólido. */}
        {calls.length > 0 && (
          <div className="guide-calls" data-testid="guide-calls">
            {calls.map((c) => (
              <span key={c.key} className="guide-call">
                <span className="guide-call-label">{t(`guides.call.${c.key}`)}</span>
                <PhoneActions phone={c.number} />
              </span>
            ))}
            {env === 'wild' && (
              <Link className="btn guide-location" to="/first-aid/location">
                <LocateFixed size={20} aria-hidden /> {t('guides.myLocation')}
              </Link>
            )}
          </div>
        )}

        {steps.length > 0 && (
          <ol className="guide-steps">
            {steps.map((s, i) => (
              <li key={i} className={s.dont ? 'guide-dont' : undefined} data-env={s.env}>
                {s.dont && (
                  <span className="guide-dont-tag">
                    <Ban size={20} aria-hidden /> {t('guides.dont')}
                  </span>
                )}
                <span>{fill(s.text[lang])}</span>
              </li>
            ))}
          </ol>
        )}

        {node.tool === 'cprMetronome' && <CprMetronome />}

        {/* Panel de respuestas: pegado abajo (sticky, encima de la barra de navegación), así la pregunta y las respuestas
            quedan siempre a la vista aunque los pasos sean largos. Si hay muchas opciones, scroll propio (máx. ~50 % de la pantalla). */}
        {(node.question || node.options || trail.length > 0) && (
          <div className={`guide-answers${node.options && node.options.length > 6 ? ' many' : ''}`} data-testid="guide-answers">
            <div className="guide-answers-scroll">
              {node.question && <p className="guide-question">{fill(node.question[lang])}</p>}
              {(va.active || va.phase === 'downloading' || va.phase === 'noMic' || va.phase === 'error') && (
                <div className="guide-voice-status" role="status" data-testid="guide-voice-status">
                  {va.phase === 'downloading' && <span>{t('guides.voiceAnswer.downloading', { n: va.percent })}</span>}
                  {va.phase === 'speaking' && <span>{t('guides.voiceAnswer.speaking')}</span>}
                  {va.phase === 'listening' && (
                    <span>
                      <Mic size={16} aria-hidden /> {t('guides.voiceAnswer.listening')}
                    </span>
                  )}
                  {va.phase === 'confirm' && va.pending && (
                    <>
                      <span>
                        {va.pending.kind === 'option'
                          ? t('guides.voiceAnswer.confirmOption', { label: va.pending.label })
                          : va.pending.kind === 'call'
                            ? t('guides.voiceAnswer.confirmCall', { number: va.pending.number })
                            : t('guides.voiceAnswer.confirmBack')}
                      </span>
                      <span className="guide-voice-actions">
                        <button className="btn btn-primary" type="button" onClick={va.confirm}>
                          {t('guides.voiceAnswer.confirm')}
                        </button>
                        <button className="btn" type="button" onClick={va.cancel}>
                          {t('guides.voiceAnswer.cancel')}
                        </button>
                      </span>
                    </>
                  )}
                  {(va.phase === 'idle' || va.phase === 'checking') && (
                    <button className="btn" type="button" onClick={va.listenAgain}>
                      <Mic size={16} aria-hidden /> {t('guides.voiceAnswer.talk')}
                    </button>
                  )}
                  {va.phase === 'noMic' && <span>{t('guides.voiceAnswer.noMic')}</span>}
                  {va.phase === 'error' && (
                    <>
                      <span>{t('guides.voiceAnswer.error')}</span>
                      <button className="btn" type="button" onClick={va.listenAgain}>
                        <Mic size={16} aria-hidden /> {t('guides.voiceAnswer.talk')}
                      </button>
                    </>
                  )}
                  {va.active && <span className="hint">{t('guides.voiceAnswer.help')}</span>}
                </div>
              )}
              {node.options && (
                <div className={`guide-options${node.options.length > 6 ? ' many' : ''}`} data-testid="guide-options">
                  {node.options.map((o) => {
                    // Solo las respuestas marcadas `answer` en el contenido llevan tilde (sí) o cruz (no); las demás, el ícono de su tema (o ninguno). Siempre decorativo: el texto manda.
                    const Icon = o.answer === 'yes' ? Check : o.answer === 'no' ? X : TOPIC_ICON[o.next.replace(/^topic:/, '').split('#')[0]!];
                    return (
                      <button
                        key={o.next + o.label.es}
                        className={`btn guide-option${o.answer ? ` answer-${o.answer}` : ''}`}
                        type="button"
                        onClick={() => go(o.next)}
                      >
                        {Icon && <Icon className="guide-option-icon" size={o.answer ? 20 : 24} strokeWidth={o.answer ? 3 : 2} aria-hidden />}
                        <span className="guide-option-text">{fill(o.label[lang])}</span>
                        <ChevronRight className="guide-option-go" size={20} aria-hidden />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {trail.length > 0 && (
              <button className="btn guide-back" type="button" onClick={goBack} data-testid="guide-back">
                <Undo2 size={20} aria-hidden /> {t('guides.back')}
              </button>
            )}
            {/* Fin de guía (sin opciones): volver a evaluar a mano, junto a «Volver al paso anterior». */}
            {!node.options && (
              <Link className="btn btn-link" to="/first-aid/guides/assess">
                <RotateCcw size={16} aria-hidden /> {t('guides.restart')}
              </Link>
            )}
          </div>
        )}
      </section>

      {/* Secundarios y discretos: salir de este recorrido. */}
      <div className="guide-foot">
        {node.options && (
          <Link className="btn btn-link" to="/first-aid/guides/assess">
            <RotateCcw size={16} aria-hidden /> {t('guides.restart')}
          </Link>
        )}
        <Link className="btn btn-link" to="/first-aid/guides">
          {t('guides.all')}
        </Link>
      </div>
      <Notice id="guides.disclaimer">{t('guides.disclaimer', { medical: fill('{medical}') })}</Notice>
      {/* La traducción al portugués de la guía es contenido de seguridad sin revisión humana: el aviso no se puede ocultar. */}
      {lang === 'pt' && (
        <p className="hint" data-testid="guide-pt-pending">
          {t('guides.ptPending')}
        </p>
      )}
    </div>
  );
}
