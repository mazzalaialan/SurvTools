import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { speak, stopSpeaking } from '@/core/speech/speech';
import {
  buildGrammar,
  bargeConfirmGrammar,
  confirmGrammar,
  grammarList,
  interpret,
  normalize,
  RATES,
  skipGrammar,
  step,
  Vosk,
  VOLUMES,
  VOSK_MODELS,
  voiceAnswerSupported,
  type VoiceMeaning,
  type VoiceOption,
} from '@/core/speech/voiceAnswer';
import { useSettings } from '@/core/settings/settings';
import { CALL_PREFIX } from './callVoice';

/** En qué anda la respuesta por voz (se muestra en el panel de respuestas). */
export type VoicePhase = 'off' | 'checking' | 'downloading' | 'speaking' | 'listening' | 'confirm' | 'idle' | 'noMic' | 'error';
type Pending = { kind: 'option'; index: number; label: string } | { kind: 'back' } | { kind: 'call'; number: string };

/** La explicación larga de cómo confirmar se dice una sola vez por sesión; después, solo «Entendí: …» (más corto, y así la app nunca
 * pronuncia «confirmo» mientras el micrófono lo está escuchando). */
let confirmTaught = false;

/** Pausa entre que la voz termina y el micrófono empieza (eco de la última palabra). */
const ECHO_GAP_MS = 400;
/** El mismo comando de la herramienta dentro de este tiempo se ignora (era el eco de la propia voz, no la persona). */
const TOOL_REPEAT_MS = 2500;
let lastTool = { action: '', at: 0 };
function repeatedTool(action: string): boolean {
  const now = Date.now();
  const repeated = lastTool.action === action && now - lastTool.at < TOOL_REPEAT_MS;
  lastTool = { action, at: now };
  return repeated;
}

/** Con el metrónomo andando, lo que se va oyendo vale si es exactamente una frase y se mantiene igual este tiempo (los pitidos no dejan
 * que la frase se cierre sola por silencio). */
const PARTIAL_STABLE_MS = 600;

/** Cuántas veces seguidas se vuelve a escuchar sin entender nada antes de dejar el micrófono quieto (batería y ruido). */
const MAX_MISSES = 3;

interface Props {
  lang: string;
  voice: SpeechSynthesisVoice | null | undefined;
  /** Clave del paso (cambia al avanzar): reinicia la lectura y la escucha. */
  nodeKey: string;
  spokenAll: string[];
  spokenQuestion: string[];
  options: VoiceOption[];
  canGoBack: boolean;
  onOption: (index: number) => void;
  onBack: () => void;
  /** Herramienta de la pantalla (el metrónomo de RCP): sus frases, qué hacer con cada una (devuelve qué decir) y si está andando
   * (mientras anda se sigue escuchando sin límite de intentos, para poder decir «parar» en cualquier momento). */
  toolPhrases?: Record<string, string>;
  runTool?: (action: string) => string;
  toolBusy?: () => boolean;
}

/**
 * Responder la guía en voz alta (prototipo, solo APK y español; reglas en src/core/speech/voiceAnswer.ts).
 * Lee el paso (si la lectura está activada), recién cuando termina escucha unos segundos, y una respuesta solo avanza con «confirmo».
 */
