import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2, VolumeX } from 'lucide-react';
import { distanceMeters, type LatLon } from '@/core/geo/geo';
import { speak, useSpeechVoice } from '@/core/speech/speech';
import { useSettings } from '@/core/settings/settings';
import { formatDistance } from '@/core/units/units';
import { alongLine, type CarRoute } from './routing/search';
import { laneHint, maxAt, roundForSpeech, stageFor, stagesFrom, stepsOf, type Step } from './routing/guide';
import { CamSign, LaneStrip, LightSign, ManeuverIcon } from './LaneArrows';
import { segLen } from './routing/graph';

/**
 * Guiado al manejar (punto 24): con el seguimiento en auto prendido, dice las maniobras con el nombre de la calle, avisa los radares que hay
 * sobre la ruta, muestra la velocidad con la máxima del tramo y pide otra ruta si te salís. La voz y los radares se prenden por separado
 * (pedido del dueño) y quedan guardados en los ajustes.
 */

export interface DriveFix extends LatLon {
  accuracy?: number;
  /** m/s, si el GPS la da. */
  speed?: number | null;
  timestamp?: number;
}

/** Fuera de la ruta: más lejos que esto (o que la precisión del GPS, si es peor) en OFF_FIXES lecturas seguidas. */
const OFF_M = 40;
const OFF_FIXES = 3;
/** Un radar se muestra y se avisa desde esta distancia. */
const CAM_AHEAD_M = 500;
/** El próximo semáforo se muestra desde esta distancia (en la ciudad hay uno cada cuadra o dos: más lejos sería ruido). */
const LIGHT_AHEAD_M = 250;
const ARRIVE_M = 25;
/** Entre dos recálculos (si estás en una calle que el paquete no tiene, no se repite «Recalculando» a cada rato). */
const REROUTE_GAP_MS = 20_000;
/** Los carriles se muestran desde esta distancia a la maniobra. */
const LANES_AHEAD_M = 1000;
/** Lo que dura el resaltado del recuadro al avisar una maniobra. */
const FLASH_MS = 4000;

