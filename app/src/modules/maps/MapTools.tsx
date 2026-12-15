import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Car, Copy, Crosshair, Navigation, LocateFixed, MapPin, MapPinPlus, Plus, Ruler, Trash2, Undo2 } from 'lucide-react';
import { Segmented } from '@/ui/Segmented';
import { cardinalOf, distanceMeters, formatDecimal, type LatLon } from '@/core/geo/geo';
import { declinationAt } from '@/core/sensors/heading';
import { useSettings } from '@/core/settings/settings';
import { formatAltitude, formatDistance } from '@/core/units/units';
import type { NewWaypointDraft } from '@/modules/waypoints/WaypointEditPage';
import { useWaypoints } from '@/modules/waypoints/store';
import { legsOf } from '@/modules/waypoints/plan';
import { newEntity } from '@/core/model/entity';
import type { Route } from '@/core/model/types';
import { summarizePath, targetInfo, type PathSummary, type TargetInfo } from './measure';
import { boxOf, type Box, type SearchResult } from './search';
import { AVOID_MARGINS, DEFAULT_AVOID_MARGIN } from './routing/avoid';
import { planCarRoute, spliceCarRoute, warmCarRoutes, type WorkerOut } from './routing/client';
import type { CarRoute } from './routing/search';
import { useDriveGuide, type DriveFix } from './DriveGuide';

export type MapTool = 'measure' | 'target' | 'car';
/** Desde dónde se mide la dirección: tu ubicación o un punto que marcás en el mapa. */
type FromMode = 'here' | 'point';

interface Origin extends LatLon {
  alt?: number | null;
}