export function useVoiceAnswers(p: Props) {
  const { t } = useTranslation();
  const on = useSettings((s) => s.settings.guideVoiceAnswer);
  const ttsOn = useSettings((s) => s.settings.guideVoice);
  const rate = useSettings((s) => s.settings.guideVoiceRate);
  const volume = useSettings((s) => s.settings.guideVoiceVolume);
  const update = useSettings((s) => s.update);
  const supported = voiceAnswerSupported(p.lang);
  const [phase, setPhase] = useState<VoicePhase>('off');
  const [percent, setPercent] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [ready, setReady] = useState(false);

  // Lo último de todo, para los avisos del plugin (que llegan fuera de React).
  const live = useRef({ ...p, ttsOn, rate, volume, pending });
  live.current = { ...p, ttsOn, rate, volume, pending };
  const grammar = useRef<Map<string, VoiceMeaning>>(new Map());
  const misses = useRef(0);
  /** Se sube con cada paso nuevo: lo que quedó en camino del paso anterior no hace nada. */
  const gen = useRef(0);
  /** Qué se está escuchando: «skip» mientras la app lee (solo «saltear» / «pregunta»), «main» la respuesta, «confirm» la confirmación. */
  const mode = useRef<'skip' | 'main' | 'confirm'>('main');
  /** La app está leyendo (para seguir escuchando «saltear» solo mientras lee). */
  const reading = useRef(false);
  /** Lo último que se oyó a medias y desde cuándo (ver PARTIAL_STABLE_MS). */
  const partial = useRef({ text: '', since: 0 });

  const active = supported && on && ready;

  const listen = useCallback((g: Map<string, VoiceMeaning>, m: 'main' | 'confirm' = 'main') => {
    const my = gen.current;
    grammar.current = g;
    mode.current = m;
    setPhase((ph) => (ph === 'confirm' ? ph : 'listening'));
    Vosk.start({ lang: live.current.lang, grammar: grammarList(g), timeoutMs: 8000 }).catch((e: { code?: string }) => {
      if (my !== gen.current) return;
      setPhase(e?.code === 'NO_MIC' ? 'noMic' : 'error');
    });
  }, []);

  const listenSkip = useCallback(() => {
    const my = gen.current;
    mode.current = 'skip';
    Vosk.start({ lang: live.current.lang, grammar: grammarList(skipGrammar(live.current.toolPhrases)), timeoutMs: 120000 }).catch(() => {
      /* sin micrófono: igual queda el botón «Ir a la pregunta» */
      void my;
    });
  }, []);

  /** Dice algo (si la lectura está activada) y después escucha con la gramática dada. Nunca escucha mientras habla. */
  const say = useCallback(
    (lines: string[], then: Map<string, VoiceMeaning>, confirming = false, barge = false, quiet = false) => {
      const my = gen.current;
      void Vosk.stop();
      const { voice, ttsOn: speakOn, rate: r, volume: v } = live.current;
      const next = () => {
        reading.current = false;
        if (my !== gen.current) return;
        if (confirming) setPhase('confirm');
        // Una pausa corta antes de escuchar: la voz de Android a veces avisa que terminó un poco antes de callarse, y el micrófono
        // tomaba la última palabra (al decir «pitido», la app decía «Pitido» y se lo volvía a pedir a sí misma).
        setTimeout(() => my === gen.current && listen(then, confirming ? 'confirm' : 'main'), ECHO_GAP_MS);
      };
      if (voice && speakOn) {
        if (!confirming) setPhase('speaking');
        reading.current = true;
        speak(lines, voice, r, { volume: v, onDone: next });
        // Mientras lee, se puede cortar con «saltear» o «pregunta» (pocas frases: el texto leído casi nunca las dice).
        if (!confirming && !quiet) listenSkip();
        // Mientras pide la confirmación, ya se puede decir «confirmo» o «cancelar» sin esperar a que termine. Solo esas dos: «sí» y «no»
        // recién al terminar, porque la propia voz repite la opción («Entendí: no») y el micrófono la podría tomar.
        // (No la primera vez: la explicación larga sí dice «confirmo».)
        else if (barge) listen(bargeConfirmGrammar(), 'confirm');
      } else next();
    },
    [listen, listenSkip],
  );

  const mainGrammar = useCallback(() => buildGrammar(live.current.options, live.current.toolPhrases), []);

  const doConfirm = useCallback(() => {
    const pd = live.current.pending;
    setPending(null);
    if (!pd) return;
    reading.current = false;
    stopSpeaking();
    void Vosk.stop();
    if (pd.kind === 'option') live.current.onOption(pd.index);
    else if (pd.kind === 'call') {
      // Abre el marcador del teléfono con el número (como el botón «Llamar»): la llamada la hace la persona con un toque.
      window.location.href = `tel:${pd.number.replace(/[^\d+]/g, '')}`;
      setPhase('idle');
    } else live.current.onBack();
  }, []);

  const doCancel = useCallback(() => {
    reading.current = false;
    stopSpeaking();
    setPending(null);
    say([t('guides.voiceAnswer.cancelled'), ...live.current.spokenQuestion], mainGrammar());
  }, [say, mainGrammar, t]);

  /** «llamar 911»: nunca marca sin «confirmo» (llamar a emergencias por error es justo lo que hay que evitar). */
  const askCall = useCallback(
    (number: string) => {
      setPending({ kind: 'call', number });
      setPhase('confirm');
      say([t(confirmTaught ? 'guides.voiceAnswer.confirmCallShort' : 'guides.voiceAnswer.confirmCall', { number })], confirmGrammar(), true, confirmTaught);
      confirmTaught = true;
    },
    [say, t],
  );

  const handle = useCallback(
    (text: string, conf: number) => {
      const st = live.current;
      if (mode.current === 'skip') {
        if (!reading.current) return;
        const sm = interpret(text, conf, skipGrammar(st.toolPhrases));
        if (sm?.kind === 'tool' && sm.action.startsWith(CALL_PREFIX)) {
          reading.current = false;
          stopSpeaking();
          askCall(sm.action.slice(CALL_PREFIX.length));
        } else if (sm?.kind === 'tool') {
          // Mientras lee: se hace sin cortar la lectura (p. ej. «empezar» el metrónomo apenas se oye el paso).
          if (!repeatedTool(sm.action)) st.runTool?.(sm.action);
          listenSkip();
        } else if (sm) {
          reading.current = false;
          stopSpeaking();
          say(st.spokenQuestion, mainGrammar());
        } else listenSkip();
        return;
      }
      const m = interpret(text, conf, grammar.current);
      if (!m) {
        misses.current += 1;
        if (misses.current < MAX_MISSES || st.toolBusy?.()) listen(grammar.current);
        else setPhase(st.pending ? 'confirm' : 'idle');
        return;
      }
      misses.current = 0;
      if (st.pending) {
        if (m.kind === 'command' && m.command === 'confirm') doConfirm();
        else if (m.kind === 'command' && m.command === 'cancel') doCancel();
        else listen(grammar.current);
        return;
      }
      const g = grammar.current;
      if (m.kind === 'tool' && m.action.startsWith(CALL_PREFIX)) {
        askCall(m.action.slice(CALL_PREFIX.length));
        return;
      }
      if (m.kind === 'tool') {
        if (repeatedTool(m.action)) {
          listen(g);
          return;
        }
        const msg = st.runTool?.(m.action) ?? '';
        // `quiet`: mientras dice lo elegido («Pitido») no se escucha, o la app se oiría a sí misma y lo volvería a pedir.
        if (msg) say([msg], g, false, false, true);
        else listen(g);
        return;
      }
      if (m.kind === 'option') {
        const label = st.options[m.index]?.label ?? '';
        setPending({ kind: 'option', index: m.index, label });
        setPhase('confirm');
        say([t(confirmTaught ? 'guides.voiceAnswer.confirmOptionShort' : 'guides.voiceAnswer.confirmOption', { label })], confirmGrammar(), true, confirmTaught);
        confirmTaught = true;
        return;
      }
      switch (m.command) {
        case 'faster':
        case 'slower': {
          const r = step(RATES, st.rate, m.command === 'faster' ? 1 : -1);
          live.current.rate = r;
          void update({ guideVoiceRate: r });
          say(st.spokenAll, g);
          break;
        }
        case 'louder':
        case 'quieter': {
          const v = step(VOLUMES, st.volume, m.command === 'louder' ? 1 : -1);
          live.current.volume = v;
          void update({ guideVoiceVolume: v });
          say([t(v === 1 && m.command === 'louder' ? 'guides.voiceAnswer.volumeMax' : 'guides.voiceAnswer.volume', { n: Math.round(v * 100) }), ...st.spokenQuestion], g);
          break;
        }
        case 'question':
          say(st.spokenQuestion, g);
          break;
        case 'repeat':
          say(st.spokenAll, g);
          break;
        case 'back':
          if (st.canGoBack) {
            setPending({ kind: 'back' });
            setPhase('confirm');
            say([t(confirmTaught ? 'guides.voiceAnswer.confirmBackShort' : 'guides.voiceAnswer.confirmBack')], confirmGrammar(), true, confirmTaught);
            confirmTaught = true;
          } else listen(g);
          break;
        default:
          listen(g);
      }
    },
    [listen, listenSkip, say, mainGrammar, doConfirm, doCancel, askCall, update, t],
  );

  // ¿Ya está el modelo? (al abrir la guía con la función prendida).
  useEffect(() => {
    if (!supported || !on) {
      setReady(false);
      return;
    }
    let alive = true;
    setPhase('checking');
    Vosk.status({ lang: p.lang })
      .then((s) => alive && (setReady(s.downloaded), !s.downloaded && setPhase('off')))
      .catch(() => alive && setPhase('error'));
    return () => {
      alive = false;
    };
  }, [supported, on, p.lang]);

  // Avisos del plugin.
  useEffect(() => {
    if (!active) return;
    const hs = [
      Vosk.addListener('result', (r) => handle(r.text, r.conf)),
      Vosk.addListener('timeout', () => handle('', 0)),
      Vosk.addListener('partial', (r) => {
        if (!live.current.toolBusy?.()) return;
        const text = normalize(r.text);
        const now = Date.now();
        if (!text || text !== partial.current.text) {
          partial.current = { text, since: now };
          return;
        }
        const g = mode.current === 'skip' ? skipGrammar(live.current.toolPhrases) : grammar.current;
        if (now - partial.current.since >= PARTIAL_STABLE_MS && g.has(text)) {
          partial.current = { text: '', since: 0 };
          void Vosk.stop();
          handle(text, 1);
        }
      }),
      Vosk.addListener('stopped', () => setPhase((ph) => (ph === 'confirm' ? ph : 'idle'))),
      Vosk.addListener('error', () => setPhase('error')),
    ];
    return () => {
      hs.forEach((h) => void h.then((x) => x.remove()));
      void Vosk.stop();
    };
  }, [active, handle]);

  // Cada paso nuevo: se lee y después se escucha.
  useEffect(() => {
    if (!active) return;
    gen.current += 1;
    misses.current = 0;
    setPending(null);
    say(live.current.spokenAll, mainGrammar());
    return () => {
      gen.current += 1;
      void Vosk.stop();
      stopSpeaking();
    };
  }, [active, p.nodeKey, say, mainGrammar]);

  /** El botón del micrófono: prende (bajando el modelo si falta, con su peso a la vista) o apaga. */
  const toggle = useCallback(async () => {
    if (on) {
      gen.current += 1;
      void Vosk.stop();
      setPhase('off');
      await update({ guideVoiceAnswer: false });
      return;
    }
    const lang = p.lang as keyof typeof VOSK_MODELS;
    const model = VOSK_MODELS[lang];
    try {
      const s = await Vosk.status({ lang });
      if (!s.downloaded) {
        if (!window.confirm(t('guides.voiceAnswer.downloadAsk', { mb: model.mb }))) return;
        setPercent(0);
        setPhase('downloading');
        const h = await Vosk.addListener('progress', (r) => setPercent(r.percent));
        try {
          await Vosk.download({ lang, url: model.url });
        } finally {
          void h.remove();
        }
      }
      setReady(true);
      await update({ guideVoiceAnswer: true });
    } catch {
      setPhase('error');
    }
  }, [on, p.lang, update, t]);

  /** «Ir a la pregunta»: corta la lectura y lee solo la pregunta con sus opciones. */
  const skipToQuestion = useCallback(() => {
    reading.current = false;
    stopSpeaking();
    say(live.current.spokenQuestion, mainGrammar());
  }, [say, mainGrammar]);

  /** «Hablar»: vuelve a escuchar cuando quedó quieto. */
  const listenAgain = useCallback(() => {
    misses.current = 0;
    if (live.current.pending) listen(confirmGrammar(), 'confirm');
    else listen(mainGrammar());
  }, [listen, mainGrammar]);

  return { supported, on, active, phase, percent, pending, toggle, listenAgain, skipToQuestion, confirm: doConfirm, cancel: doCancel };
}