export function useDriveGuide(route: CarRoute | null, fix: DriveFix | null, on: boolean, onReroute: () => void) {
  const { t, i18n } = useTranslation();
  const units = useSettings((s) => s.settings.units);
  const voiceOn = useSettings((s) => s.settings.carVoice);
  const radarOn = useSettings((s) => s.settings.carRadar);
  const lightsOn = useSettings((s) => s.settings.carLights);
  const update = useSettings((s) => s.update);
  const voice = useSpeechVoice(i18n.language.startsWith('en') ? 'en' : i18n.language.startsWith('pt') ? 'pt' : 'es');

  const line = route?.points;
  const cum = useMemo(() => {
    const c = [0];
    if (line) for (let i = 1; i < line.length; i++) c.push(c[i - 1]! + segLen(line[i - 1]!, line[i]!));
    return c;
  }, [line]);
  const steps = useMemo(() => (route ? stepsOf(route.legs) : []), [route]);

  // Lo que ya se dijo en esta ruta (`paso:etapa`, `cam:i`, `arrive`), el último tramo y las lecturas fuera de la ruta.
  const said = useRef(new Set<string>());
  const lastSeg = useRef(0);
  const offCount = useRef(0);
  const lastReroute = useRef(0);
  const prev = useRef<DriveFix | null>(null);
  const [state, setState] = useState<{ along: number; speed: number | null } | null>(null);
  useEffect(() => {
    said.current = new Set();
    lastSeg.current = 0;
    offCount.current = 0;
    setState(null);
  }, [route]);

  const say = (text: string) => voice && speak([text], voice);
  const distText = (m: number) => (m < 1000 ? t('mapTools.car.say.meters', { n: roundForSpeech(m) }) : t('mapTools.car.say.km', { n: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(roundForSpeech(m) / 1000) }));
  const turnText = (s: Step) => {
    const nth = s.exit && s.exit <= 8 ? t(`mapTools.car.say.nth.${s.exit}`) : t('mapTools.car.say.nthN', { n: s.exit });
    return s.kind === 'roundabout' ? t('mapTools.car.say.roundabout', { nth }) : t(`mapTools.car.turn.${s.kind}`);
  };
  const action = (s: Step) => {
    const what = turnText(s);
    if (!s.name) return what;
    if (s.kind === 'roundabout' || s.kind.startsWith('keep')) return t('mapTools.car.say.toward', { what, name: s.name });
    return t(s.kind === 'straight' ? 'mapTools.car.say.continueOnto' : 'mapTools.car.say.onto', { what, name: s.name });
  };
  const lanesText = (s: Step) => {
    if (!s.lanes) return '';
    const h = laneHint(s.lanes);
    return t(`mapTools.car.say.lanes${h.where === 'left' ? 'Left' : h.where === 'right' ? 'Right' : 'Middle'}`, { count: h.count });
  };
  const [flash, setFlash] = useState(0);
  const [camAt, setCamAt] = useState(0);
  /** Lo último avisado, para el lector de pantalla (la distancia cambia a cada lectura: no se anuncia). */
  const [announce, setAnnounce] = useState('');
  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(0), FLASH_MS);
    return () => clearTimeout(id);
  }, [flash]);

  useEffect(() => {
    if (!on || !route || !line || !fix) return;
    // Velocidad: la del GPS o, si no la da, la que sale de la lectura anterior.
    const p = prev.current;
    prev.current = fix;
    const dt = p?.timestamp && fix.timestamp ? (fix.timestamp - p.timestamp) / 1000 : 0;
    const speed = fix.speed ?? (p && dt > 0 && dt < 10 ? distanceMeters(p, fix) / dt : null);

    // shortcut: busca hasta 300 puntos adelante del último tramo (y toda la línea si ahí no está cerca); alcanza a 1 lectura por segundo.
    const pt: [number, number] = [fix.lat, fix.lon];
    let near = alongLine(line, cum, pt, Math.max(0, lastSeg.current - 2), Math.min(line.length - 1, lastSeg.current + 300));
    if (near.off > OFF_M) near = alongLine(line, cum, pt);
    if (near.off > Math.max(OFF_M, fix.accuracy ?? 0)) {
      if (++offCount.current >= OFF_FIXES && Date.now() - lastReroute.current > REROUTE_GAP_MS) {
        offCount.current = 0;
        lastReroute.current = Date.now();
        if (voiceOn) say(t('mapTools.car.say.reroute'));
        onReroute();
      }
      setState({ along: state?.along ?? 0, speed });
      return;
    }
    offCount.current = 0;
    lastSeg.current = near.seg;
    const along = near.along;
    setState({ along, speed });

    const total = cum.at(-1)!;
    if (total - along < ARRIVE_M) {
      if (!said.current.has('arrive')) (said.current.add('arrive'), voiceOn && say(t('mapTools.car.say.arrive')));
      return;
    }
    const lines: string[] = [];
    const si = steps.findIndex((s) => s.at > along);
    const stage = si >= 0 ? stageFor(steps[si]!.at - along) : null;
    // El aviso también se ve (el recuadro se resalta), aunque la voz esté apagada.
    if (stage && !said.current.has(`${si}:${stage}`)) {
      for (const s of stagesFrom(stage)) said.current.add(`${si}:${s}`);
      setFlash(Date.now());
      const st = steps[si]!, what = action(st), lanes = stage === 'now' ? '' : lanesText(st);
      setAnnounce(what);
      if (voiceOn) lines.push((stage === 'now' ? what.charAt(0).toUpperCase() + what.slice(1) : t('mapTools.car.say.in', { dist: distText(st.at - along), what })) + (lanes ? `, ${lanes}` : ''));
    }
    const ci = route.cams.findIndex((c) => c.at > along - 10);
    const cam = route.cams[ci];
    if (radarOn && cam && cam.at - along <= CAM_AHEAD_M && !said.current.has(`cam:${ci}`)) {
      said.current.add(`cam:${ci}`);
      setCamAt(Date.now());
      lines.push(cam.speed ? t('mapTools.car.say.camMax', { dist: distText(Math.max(0, cam.at - along)), max: cam.speed }) : t('mapTools.car.say.cam', { dist: distText(Math.max(0, cam.at - along)) }));
    }
    if (lines.length && voice) speak(lines, voice);
  }, [fix, on, route]);

  if (!on || !route) return null;
  const along = state?.along ?? 0;
  const dist = (m: number) => formatDistance(m, units, i18n.language);
  const next = steps.find((s) => s.at > along);
  const max = maxAt(route.legs, along);
  // shortcut: velocidad y máximas en km/h aunque las unidades sean imperiales (las máximas de OSM de AMBA vienen en km/h).
  const kmh = state?.speed != null ? Math.round(state.speed * 3.6) : null;
  const cam = radarOn ? route.cams.find((c) => c.at > along - 10 && c.at - along <= CAM_AHEAD_M) : undefined;
  const left = Math.max(0, cum.at(-1)! - along);
  const light = !lightsOn ? undefined : route.lights?.find((l) => l.at > along - 5 && l.at - along <= LIGHT_AHEAD_M)?.at;
  // El radar se resalta los primeros segundos después del aviso (como la maniobra).
  const camFlash = !!cam && Date.now() - camAt < FLASH_MS;
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const over = kmh !== null && !!max && kmh > max;
  return {
    top: (
    <>
      <span className={flash ? 'drive-maneuver flash' : 'drive-maneuver'} data-testid="drive-maneuver">
        {next && <ManeuverIcon kind={next.kind} exit={next.exit} size={64} />}
        {/* Distancia grande, la maniobra corta y la calle o el cartel abajo, más chico (la frase entera la dice la voz). */}
        <span className="drive-text" data-testid="drive-next">
          {next ? (
            <>
              <span className="fs-big">{dist(next.at - along)}</span>
              <span className="drive-what">{cap(turnText(next))}</span>
              {next.name && <span className="drive-name">{next.name}</span>}
            </>
          ) : (
            <span className="fs-big">{t('mapTools.car.toArrive', { dist: dist(left) })}</span>
          )}
        </span>
      </span>
      {next?.lanes && next.at - along <= LANES_AHEAD_M && <LaneStrip lanes={next.lanes} label={t('mapTools.car.lanes')} />}
      <span className="drive-speed" data-testid="drive-speed">
        {/* Pasado de la máxima: en rojo y con cuánto, para que no dependa solo del color. */}
        <strong style={over ? { color: 'var(--danger)' } : undefined}>{kmh ?? '–'} km/h{over && ` ▲ +${kmh! - max!}`}</strong>
        {max ? ` · ${t('mapTools.car.max', { max })}` : ''}
      </span>
      {(cam || light !== undefined) && (
        // Radar y semáforo también se ven, como los carriles y la maniobra: el cartel y cuánto falta.
        <span className="drive-alerts">
          {cam && (
            <span className={camFlash ? 'drive-alert flash' : 'drive-alert'} role="img" aria-label={t('mapTools.car.camAhead', { dist: dist(cam.at - along), max: cam.speed || '?' })} data-testid="drive-cam">
              <CamSign max={cam.speed} />
              <span>{dist(Math.max(0, cam.at - along))}</span>
            </span>
          )}
          {light !== undefined && (
            <span className="drive-alert" role="img" aria-label={t('mapTools.car.lightAhead', { dist: dist(light - along) })} data-testid="drive-light">
              <LightSign />
              <span>{dist(Math.max(0, light - along))}</span>
            </span>
          )}
        </span>
      )}
      <span className="sr-only" aria-live="polite">{announce}</span>
    </>
    ),
    // Voz y radares abajo, al alcance del pulgar (propuesta de UX).
    bar: (
      <div className="drive-bar">
        <button className="btn btn-small" type="button" aria-pressed={voiceOn} onClick={() => void update({ carVoice: !voiceOn })} data-testid="drive-voice">
          {voiceOn ? <Volume2 size={16} /> : <VolumeX size={16} />} {t('mapTools.car.voice')}
        </button>
        <button className="btn btn-small" type="button" aria-pressed={radarOn} onClick={() => void update({ carRadar: !radarOn })} data-testid="drive-radar">
          {t('mapTools.car.radars')}
        </button>
        <button className="btn btn-small" type="button" aria-pressed={lightsOn} onClick={() => void update({ carLights: !lightsOn })} data-testid="drive-lights">
          {t('mapTools.car.lights')}
        </button>
      </div>
    ),
  };
}