/** Perfil de altura del recorrido medido. */
export function Profile({ profile }: { profile: [number, number][] }) {
  const { t } = useTranslation();
  if (profile.length < 2) return null;
  const total = profile.at(-1)![0] || 1;
  const hs = profile.map((p) => p[1]);
  const min = Math.min(...hs);
  const span = Math.max(10, Math.max(...hs) - min);
  const pts = profile.map(([d, h]) => `${((d / total) * 300).toFixed(1)},${(58 - ((h - min) / span) * 52).toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 300 60" className="measure-profile" role="img" aria-label={t('mapTools.profile')} preserveAspectRatio="none">
      <polygon points={`0,60 ${pts} 300,60`} className="measure-profile-fill" />
      <polyline points={pts} className="measure-profile-line" />
    </svg>
  );
}

/**
 * Herramientas del mapa: medir (distancia en línea recta o un recorrido, con
 * desnivel) y dirección a un punto (desde tu ubicación o desde un primer punto).
 */
interface ToolOptions {
  /** El buscador del mapa (MapSearch) con otra acción al elegir: lo usa «En auto» para escribir el origen y el destino. */
  search?: (testId: string, onPick: (r: SearchResult) => void) => ReactNode;
  /** Encuadrar el mapa (las rutas en auto calculadas). */
  fit?: (box: Box) => void;
  /** Seguir la posición como el GPS de un auto (el mapa gira según el avance). */
  onDrive?: () => void;
  /** El seguimiento en auto está prendido: guía por voz, radares y velocidad (DriveGuide.tsx). */
  driving?: boolean;
}

/** Más lejos que esto de la calle, se avisa que el último tramo es a pie. */
const ON_FOOT_M = 150;
/** Más lejos que esto de la calle, el destino queda fuera de las zonas bajadas (el worker busca la calle hasta 20 km y después lo más cercano). */
const BEYOND_M = 20_000;

export function useMapTools(fix: (DriveFix & { alt: number | null }) | null, opts: ToolOptions = {}) {
  const { t, i18n } = useTranslation();
  const units = useSettings((s) => s.settings.units);
  const carRadar = useSettings((s) => s.settings.carRadar);
  const carLights = useSettings((s) => s.settings.carLights);
  const [tool, setToolState] = useState<MapTool | null>(null);
  const [points, setPoints] = useState<LatLon[]>([]);
  const [summary, setSummary] = useState<PathSummary | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [target, setTarget] = useState<LatLon | null>(null);
  const [info, setInfo] = useState<TargetInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [fromMode, setFromMode] = useState<FromMode>('here');
  const [routeName, setRouteName] = useState('');
  const saveRoute = useWaypoints((s) => s.saveRoute);
  // Cómo llegar en auto (punto 24): margen para esquivar barrios populares (null: no se esquivan) y el resultado del worker.
  const [margin, setMargin] = useState<number | null>(DEFAULT_AVOID_MARGIN);
  const [car, setCar] = useState<WorkerOut | null>(null);
  // La ruta armada tocando tramos grises (null: la elegida es una de las calculadas, que siguen todas en gris para poder volver a tocarlas).
  const [custom, setCustom] = useState<CarRoute | null>(null);
  // Ruta elegida entre la mejor y las alternativas, y los nombres de lo que se eligió en el buscador (vacío: tocado en el mapa).
  const [active, setActive] = useState(0);
  const [originName, setOriginName] = useState('');
  const [targetName, setTargetName] = useState('');
  // Al salirte de la ruta manejando se pide otra desde donde estás (sube este contador).
  const [reroute, setReroute] = useState(0);
  // En pantalla completa, «En auto» pregunta primero desde dónde (tu ubicación, un punto tocado o una dirección) y después adónde.
  const [askOrigin, setAskOrigin] = useState(false);
  // Ya se empezó a manejar con esta ruta: un toque o un arrastre sin querer en el mapa no cambia el destino (aunque el mapa deje de seguirte).
  // Se cambia desde el buscador, «Quitar esta dirección» o volviendo a elegir la herramienta.
  const [drove, setDrove] = useState(false);

  // Desde dónde: tu ubicación (si hay) o el primer punto que se toca.
  const usePoint = fromMode === 'point' || !fix;
  const from: Origin | null = usePoint ? origin : fix;

  function chooseFrom(mode: FromMode) {
    setFromMode(mode);
    setOriginName('');
    setOrigin(null);
    setTarget(null);
    setInfo(null);
  }

  function setTool(next: MapTool | null) {
    setToolState(next);
    setAskOrigin(false);
    setDrove(false);
    setPoints([]);
    setSummary(null);
    setOrigin(null);
    setTarget(null);
    setInfo(null);
    setCar(null);
    setCustom(null);
    setOriginName('');
    setTargetName('');
  }

  // Acciones del menú del clic derecho (o mantener apretado en el celular).
  const [menu, setMenu] = useState<{ p: LatLon; x: number; y: number } | null>(null);
  const navigate = useNavigate();
  function measureFrom(p: LatLon) {
    setToolState('measure');
    setPoints([p]);
    setTarget(null);
    setOrigin(null);
  }
  function directionTo(p: LatLon, next: 'target' | 'car' = 'target') {
    setToolState(next);
    setAskOrigin(false);
    setDrove(false);
    setPoints([]);
    // Con un origen marcado en el mapa se sigue desde ahí; si no, desde tu ubicación.
    if (!((tool === 'target' || tool === 'car') && fromMode === 'point' && origin)) {
      setFromMode('here');
      setOrigin(null);
    }
    setTarget(p);
  }
  function directionFrom(p: LatLon) {
    setToolState('target');
    setAskOrigin(false);
    setPoints([]);
    setFromMode('point');
    setOrigin(p);
    setTarget(null);
  }

  function onMapClick(p: LatLon) {
    setMenu(null);
    if (tool === 'measure') setPoints((list) => [...list, p]);
    else if (tool === 'car' && drove) return;
    else if (tool === 'car' && askOrigin) (setFromMode('point'), setOrigin(p), setOriginName(''), setAskOrigin(false));
    else if (tool === 'target' || tool === 'car') {
      if (usePoint && !origin) (setOrigin(p), setOriginName(''));
      else (setTarget(p), setTargetName(''));
    }
  }

  useEffect(() => {
    if (points.length < 2) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    void summarizePath(points).then((s) => {
      if (!cancelled) {
        setSummary(s);
        setBusy(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [points]);

  const fromKey = from ? `${from.lat.toFixed(5)},${from.lon.toFixed(5)}` : '';
  useEffect(() => {
    if (tool !== 'target' || !from || !target) {
      setInfo(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    void targetInfo(from, target).then((r) => {
      if (!cancelled) {
        setInfo(r);
        setBusy(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fromKey, target, tool]);

  // En auto, con tu ubicación se calcula desde donde estabas al tocar el destino: no se recalcula con cada lectura del GPS.
  const carFromKey = usePoint ? fromKey : fix ? 'here' : '';
  useEffect(() => {
    // Al recalcular manejando no se borra la ruta vieja ni se encuadra el mapa (lo mueve el seguimiento).
    const rerouting = reroute > 0 && !!opts.driving;
    if (!rerouting) setCar(null);
    if (tool !== 'car' || !from || !target) return;
    let cancelled = false;
    setBusy(true);
    let shown = false;
    // La mejor llega primero y las alternativas después: el encuadre y la elección se hacen solo con la primera.
    const show = (r: WorkerOut) => {
      if (cancelled) return;
      setCar(r);
      setCustom(null);
      if (shown) return;
      shown = true;
      setActive(0);
      setBusy(false);
      if (rerouting) return;
      const box = boxOf([[from.lon, from.lat], [target.lon, target.lat], ...r.routes.flatMap((x) => x.points.map(([la, lo]) => [lo, la]))]);
      if (box) opts.fit?.(box);
    };
    // Al recalcular manejando no se buscan alternativas: no se eligen y demorarían el próximo recálculo.
    void planCarRoute(from, target, margin, !rerouting, show).then(show);
    return () => {
      cancelled = true;
    };
  }, [carFromKey, target, tool, margin, reroute]);

  // Al abrir «En auto» se preparan las zonas (leer, unir, barrios): así la primera ruta no espera eso. Otra vez cuando aparece la ubicación,
  // para los barrios cercanos.
  const hasFrom = !!from;
  useEffect(() => {
    if (tool === 'car') void warmCarRoutes(from, margin);
  }, [tool, margin, hasFrom]);

  const dist = (m: number) => formatDistance(m, units, i18n.language);
  const alt = (m: number) => formatAltitude(Math.round(m), units, i18n.language);
  const deg = (v: number, digits = 0) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
  const bearingText = (b: number) => `${deg(Math.round(b) % 360)}° ${t(`geo.cardinal.${cardinalOf(b)}`)}`;

  const measureLine = useMemo(() => points.map((p) => [p.lon, p.lat] as [number, number]), [points]);
  const targetLine = useMemo(
    () => (tool === 'target' && from && (target || usePoint) ? { from: [from.lon, from.lat] as [number, number], to: target ? ([target.lon, target.lat] as [number, number]) : null } : null),
    [fromKey, target, tool],
  );
  // Lo que se dibuja: la armada (violeta) delante de todas las calculadas; si no hay, las calculadas con la elegida.
  const shownRoutes = car ? (custom ? [custom, ...car.routes] : car.routes) : [];
  const shownActive = custom ? 0 : active;
  const carChosen: CarRoute | null = shownRoutes[shownActive] ?? null;
  const carLine = useMemo(
    () =>
      tool === 'car'
        ? {
            from: from ? ([from.lon, from.lat] as [number, number]) : null,
            to: target ? ([target.lon, target.lat] as [number, number]) : null,
            routes: shownRoutes.map((r) => r.points.map(([la, lo]) => [lo, la] as [number, number])),
            active: shownActive,
            // Radares y semáforos de la ruta elegida, con los mismos interruptores que el aviso en pantalla.
            cams: carRadar ? (carChosen?.cams ?? []) : [],
            lights: carLights ? (carChosen?.lights ?? []) : [],
          }
        : null,
    [tool, fromKey, target, car, custom, active, carRadar, carLights],
  );
  const duration = (sec: number) => {
    const m = Math.max(1, Math.round(sec / 60));
    return m < 60 ? t('mapTools.car.m', { m }) : t('mapTools.car.hm', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') });
  };
  const drive = useDriveGuide(tool === 'car' && !usePoint ? carChosen : null, fix, !!opts.driving, () => setReroute((n) => n + 1));
  useEffect(() => {
    if (drive) setDrove(true);
  }, [!!drive]);
  useEffect(() => {
    if (!target) setDrove(false);
  }, [target]);
  const named = (x: SearchResult) => (x.detail ? `${x.name}, ${x.detail}` : x.name);
  const carHint = !usePoint ? t('mapTools.car.hintGps') : origin ? t('mapTools.car.hintTarget') : fix ? t('mapTools.car.hintPoint') : t('mapTools.car.hintOrigin');

  const toolbar = (
    <div className="chips map-tools" role="group" aria-label={t('mapTools.title')}>
      <button type="button" className="chip" aria-pressed={tool === 'measure'} onClick={() => setTool(tool === 'measure' ? null : 'measure')}>
        <Ruler size={16} aria-hidden /> {t('mapTools.measure')}
      </button>
      <button type="button" className="chip" aria-pressed={tool === 'target'} onClick={() => setTool(tool === 'target' ? null : 'target')}>
        <Crosshair size={16} aria-hidden /> {t('mapTools.target')}
      </button>
      <button type="button" className="chip" aria-pressed={tool === 'car'} onClick={() => setTool(tool === 'car' ? null : 'car')} data-testid="tool-car">
        <Car size={16} aria-hidden /> {t('mapTools.car.tool')}
      </button>
    </div>
  );

  let panel: ReactNode = null;
  if (tool === 'measure') {
    panel = (
      <section className="card stack" data-testid="measure-panel" aria-live="polite">
        <p className="hint" style={{ margin: 0 }}>
          {points.length === 0 ? t('mapTools.measureHint') : points.length === 1 ? t('mapTools.measureNext') : t('mapTools.measureMore')}
        </p>
        {points.length >= 2 && summary && (
          <>
            <p className="measure-big" data-testid="measure-distance">
              {dist(summary.distance)}
              <span className="hint"> · {points.length === 2 ? t('mapTools.straight') : t('mapTools.legs', { count: points.length - 1 })}</span>
            </p>
            {summary.ascent !== null ? (
              <>
                <p style={{ margin: 0 }} data-testid="measure-climb">
                  {t('mapTools.climb', { up: alt(summary.ascent), down: alt(summary.descent!) })}
                </p>
                <p className="hint" style={{ margin: 0 }}>
                  {t('mapTools.range', { start: alt(summary.start!), end: alt(summary.end!), min: alt(summary.min!), max: alt(summary.max!) })}
                </p>
                <Profile profile={summary.profile} />
                <p className="hint" style={{ margin: 0 }}>
                  {t(summary.ground ? 'mapTools.groundNote' : 'mapTools.demNote')}
                </p>
              </>
            ) : (
              !busy && (
                <p className="hint" style={{ margin: 0 }} data-testid="measure-nodem">
                  {t('mapTools.noDem')}
                </p>
              )
            )}
          </>
        )}
        {points.length >= 2 && (
          <ol className="list" data-testid="measure-legs">
            {legsOf(points).map((l) => (
              <li key={l.n} className="list-row">
                <span className="route-index">{l.n}</span>
                <span className="list-main">
                  <span className="list-title">{dist(l.distanceM)}</span>
                  <span className="list-sub">{t('mapTools.legBearing', { true: Math.round(l.trueBearing), magnetic: Math.round(l.magneticBearing), cardinal: l.cardinal })}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
        {points.length >= 2 && (
          <form
            className="input-group"
            onSubmit={async (e) => {
              e.preventDefault();
              const route = newEntity<Route>({ name: routeName.trim() || t('routes.plannedName'), waypointIds: [], notes: '', line: points.map((p) => ({ lat: p.lat, lon: p.lon })) });
              await saveRoute(route);
              setRouteName('');
              navigate(`/orientation/routes/${route.id}`);
            }}
          >
            <input className="input" value={routeName} onChange={(e) => setRouteName(e.target.value)} placeholder={t('routes.plannedName')} aria-label={t('routes.name')} data-testid="plan-name" />
            <button className="btn btn-primary" type="submit" data-testid="plan-save">
              {t('routes.saveAsRoute')}
            </button>
          </form>
        )}
        {points.length > 0 && (
          <div className="row-end">
            <button className="btn" type="button" onClick={() => setPoints((l) => l.slice(0, -1))}>
              <Undo2 size={18} /> {t('mapTools.undo')}
            </button>
            <button className="btn" type="button" onClick={() => setPoints([])}>
              <Trash2 size={18} /> {t('mapTools.clear')}
            </button>
          </div>
        )}
      </section>
    );
  } else if (tool === 'target') {
    const decl = target ? declinationAt(target.lat, target.lon) : 0;
    panel = (
      <section className="card stack" data-testid="target-panel" aria-live="polite">
        {fix && (
          <Segmented<FromMode>
            label={t('mapTools.from')}
            value={fromMode}
            options={[
              { value: 'here', label: t('mapTools.fromHere') },
              { value: 'point', label: t('mapTools.fromMapPoint') },
            ]}
            onChange={chooseFrom}
          />
        )}
        <p className="hint" style={{ margin: 0 }} data-testid="target-hint">
          {!usePoint ? t('mapTools.targetHintGps') : origin ? t('mapTools.targetHintTarget') : fix ? t('mapTools.targetHintPoint') : t('mapTools.targetHintOrigin')}
        </p>
        {from && target && info && (
          <>
            <p className="measure-big" data-testid="target-bearing">
              {bearingText(info.bearing)} · {dist(info.distance)}
            </p>
            <p style={{ margin: 0 }} data-testid="target-magnetic">
              {t('mapTools.magnetic', { value: bearingText(((info.bearing - decl) % 360 + 360) % 360) })}
            </p>
            <p className="hint" style={{ margin: 0 }}>
              {usePoint ? t('mapTools.fromPoint') : t('mapTools.fromGps')}
            </p>
            {info.targetAlt !== null ? (
              <p style={{ margin: 0 }} data-testid="target-alt">
                {t('mapTools.targetAlt', { alt: alt(info.targetAlt) })}
                {info.originAlt !== null &&
                  ` ${t(info.targetAlt >= info.originAlt ? 'mapTools.above' : 'mapTools.below', { diff: alt(Math.abs(info.targetAlt - info.originAlt)) })}`}
                {info.elevationAngle !== null &&
                  ` ${t(info.elevationAngle >= 0 ? 'mapTools.lookUp' : 'mapTools.lookDown', { deg: deg(Math.abs(info.elevationAngle), 1) })}`}
              </p>
            ) : (
              !busy && (
                <p className="hint" style={{ margin: 0 }}>
                  {t('mapTools.noDem')}
                </p>
              )
            )}
            <div className="row-end">
              <Link
                className="btn"
                to="/orientation/waypoints/new"
                state={{ lat: target.lat, lon: target.lon, alt: info.targetAlt !== null ? Math.round(info.targetAlt) : null } satisfies NewWaypointDraft}
              >
                <MapPinPlus size={18} /> {t('mapTools.saveWaypoint')}
              </Link>
              {usePoint && (
                <button className="btn" type="button" onClick={() => chooseFrom(fromMode)}>
                  <Undo2 size={18} /> {t('mapTools.newOrigin')}
                </button>
              )}
              <button className="btn" type="button" onClick={() => setTool('target')}>
                <Trash2 size={18} /> {t('mapTools.clear')}
              </button>
            </div>
          </>
        )}
      </section>
    );
  } else if (tool === 'car') {
    const r = carChosen;
    const chosen = (p: LatLon | null, name: string, clear: () => void) =>
      p && (
        <div className="chosen-pick">
          <MapPin size={18} aria-hidden="true" />
          <span>{name || t('mapTools.car.mapPoint', { coords: formatDecimal(p) })}</span>
          <button className="btn chosen-pick-clear" type="button" onClick={clear} aria-label={t('mapTools.car.clearPick')} title={t('mapTools.car.clearPick')}>
            <Trash2 size={18} aria-hidden="true" />
          </button>
        </div>
      );
    panel = (
      <section className="card stack" data-testid="car-panel" aria-live="polite">
        {fix && (
          <Segmented<FromMode>
            label={t('mapTools.from')}
            value={fromMode}
            options={[
              { value: 'here', label: t('mapTools.fromHere') },
              { value: 'point', label: t('mapTools.car.otherPlace') },
            ]}
            onChange={chooseFrom}
          />
        )}
        {usePoint && (
          <div className="field" data-testid="car-from">
            {!fix && <label>{t('mapTools.from')}</label>}
            {opts.search?.('car-from-search', (x) => (setOrigin({ lat: x.lat, lon: x.lon }), setOriginName(named(x))))}
            {chosen(origin, originName, () => (setOrigin(null), setOriginName('')))}
          </div>
        )}
        <div className="field" data-testid="car-to">
          <label>{t('mapTools.car.to')}</label>
          {opts.search?.('car-to-search', (x) => (setTarget({ lat: x.lat, lon: x.lon }), setTargetName(named(x))))}
          {chosen(target, targetName, () => (setTarget(null), setTargetName('')))}
        </div>
        <Segmented<string>
          label={t('mapTools.car.avoid')}
          value={String(margin ?? 0)}
          options={[{ value: '0', label: t('mapTools.car.avoidOff') }, ...AVOID_MARGINS.map((m) => ({ value: String(m), label: dist(m) }))]}
          onChange={(v) => setMargin(Number(v) || null)}
        />
        {!(from && target) && (
          <p className="hint" style={{ margin: 0 }}>
            {carHint}
          </p>
        )}
        {from && target && busy && !car && <p className="hint" style={{ margin: 0 }}>{t('mapTools.car.busy')}</p>}
        {car?.error && (
          <p style={{ margin: 0 }} data-testid="car-error">
            {t(`mapTools.car.${car.error}`)}
            {car.error === 'noPack' && (
              <>
                {' '}
                <Link to="/settings">{t('mapTools.car.goDownload')}</Link>
              </>
            )}
          </p>
        )}
        {r && (
          <>
            <p className="measure-big" data-testid="car-result">
              {dist(r.meters)} · {duration(r.seconds)}
            </p>
            {car!.routes.length > 1 && (
              <>
                <div className="chips" role="group" aria-label={t('mapTools.car.routes')} data-testid="car-routes">
                  {car!.routes.map((x, i) => (
                    <button key={i} type="button" className="chip" aria-pressed={!custom && i === active} onClick={() => (setCustom(null), setActive(i))}>
                      {t('mapTools.car.routeN', { n: i + 1 })}: {dist(x.meters)} · {duration(x.seconds)}
                    </button>
                  ))}
                </div>
                <p className="hint" style={{ margin: 0 }}>
                  {t('mapTools.car.altHint')}
                </p>
              </>
            )}
            {/* El destino lejos de las calles (el comienzo de una caminata): el auto llega a la calle más cercana y el resto es a pie. */}
            {target && r.points.length > 0 && distanceMeters(target, { lat: r.points.at(-1)![0], lon: r.points.at(-1)![1] }) > ON_FOOT_M && (
              <p className="warning-box" style={{ margin: 0 }} data-testid="car-on-foot">
                {(() => {
                  const gap = distanceMeters(target, { lat: r.points.at(-1)![0], lon: r.points.at(-1)![1] });
                  return t(gap > BEYOND_M ? 'mapTools.car.beyond' : 'mapTools.car.onFoot', { dist: dist(gap) });
                })()}
              </p>
            )}
            {custom && (
              <button className="btn" type="button" onClick={() => setCustom(null)} data-testid="car-unsplice">
                {t('mapTools.car.unsplice')}
              </button>
            )}
            {margin && r.penalizedMeters > 0 && (
              <p className="warning-box" style={{ margin: 0 }} data-testid="car-near">
                {t('mapTools.car.near', { dist: dist(r.penalizedMeters) })}
              </p>
            )}
            {!usePoint && opts.onDrive && (
              <button className="btn btn-primary" type="button" onClick={opts.onDrive} data-testid="car-drive">
                <Navigation size={18} /> {t('mapTools.car.drive')}
              </button>
            )}
            <p className="hint" style={{ margin: 0 }}>
              {t('mapTools.car.note')}
            </p>
            <form
              className="input-group"
              onSubmit={async (e) => {
                e.preventDefault();
                const route = newEntity<Route>({ name: routeName.trim() || t('mapTools.car.routeName'), waypointIds: [], notes: '', line: r.points.map(([lat, lon]) => ({ lat, lon })) });
                await saveRoute(route);
                setRouteName('');
                navigate(`/orientation/routes/${route.id}`);
              }}
            >
              <input className="input" value={routeName} onChange={(e) => setRouteName(e.target.value)} placeholder={t('mapTools.car.routeName')} aria-label={t('routes.name')} />
              <button className="btn btn-primary" type="submit" data-testid="car-save">
                {t('routes.saveAsRoute')}
              </button>
            </form>
          </>
        )}
        {target && (
          <div className="row-end">
            {usePoint && (
              <button className="btn" type="button" onClick={() => chooseFrom(fromMode)}>
                <Undo2 size={18} /> {t('mapTools.newOrigin')}
              </button>
            )}
            <button className="btn" type="button" onClick={() => setTool('car')}>
              <Trash2 size={18} /> {t('mapTools.clear')}
            </button>
          </div>
        )}
        <p className="hint" style={{ margin: 0 }}>
          {t('mapTools.car.credit')}
        </p>
      </section>
    );
  }

  // Botones sobre el mapa (se ven en pantalla completa).
  const floating = (
    <div className="maps-tools-float">
      <button
        className="icon-btn maps-camera-btn"
        type="button"
        aria-pressed={tool === 'measure'}
        onClick={() => setTool(tool === 'measure' ? null : 'measure')}
        aria-label={t('mapTools.measure')}
        title={t('mapTools.measure')}
      >
        <Ruler size={20} />
      </button>
      <button
        className="icon-btn maps-camera-btn"
        type="button"
        aria-pressed={tool === 'target'}
        onClick={() => setTool(tool === 'target' ? null : 'target')}
        aria-label={t('mapTools.target')}
        title={t('mapTools.target')}
      >
        <Crosshair size={20} />
      </button>
      <button
        className="icon-btn maps-camera-btn"
        type="button"
        aria-pressed={tool === 'car'}
        onClick={() => (setTool(tool === 'car' ? null : 'car'), setAskOrigin(tool !== 'car'))}
        aria-label={t('mapTools.car.tool')}
        title={t('mapTools.car.tool')}
        data-testid="fs-tool-car"
      >
        <Car size={20} />
      </button>
    </div>
  );

  // Resumen corto encima del mapa, para la pantalla completa.
  let overlay: ReactNode = null;
  if (tool === 'measure') {
    overlay = (
      <div className="maps-tools-overlay" data-testid="tools-overlay">
        {points.length >= 2 && summary ? (
          <>
            <span className="fs-big">{dist(summary.distance)}</span>
            {summary.ascent !== null && <span>{t('mapTools.climbShort', { up: alt(summary.ascent), down: alt(summary.descent!) })}</span>}
          </>
        ) : (
          <span>{points.length === 0 ? t('mapTools.measureHint') : t('mapTools.measureNext')}</span>
        )}
        {points.length > 0 && (
          <span className="maps-tools-actions">
            <button className="btn btn-small" type="button" onClick={() => setPoints((l) => l.slice(0, -1))}>
              <Undo2 size={16} /> {t('mapTools.undo')}
            </button>
            <button className="btn btn-small" type="button" onClick={() => setPoints([])}>
              <Trash2 size={16} /> {t('mapTools.clear')}
            </button>
          </span>
        )}
      </div>
    );
  } else if (tool === 'target') {
    const decl = target ? declinationAt(target.lat, target.lon) : 0;
    overlay = (
      <div className="maps-tools-overlay" data-testid="tools-overlay">
        {from && target && info ? (
          <>
            <span className="fs-big">
              {bearingText(info.bearing)} · {dist(info.distance)}
            </span>
            <span>
              {t('mapTools.magneticShort', { value: bearingText((((info.bearing - decl) % 360) + 360) % 360) })}
              {info.targetAlt !== null && ` · ≈ ${alt(info.targetAlt)}`}
            </span>
          </>
        ) : (
          <span>{!usePoint ? t('mapTools.targetHintGps') : origin ? t('mapTools.targetHintTarget') : fix ? t('mapTools.targetHintPoint') : t('mapTools.targetHintOrigin')}</span>
        )}
        <span className="maps-tools-actions">
          {fix && (
            <button className="btn btn-small" type="button" onClick={() => chooseFrom(usePoint ? 'here' : 'point')}>
              {usePoint ? <LocateFixed size={16} /> : <MapPin size={16} />} {usePoint ? t('mapTools.fromHere') : t('mapTools.fromMapPoint')}
            </button>
          )}
          {usePoint && origin && (
            <button className="btn btn-small" type="button" onClick={() => chooseFrom(fromMode)}>
              <Undo2 size={16} /> {t('mapTools.newOrigin')}
            </button>
          )}
        </span>
      </div>
    );
  }

  if (tool === 'car') {
    overlay = drive ? (
      <div className="maps-tools-overlay" data-testid="tools-overlay">
        {drive.top}
      </div>
    ) : (
      <div className="maps-tools-overlay" data-testid="tools-overlay">
        {askOrigin ? (
          // Paso 1: desde dónde. Tocar el mapa también sirve (onMapClick).
          <>
            <span className="fs-big">{t('mapTools.car.askFrom')}</span>
            <span>{t('mapTools.car.askFromHint')}</span>
            <span className="maps-tools-actions" data-testid="fs-car-from">
              {fix && (
                <button className="btn btn-small" type="button" onClick={() => (chooseFrom('here'), setAskOrigin(false))} data-testid="fs-car-here">
                  <LocateFixed size={16} /> {t('mapTools.fromHere')}
                </button>
              )}
              {opts.search?.('fs-car-from-search', (x) => (setFromMode('point'), setOrigin({ lat: x.lat, lon: x.lon }), setOriginName(named(x)), setAskOrigin(false)))}
            </span>
          </>
        ) : !target ? (
          // Paso 2: adónde (tocado en el mapa o escrito).
          <>
            <span className="fs-big">{t('mapTools.car.askTo')}</span>
            <span>{t('mapTools.car.askToHint')}</span>
            <span className="maps-tools-actions" data-testid="fs-car-to">
              {opts.search?.('fs-car-to-search', (x) => (setTarget({ lat: x.lat, lon: x.lon }), setTargetName(named(x))))}
              {usePoint && origin && (
                <button className="btn btn-small" type="button" onClick={() => (chooseFrom('point'), setAskOrigin(true))}>
                  <Undo2 size={16} /> {t('mapTools.newOrigin')}
                </button>
              )}
            </span>
          </>
        ) : carChosen ? (
          <span className="fs-big">
            {dist(carChosen.meters)} · {duration(carChosen.seconds)}
          </span>
        ) : (
          <span>{car?.error ? t(`mapTools.car.${car.error}`) : from && target ? t('mapTools.car.busy') : carHint}</span>
        )}
        {!askOrigin && target && usePoint && origin && (
          <span className="maps-tools-actions">
            <button className="btn btn-small" type="button" onClick={() => chooseFrom(fromMode)}>
              <Undo2 size={16} /> {t('mapTools.newOrigin')}
            </button>
          </span>
        )}
      </div>
    );
  }

  // Menú contextual: se cierra con Escape o con un clic afuera.
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenu(null);
    };
    window.addEventListener('keydown', close);
    window.addEventListener('pointerdown', close, true);
    return () => {
      window.removeEventListener('keydown', close);
      window.removeEventListener('pointerdown', close, true);
    };
  }, [menu]);
  const act = (fn: () => void) => () => {
    fn();
    setMenu(null);
  };
  const menuNode = menu && (
    <div
      ref={menuRef}
      className="maps-menu"
      role="menu"
      data-testid="map-menu"
      style={{ left: menu.x, top: menu.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="maps-menu-coords">{formatDecimal(menu.p)}</span>
      <button type="button" role="menuitem" onClick={act(() => measureFrom(menu.p))}>
        <Ruler size={16} aria-hidden /> {t('mapTools.menu.measureFrom')}
      </button>
      {tool === 'measure' && points.length > 0 && (
        <button type="button" role="menuitem" onClick={act(() => setPoints((l) => [...l, menu.p]))}>
          <Plus size={16} aria-hidden /> {t('mapTools.menu.addPoint')}
        </button>
      )}
      {(fix || (tool === 'target' && fromMode === 'point' && origin)) && (
        <button type="button" role="menuitem" onClick={act(() => directionTo(menu.p))}>
          <Crosshair size={16} aria-hidden /> {tool === 'target' && fromMode === 'point' && origin ? t('mapTools.menu.directionToFromOrigin') : t('mapTools.menu.directionTo')}
        </button>
      )}
      {(fix || (tool === 'car' && fromMode === 'point' && origin)) && (
        <button type="button" role="menuitem" onClick={act(() => directionTo(menu.p, 'car'))}>
          <Car size={16} aria-hidden /> {t('mapTools.menu.carTo')}
        </button>
      )}
      <button type="button" role="menuitem" onClick={act(() => directionFrom(menu.p))}>
        <MapPin size={16} aria-hidden /> {t('mapTools.menu.directionFrom')}
      </button>
      <button type="button" role="menuitem" onClick={act(() => void navigator.clipboard?.writeText(formatDecimal(menu.p)).catch(() => undefined))}>
        <Copy size={16} aria-hidden /> {t('mapTools.menu.copy')}
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={act(() => navigate('/orientation/waypoints/new', { state: { lat: menu.p.lat, lon: menu.p.lon, alt: null } satisfies NewWaypointDraft }))}
      >
        <MapPinPlus size={16} aria-hidden /> {t('mapTools.saveWaypoint')}
      </button>
    </div>
  );

  return {
    tool,
    onMapClick,
    // El menú se abre hacia donde hay lugar (unos 240 × 280 px).
    onContextMenu: (p: LatLon, x: number, y: number, width: number, height: number) =>
      setMenu({ p, x: x + 240 > width ? Math.max(4, x - 240) : x, y: y + 280 > height ? Math.max(4, y - 280) : y }),
    closeMenu: () => setMenu(null),
    measure: measureLine,
    target: targetLine,
    car: carLine,
    // Manejando, tocar una ruta gris sin querer tampoco la cambia.
    // Tocar una gris hace pasar la ruta por ese tramo (spliceRoute); si no hay camino, se elige la ruta entera.
    onCarPick: (i: number, at: LatLon) => {
      const base = carChosen, other = shownRoutes[i];
      if (drove || !base || !other) return;
      // i cuenta lo dibujado: con una ruta armada, la 0 es ella y las calculadas van corridas en uno.
      const calc = custom ? i - 1 : i;
      setBusy(true);
      void spliceCarRoute(base, other, at, margin).then((r) => {
        setBusy(false);
        const joined = r.routes[0];
        if (joined) return setCustom(joined);
        // Tocado donde la gris pasa por debajo de la elegida: nada cambia.
        if (r.error === 'shared') return;
        setCustom(null);
        setActive(calc);
      });
    },
    toolbar,
    panel,
    floating,
    /** Herramienta «En auto» con ese destino (desde «Ir en auto» de Cercanos). */
    carTo: (p: LatLon, name: string) => (directionTo(p, 'car'), setTargetName(name)),
    /** Herramienta «En auto» sin destino, para elegirlo (al empezar a grabar en vehículo «con ruta»). */
    openCar: () => setTool('car'),
    overlay,
    driveBar: drive?.bar ?? null,
    menu: menuNode,
  };
}
