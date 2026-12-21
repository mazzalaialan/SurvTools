import { CRIME_OPACITY } from './crime';
import { circleBounds } from './tiles';
import { useEffect, useMemo, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { TRACK_PALETTE } from './trackSelect';
import { useTimelineCursor, type TimelineCursor, type TimelineMode } from '@/modules/tracks/timelineStore';
import 'maplibre-gl/dist/maplibre-gl.css';
import { angleDiff } from '@/core/sensors/heading';
import { bearingDeg, distanceMeters, type LatLon } from '@/core/geo/geo';
import { segLen } from './routing/graph';
import { routeBearing } from './routing/search';
import { useEffectiveTheme } from '@/core/settings/theme';
import { setupProtocols } from './protocols';
import { buildStyle, MAX_PITCH_3D, PITCH_3D, slopeTiles, TERRAIN, themeColors, type MapColors, type MapLayersOn } from './style';

export interface MapPoint {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Color del punto según el tema (p. ej. policía en azul, bomberos en rojo); sin esto, el de acento. */
  tone?: 'info' | 'danger' | 'ok' | 'warn';
}

export interface MapCircle {
  id: string;
  name: string;
  lat: number;
  lon: number;
  radiusKm: number;
}

export interface ViewState {
  lat: number;
  lon: number;
  zoom: number;
}

interface Props {
  initial: ViewState;
  /** Encuadre inicial [oeste, sur, este, norte]: si está, manda sobre el centro y el zoom de `initial`. */
  initialBounds?: [number, number, number, number];
  layers: MapLayersOn;
  showMine: boolean;
  waypoints: MapPoint[];
  routes: { id: string; name: string; points: [number, number][] }[];
  /** Tracks importados (GPX): recorrido y sus puntos, aparte de lo propio. */
  tracks: MapTrack[];
  showTracks: boolean;
  here: { lat: number; lon: number; accuracy: number; speed?: number | null } | null;
  zones: MapCircle[];
  preview: MapCircle | null;
  /** Lugar elegido en el buscador (pendiente 20): una marca con su nombre. */
  found?: { lat: number; lon: number; name: string } | null;
  /** Contorno de la región (sin conexión y fuera de las zonas, al menos se ve dónde estás). */
  outline: FeatureCollection | null;
  /** Ecorregiones (capa opcional): un polígono por ecorregión con su color y nombre. */
  ecoregions?: FeatureCollection | string | null;
  /** Geología (capa opcional): unidades de SEGEMAR pintadas por edad. */
  geology?: FeatureCollection | string | null;
  /** Cambia cuando se importa o borra un mapa: se vuelven a pedir las teselas. */
  tilesVersion?: number;
  /** Cambia `key` para mover la vista. */
  flyTo: (ViewState & { key: number }) | null;
  /** Vista que sigue tu posición (y gira con el rumbo, si hay) o libre. */
  follow?: boolean;
  /** Rumbo geográfico hacia donde mirás, para girar el mapa al seguirte. */
  heading?: number | null;
  /**
   * Seguimiento en auto (como el GPS de un auto): con `follow`, el mapa gira según hacia dónde avanzás (el rumbo sale de las lecturas del GPS,
   * no de la brújula, que en un soporte del auto apunta a cualquier lado), se inclina y te deja en el tercio de abajo para ver lo que viene.
   */
  drive?: boolean;
  /** Moviste el mapa con la mano: se deja de seguir. */
  onFollowBreak?: () => void;
  /** Parte ya recorrida del track que se está siguiendo, en [lon, lat]. */
  done?: [number, number][] | null;
  /** Recorrido que se está grabando, en tramos de [lon, lat]. */
  recorded?: [number, number][][] | null;
  /** Rectas de los cortes (pantalla apagada) de lo grabado y de los tracks a la vista, en [lon, lat]: van en otro color y punteadas. */
  gapLines?: [number, number][][];
  onMove: (view: ViewState) => void;
  onWaypoint: (id: string) => void;
  /** Herramienta activa: el toque en el mapa marca un punto (y no abre waypoints). */
  tool?: 'measure' | 'target' | 'car' | null;
  /** Puntos de la medición, en [lon, lat]. */
  measure?: [number, number][];
  /** Línea desde el origen hasta el punto marcado, en [lon, lat]. */
  target?: { from: [number, number]; to: [number, number] | null } | null;
  /** Cómo llegar en auto: los dos extremos y las rutas calculadas, en [lon, lat]; `active` es la elegida (las otras van en gris). */
  car?: { from: [number, number] | null; to: [number, number] | null; routes: [number, number][][]; active: number; cams?: { lat: number; lon: number; speed: number }[]; lights?: { lat: number; lon: number }[] } | null;
  /** Se tocó una ruta en auto alternativa (su índice en `car.routes`). */
  onCarPick?: (i: number, at: LatLon) => void;
  onMapClick?: (p: { lat: number; lon: number }) => void;
  /** Toque en el mapa sin herramienta activa (por ejemplo para ver la ecorregión de ese punto). */
  onPick?: (p: { lat: number; lon: number }) => void;
  /** Clic derecho (o mantener apretado): menú con las herramientas en ese punto (x, y dentro del mapa). */
  onContextMenu?: (p: { lat: number; lon: number }, x: number, y: number, width: number, height: number) => void;
  /** Se movió el mapa: se cierra el menú. */
  onMoveStart?: () => void;
  /**
   * Tramos de pesca (ver modules/fishing): cada feature con `id`, `color`, `dash` («solid», «dash», «dashdot» o «dot») y,
   * opcional, `label` (p. ej. cuántas especies). Los lagos van como polígono. Los puntos con `water` son el nombre del río o lago.
   */
  fishing?: FeatureCollection | null;
  /** Toque sobre uno o más tramos de pesca (todos los que hay a 22 px del dedo); si no hay ninguno, va a `onPick`. */
  onFishingPick?: (ids: string[]) => void;
  /**
   * Senderos conocidos (capa opcional, ver trails.ts). Va aparte de `data()`: son varios MB y no se vuelven a mandar al mapa cada vez
   * que cambia otra cosa (un waypoint, la posición).
   */
  trails?: FeatureCollection | null;
  /** Toque sobre un sendero (el más cercano a 16 px del dedo); si no hay ninguno, va a `onPick`. */
  onTrailPick?: (props: Record<string, unknown>) => void;
  /** Delitos por hexágono (capa opcional, ver crime.ts): ya armados para el grupo elegido. */
  crime?: FeatureCollection | null;
  /** Toque sobre un hexágono de delitos; si no hay ninguno, va a `onPick`. */
  onCrimePick?: (props: Record<string, unknown>) => void;
  /** Barrios populares (capa opcional, ver popular.ts). */
  popular?: FeatureCollection | null;
  /** Toque dentro de un barrio popular; si no hay ninguno, sigue con los delitos y `onPick`. */
  onPopularPick?: (props: Record<string, unknown>) => void;
  /** Zonas restringidas para drones (capa opcional, ver airspace.ts): círculos de aeródromos y helipuertos y áreas protegidas. */
  restricted?: FeatureCollection | null;
  /** Toque dentro de una zona restringida (la de más arriba); si no hay ninguna, sigue con barrios, delitos y `onPick`. */
  onRestrictedPick?: (props: Record<string, unknown>, at: { lat: number; lon: number }) => void;
  /** Farmacias de turno ahora y de 24 horas (capa opcional, ver `dutyLayer` en pharmacyDuty.ts). */
  pharmacies?: FeatureCollection | null;
  /** Toque sobre una farmacia (la más cercana a 16 px del dedo); va antes que senderos, barrios y delitos. */
  onPharmacyPick?: (props: Record<string, unknown>) => void;
  /** Compañeros del modo grupo (ver group/mates.ts): puntos con `origin`, `color`, `initials`, `label`, `stale` y `acc0`, y sus rastros. */
  mates?: FeatureCollection | null;
  /** Toque sobre un compañero (el más cercano a 16 px del dedo): va antes que todo lo demás. */
  onMatePick?: (origin: string) => void;
}

export interface MapTrack {
  id: string;
  name: string;
  /** Posición en la lista de los que se ven (da el color cuando hay varios a la vez). */
  index?: number;
  /** Segmentos en [lon, lat]. */
  lines: [number, number][][];
  points: { name: string; lon: number; lat: number }[];
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Vista desde atrás de la línea de tiempo: inclinación, zoom mínimo y qué parte del alto queda arriba de la marca (para ver lo que viene). */
const CHASE_PITCH = 60;
/** Seguimiento en auto: inclinación, acercamiento y cuánto hay que avanzar para tomar el rumbo nuevo. */
const DRIVE_PITCH = 55;
const DRIVE_ZOOM = 17;
const DRIVE_MIN_STEP_M = 8;
/** Manejando: por debajo de esta velocidad (m/s) se está parado y la cámara no se mueve; cambios de rumbo menores a DRIVE_TURN_DEG no giran el mapa. */
const DRIVE_STOPPED_MS = 1;
const DRIVE_TURN_DEG = 6;
/** Hasta cuántos metros de la ruta se toma el rumbo de la calle en vez del GPS. */
const DRIVE_ON_ROUTE_M = 30;
const CHASE_ZOOM = 16.5;
const CHASE_LOW = 0.35;
/** Panorámica: inclinación y cuántos grados por segundo gira la cámara en la vuelta lenta (una vuelta en 2 minutos). */
const PANO_PITCH = 55;
const ORBIT_DEG_S = 3;

/** La marca de la línea de tiempo y lo recorrido hasta ahí (ver tracks/timeline.ts). */
function timelineData(c: TimelineCursor | null): Record<'timeline-played' | 'timeline-cursor', FeatureCollection> {
  return {
    'timeline-played': c?.played.length ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: c.played } }] } : EMPTY,
    'timeline-cursor': c ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c.at } }] } : EMPTY,
  };
}

/** Círculo geodésico aproximado (64 lados) para dibujar una zona. */
export function circlePolygon(lat: number, lon: number, radiusKm: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI;
    out.push([lon + (radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180))) * Math.sin(a), lat + (radiusKm / 111.32) * Math.cos(a)]);
  }
  return out;
}

/** El cuadrado que de verdad se baja (lado de 2 × el radio): es el rectángulo de teselas de `circleBounds`, no el círculo. */
export function squarePolygon(lat: number, lon: number, halfKm: number): [number, number][] {
  const b = circleBounds(lat, lon, halfKm);
  return [[b.west, b.north], [b.east, b.north], [b.east, b.south], [b.west, b.south], [b.west, b.north]];
}

const circlesGeo = (circles: MapCircle[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features: circles.map((c) => ({ type: 'Feature', properties: { id: c.id, name: c.name }, geometry: { type: 'Polygon', coordinates: [squarePolygon(c.lat, c.lon, c.radiusKm)] } })),
});

function data(p: Props) {
  return {
    'mine-waypoints': {
      type: 'FeatureCollection',
      features: p.waypoints.map((w) => ({ type: 'Feature', properties: { id: w.id, name: w.name, tone: w.tone ?? '' }, geometry: { type: 'Point', coordinates: [w.lon, w.lat] } })),
    } as FeatureCollection,
    'mine-routes': {
      type: 'FeatureCollection',
      features: p.routes.filter((r) => r.points.length > 1).map((r) => ({ type: 'Feature', properties: { id: r.id, name: r.name }, geometry: { type: 'LineString', coordinates: r.points } })),
    } as FeatureCollection,
    'track-lines': {
      type: 'FeatureCollection',
      features: p.tracks.map((t) => ({ type: 'Feature', properties: { id: t.id, name: t.name, i: t.index ?? 0 }, geometry: { type: 'MultiLineString', coordinates: t.lines } })),
    } as FeatureCollection,
    'track-points': {
      type: 'FeatureCollection',
      features: p.tracks.flatMap((t) => t.points.map((w) => ({ type: 'Feature', properties: { track: t.id, name: w.name }, geometry: { type: 'Point', coordinates: [w.lon, w.lat] } }))),
    } as FeatureCollection,
    'track-done': (p.done && p.done.length > 1
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: p.done } }] }
      : EMPTY) as FeatureCollection,
    'track-rec': (p.recorded?.some((s) => s.length > 1)
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: p.recorded.filter((s) => s.length > 1) } }] }
      : EMPTY) as FeatureCollection,
    ...timelineData(useTimelineCursor.getState().cursor),
    'track-gaps': (p.gapLines?.length
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: p.gapLines } }] }
      : EMPTY) as FeatureCollection,
    here: (p.here
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { accuracy: p.here.accuracy }, geometry: { type: 'Point', coordinates: [p.here.lon, p.here.lat] } }] }
      : EMPTY) as FeatureCollection,
    zones: circlesGeo(p.zones),
    preview: circlesGeo(p.preview ? [p.preview] : []),
    found: (p.found
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: p.found.name }, geometry: { type: 'Point', coordinates: [p.found.lon, p.found.lat] } }] }
      : EMPTY) as FeatureCollection,
    outline: p.outline ?? EMPTY,
    ecoregions: p.ecoregions ?? EMPTY,
    geology: p.geology ?? EMPTY,
    fishing: p.fishing ?? EMPTY,
    mates: p.mates ?? EMPTY,
    'measure-line': (p.measure && p.measure.length > 1
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: p.measure } }] }
      : EMPTY) as FeatureCollection,
    'measure-points': {
      type: 'FeatureCollection',
      features: (p.measure ?? []).map((c, i) => ({ type: 'Feature', properties: { n: String(i + 1) }, geometry: { type: 'Point', coordinates: c } })),
    } as FeatureCollection,
    'target-line': (p.target
      ? {
          type: 'FeatureCollection',
          features: [
            ...(p.target.to
              ? [
                  { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [p.target.from, p.target.to] } },
                  { type: 'Feature', properties: { end: 'to' }, geometry: { type: 'Point', coordinates: p.target.to } },
                ]
              : []),
            { type: 'Feature', properties: { end: 'from' }, geometry: { type: 'Point', coordinates: p.target.from } },
          ],
        }
      : EMPTY) as FeatureCollection,
    'car-line': {
      type: 'FeatureCollection',
      features: [
        // Las alternativas primero (quedan debajo) y la elegida al final.
        ...(p.car?.routes ?? [])
          .map((line, i) => ({ type: 'Feature', properties: { i, active: i === p.car!.active }, geometry: { type: 'LineString', coordinates: line } }))
          .sort((a, b) => Number(a.properties.active) - Number(b.properties.active)),
        ...(['from', 'to'] as const).flatMap((end) => (p.car?.[end] ? [{ type: 'Feature', properties: { end }, geometry: { type: 'Point', coordinates: p.car[end] } }] : [])),
      ],
    } as FeatureCollection,
    'car-marks': {
      type: 'FeatureCollection',
      features: [
        ...(p.car?.lights ?? []).map((l) => ({ type: 'Feature', properties: { k: 'car-light' }, geometry: { type: 'Point', coordinates: [l.lon, l.lat] } })),
        ...(p.car?.cams ?? []).map((c) => ({ type: 'Feature', properties: { k: c.speed ? `car-max-${c.speed}` : 'car-cam' }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } })),
      ],
    } as FeatureCollection,
  };
}

/**
 * Capas de áreas (ecorregiones y geología): se agregan recién cuando se prende cada una (con sus fuentes de datos), no al crear el mapa:
 * el mapa de seguimiento y el 3D, que corren sin placa de video en las pruebas y en teléfonos modestos, no cargan capas que no se usan.
 */
/** Capas de los senderos: se agregan al prenderla, encima del mapa base y debajo de lo propio (waypoints, rutas, tracks). */
export const TRAIL_LAYERS = ['trail-casing', 'trail-lines', 'trail-names'];
function ensureTrailLayers(map: MlMap, c: MapColors, p: Props) {
  if (!p.layers.trails || !p.trails || map.getLayer('trail-lines')) return;
  if (!map.getSource('trails')) map.addSource('trails', { type: 'geojson', data: p.trails, tolerance: 0.5 });
  const before = map.getLayer('mine-routes') ? 'mine-routes' : undefined;
  const width: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 8, 1.2, 12, 2.2, 15, 3.5];
  // Oficial (operador público en OSM): acento; ruta señalizada: aviso; sendero suelto: texto atenuado y punteado. El trazo además
  // distingue (tema rojo, daltonismo): continuo, continuo y punteado.
  const color: ExpressionSpecification = ['match', ['get', 'k'], 'official', c.accent, 'route', c.warn, c.muted];
  map.addLayer({ id: 'trail-casing', type: 'line', source: 'trails', minzoom: 8, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.bg, 'line-width': ['+', width, 2], 'line-opacity': 0.7 } }, before);
  map.addLayer({
    id: 'trail-lines',
    type: 'line',
    source: 'trails',
    minzoom: 8,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, 'line-dasharray': ['match', ['get', 'k'], 'path', ['literal', [1.5, 1.2]], ['literal', [1, 0]]] as unknown as number[] },
  }, before);
  map.addLayer({
    id: 'trail-names',
    type: 'symbol',
    source: 'trails',
    minzoom: 12,
    filter: ['has', 'n'],
    layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Italic'], 'text-size': 11.5, 'text-max-angle': 30 },
    paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2 },
  }, before);
}

/**
 * Delitos por hexágono: un solo tono (el de aviso, no rojo «peligro») más opaco cuanto más arriba del promedio de la Ciudad, debajo de
 * calles, edificios y nombres para que el mapa se siga leyendo. Solo llegan los puntos calientes (ver CRIME_MIN_LEVEL en crime.ts).
 */
export const CRIME_LAYERS = ['crime-fill', 'crime-line'];
function ensureCrimeLayers(map: MlMap, c: MapColors, p: Props) {
  if (!p.layers.crime || !p.crime || map.getLayer('crime-fill')) return;
  if (!map.getSource('crime')) map.addSource('crime', { type: 'geojson', data: p.crime });
  const before = map.getLayer('building') ? 'building' : undefined;
  const opacity = ['match', ['get', 'level'], ...CRIME_OPACITY.slice(0, -1).flatMap((o, i) => [i, o]), CRIME_OPACITY[CRIME_OPACITY.length - 1]] as unknown as ExpressionSpecification;
  map.addLayer({ id: 'crime-fill', type: 'fill', source: 'crime', minzoom: 9, paint: { 'fill-color': c.warn, 'fill-opacity': opacity } }, before);
  map.addLayer({ id: 'crime-line', type: 'line', source: 'crime', minzoom: 10, paint: { 'line-color': c.warn, 'line-width': ['match', ['get', 'level'], 5, 1.6, 1], 'line-opacity': 0.9 } }, before);
}

/**
 * Barrios populares: borde punteado y relleno en rojo (el color de peligro del tema; pedido del dueño, 2026-12-07),
 * con el nombre de cerca. Va encima de los delitos para que se vea el contorno dentro de una zona pintada.
 */
export const POPULAR_LAYERS = ['popular-fill', 'popular-line', 'popular-names'];
function ensurePopularLayers(map: MlMap, c: MapColors, p: Props) {
  if (!p.layers.popular || !p.popular || map.getLayer('popular-fill')) return;
  if (!map.getSource('popular')) map.addSource('popular', { type: 'geojson', data: p.popular, tolerance: 0.5 });
  const before = map.getLayer('building') ? 'building' : undefined;
  map.addLayer({ id: 'popular-fill', type: 'fill', source: 'popular', minzoom: 9, paint: { 'fill-color': c.danger, 'fill-opacity': 0.25 } }, before);
  map.addLayer({ id: 'popular-line', type: 'line', source: 'popular', minzoom: 9, paint: { 'line-color': c.danger, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.6, 15, 2.8], 'line-dasharray': [2, 1] } }, before);
  map.addLayer({
    id: 'popular-names',
    type: 'symbol',
    source: 'popular',
    minzoom: 13,
    filter: ['has', 'n'],
    layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Italic'], 'text-size': 11.5, 'text-max-width': 8 },
    paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2 },
  });
}

/**
 * Zonas restringidas (drones): relleno suave y borde, rojo donde está prohibido y amarillo (el color de aviso del tema) donde hay que
 * consultar o hay límite de altura. Se suma a las demás capas, debajo de los edificios.
 */
export const RESTRICTED_LAYERS = ['restricted-fill', 'restricted-line'];
function ensureRestrictedLayers(map: MlMap, c: MapColors, p: Props) {
  if (!p.layers.restricted || !p.restricted || map.getLayer('restricted-fill')) return;
  if (!map.getSource('restricted')) map.addSource('restricted', { type: 'geojson', data: p.restricted, tolerance: 0.5 });
  const before = map.getLayer('building') ? 'building' : undefined;
  const color = ['match', ['get', 'level'], 'red', c.danger, c.warn] as unknown as string;
  map.addLayer({ id: 'restricted-fill', type: 'fill', source: 'restricted', paint: { 'fill-color': color, 'fill-opacity': 0.18 } }, before);
  map.addLayer({ id: 'restricted-line', type: 'line', source: 'restricted', paint: { 'line-color': color, 'line-width': 1.4, 'line-opacity': 0.85 } }, before);
}

/**
 * Farmacias de turno: círculo verde con una cruz (de turno ahora) o azul (abiertas las 24 horas), con el nombre de cerca. Va arriba
 * de todo (son puntos chicos que no tapan nada) y se ve desde lejos: son pocas, una o dos por localidad.
 */
/** Cruz blanca de 20×20 px (a 2×: 10 px en pantalla), de trazo grueso. */
function crossImage(): { width: number; height: number; data: Uint8Array } {
  const size = 20;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const inBar = (a: number, b: number) => a >= 3 && a < 17 && b >= 7 && b < 13;
      if (inBar(x, y) || inBar(y, x)) data.fill(255, (y * size + x) * 4, (y * size + x) * 4 + 4);
    }
  return { width: size, height: size, data };
}
/** Tu posición al manejar: un auto visto desde arriba, con la trompa hacia arriba (el mapa gira con el rumbo, así que apunta hacia donde vas). */
/** Íconos de los compañeros que van en auto, avión, barco, tren o subte (los trazos de Lucide, ISC): blancos, dentro de su punto de color. */
const MODE_PATHS: Record<string, string[]> = {
  'mate-mode-1': [
    'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2',
    'M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
    'M9 17h6',
    'M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  ],
  'mate-mode-2': ['M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z'],
  'mate-mode-3': [
    'M12 2v2',
    'M12 9.189V13',
    'M19 12V6a2 2 0 00-2-2H7a2 2 0 00-2 2v6',
    'M19.38 19A11.6 11.6 0 0021 13l-8.188-3.639a2 2 0 00-1.624 0L3 13.001a11.6 11.6 0 002.81 7.76',
    'M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1',
  ],
  // Tren y subte (TrainFront y TrainFrontTunnel de Lucide).
  'mate-mode-4': ['M8 3.1V7a4 4 0 0 0 8 0V3.1', 'm9 15-1-1', 'm15 15 1-1', 'M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z', 'm8 19-2 3', 'm16 19 2 3'],
  'mate-mode-5': ['M2 22V12a10 10 0 1 1 20 0v10', 'M15 6.8v1.4a3 2.8 0 1 1-6 0V6.8', 'M10 15h.01', 'M14 15h.01', 'M10 19a4 4 0 0 1-4-4v-3a6 6 0 1 1 12 0v3a4 4 0 0 1-4 4Z', 'm9 19-2 3', 'm15 19 2 3'],
};
function modeImage(paths: string[], color: string): ImageData | null {
  const size = 28, cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  if (!g || typeof Path2D === 'undefined') return null;
  g.scale(size / 24, size / 24);
  g.strokeStyle = color;
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const d of paths) g.stroke(new Path2D(d));
  return g.getImageData(0, 0, size, size);
}

function carImage(fill: string, stroke: string): ImageData | null {
  const w = 56, h = 84, cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.lineWidth = 4;
  g.strokeStyle = stroke;
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(4, 4, w - 8, h - 8, [20, 20, 12, 12]);
  g.fill();
  g.stroke();
  // Parabrisas y luneta, para que se note de qué lado está la trompa.
  g.fillStyle = stroke;
  g.beginPath();
  g.roundRect(11, 22, w - 22, 16, [8, 8, 2, 2]);
  g.fill();
  g.globalAlpha = 0.6;
  g.fillRect(12, h - 24, w - 24, 9);
  return g.getImageData(0, 0, w, h);
}
/** Carteles de la ruta en auto, como en el recuadro (LaneArrows: CamSign y LightSign): máxima (círculo blanco con borde rojo; el número va
 * como texto), radar sin máxima (con una cámara) y semáforo. 22 px en pantalla; colores fijos, como las señales de verdad. */
function markImages(max?: number): Record<string, ImageData | null> {
  const make = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d');
    if (!g) return null;
    draw(g);
    return g.getImageData(0, 0, w, h);
  };
  const plate = (g: CanvasRenderingContext2D) => {
    g.fillStyle = '#fff';
    g.strokeStyle = '#d32f2f';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(22, 22, 18, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  };
  if (max)
    return {
      [`car-max-${max}`]: make(44, 44, (g) => {
        plate(g);
        g.fillStyle = '#111';
        g.font = `bold ${max >= 100 ? 15 : 19}px sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(max), 22, 23);
      }),
    };
  return {
    'car-cam': make(44, 44, (g) => {
      plate(g);
      g.fillStyle = '#111';
      g.beginPath();
      g.roundRect(12, 16, 16, 12, 2);
      g.moveTo(28, 20);
      g.lineTo(33, 17);
      g.lineTo(33, 27);
      g.lineTo(28, 24);
      g.fill();
    }),
    'car-light': make(26, 50, (g) => {
      g.fillStyle = '#111';
      g.strokeStyle = '#fff';
      g.lineWidth = 2.5;
      g.beginPath();
      g.roundRect(2, 2, 22, 46, 7);
      g.fill();
      g.stroke();
      ['#e53935', '#fdd835', '#43a047'].forEach((col, i) => {
        g.fillStyle = col;
        g.beginPath();
        g.arc(13, 11 + i * 14, 5, 0, Math.PI * 2);
        g.fill();
      });
    }),
  };
}
const driving = (p: Props) => !!(p.drive && p.follow);
export const PHARMACY_LAYERS = ['pharmacy-points', 'pharmacy-cross', 'pharmacy-names'];
function ensurePharmacyLayers(map: MlMap, c: MapColors, p: Props) {
  if (!p.layers.pharmacies || !p.pharmacies || map.getLayer('pharmacy-points')) return;
  if (!map.getSource('pharmacies')) map.addSource('pharmacies', { type: 'geojson', data: p.pharmacies });
  map.addLayer({
    id: 'pharmacy-points',
    type: 'circle',
    source: 'pharmacies',
    paint: {
      'circle-color': ['case', ['get', 'allDay'], c.info, c.ok],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4, 12, 7, 16, 10],
      'circle-stroke-color': c.surface,
      'circle-stroke-width': 1.5,
    },
  });
  // La cruz es una imagen y no una letra: se ve aunque no estén bajadas las letras del mapa (sin conexión).
  if (!map.hasImage('pharmacy-cross')) map.addImage('pharmacy-cross', crossImage(), { pixelRatio: 2 });
  map.addLayer({
    id: 'pharmacy-cross',
    type: 'symbol',
    source: 'pharmacies',
    minzoom: 10,
    layout: { 'icon-image': 'pharmacy-cross', 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true },
  });
  map.addLayer({
    id: 'pharmacy-names',
    type: 'symbol',
    source: 'pharmacies',
    minzoom: 13,
    layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-max-width': 9, 'text-offset': [0, 1.2], 'text-anchor': 'top' },
    paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2 },
  });
}

function ensureAreaLayers(map: MlMap, c: MapColors, p: Props) {
  ensureTrailLayers(map, c, p);
  ensureCrimeLayers(map, c, p);
  ensurePopularLayers(map, c, p);
  ensureRestrictedLayers(map, c, p);
  ensurePharmacyLayers(map, c, p);
  const d = data(p);
  if (p.layers.ecoregions && !map.getLayer('ecoregion-fill')) {
    // Las capas de áreas no necesitan más detalle que ~1 km (zoom 10) ni teselas finas: menos trabajo para el proceso del mapa.
    if (!map.getSource('ecoregions')) map.addSource('ecoregions', { type: 'geojson', data: d.ecoregions, maxzoom: 10, tolerance: 1 });
    // Ecorregiones: relleno suave con el color de cada una, borde fino y el nombre (debajo de caminos y rótulos del mapa base).
    map.addLayer({ id: 'ecoregion-fill', type: 'fill', source: 'ecoregions', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.3 } }, 'landcover-wood');
    map.addLayer({ id: 'ecoregion-line', type: 'line', source: 'ecoregions', paint: { 'line-color': ['get', 'color'], 'line-width': 1.2, 'line-opacity': 0.8 } }, 'landcover-wood');
    map.addLayer({
      id: 'ecoregion-names',
      type: 'symbol',
      source: 'ecoregions',
      minzoom: 4,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Italic'], 'text-size': 12, 'symbol-placement': 'point', 'text-max-width': 8 },
      paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2, 'text-opacity': 0.85 },
    });
  }
  if (p.layers.geology && !map.getLayer('geology-fill')) {
    if (!map.getSource('geology')) map.addSource('geology', { type: 'geojson', data: d.geology, maxzoom: 10, tolerance: 1 });
    // Geología: relleno por edad de la roca y borde fino (en el mismo lugar que las ecorregiones: nunca se prenden las dos a la vez).
    map.addLayer({ id: 'geology-fill', type: 'fill', source: 'geology', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.5 } }, 'landcover-wood');
    map.addLayer({ id: 'geology-line', type: 'line', source: 'geology', paint: { 'line-color': '#5d4037', 'line-width': 0.6, 'line-opacity': 0.5 } }, 'landcover-wood');
  }
}

/** Trazos de los tramos de pesca: el color no alcanza solo (tema rojo, daltonismo), así que cada pez lleva además su trazo. */
const FISHING_DASH: Record<string, number[] | null> = { solid: null, dash: [2.4, 1.4], dashdot: [3, 1.2, 0.6, 1.2], dot: [0.4, 1.4] };
export const FISHING_LAYERS = ['fishing-fill', ...Object.keys(FISHING_DASH).map((d) => `fishing-line-${d}`)];

function addFishingLayers(map: MlMap, c: MapColors) {
  const width: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 3, 2.2, 6, 3, 12, 5, 16, 8];
  const casing: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 3, 3.5, 6, 5.5, 12, 9, 16, 13];
  map.addLayer({ id: 'fishing-fill', type: 'fill', source: 'fishing', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.28, 'fill-outline-color': ['get', 'color'] } });
  // Borde claro debajo de la línea, para que se lea sobre el agua y el relieve.
  map.addLayer({ id: 'fishing-casing', type: 'line', source: 'fishing', filter: ['!', ['has', 'nameLine']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.bg, 'line-width': casing, 'line-opacity': 0.9, 'line-offset': ['coalesce', ['get', 'offset'], 0] } });
  for (const [dash, pattern] of Object.entries(FISHING_DASH)) {
    map.addLayer({
      id: `fishing-line-${dash}`,
      type: 'line',
      source: 'fishing',
      filter: ['all', ['!', ['has', 'nameLine']], ['==', ['coalesce', ['get', 'dash'], 'solid'], dash]],
      layout: { 'line-cap': dash === 'dot' ? 'round' : 'butt', 'line-join': 'round' },
      // `offset` (px): cuando varios peces comparten un tramo, cada uno va corrido a un costado y se ven todos.
      paint: { 'line-color': ['get', 'color'], 'line-width': width, 'line-offset': ['coalesce', ['get', 'offset'], 0], ...(pattern ? { 'line-dasharray': pattern } : {}) },
    });
  }
  // Nombre del río o lago (ver nameFeatures en modules/fishing/FishingMapPage.tsx): en los ríos, sobre el cauce; en los lagos, en el centro.
  const nameLayout: maplibregl.SymbolLayerSpecification['layout'] = { 'text-field': ['get', 'water'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 8, 12, 12, 14] };
  const namePaint = { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2 };
  // Sobre el cauce, siguiendo sus curvas: los ríos patagónicos zigzaguean y con menos giro permitido el mapa descarta casi todos los
  // nombres (probado: con 70° no sale ninguno y con 120° la mitad). De lejos (zoom < 9) igual no entran: aparecen al acercarse.
  const along: maplibregl.SymbolLayerSpecification['layout'] = { 'symbol-placement': 'line', 'symbol-spacing': 250, 'text-max-angle': 180, 'text-keep-upright': true };
  map.addLayer({ id: 'fishing-name-line', type: 'symbol', source: 'fishing', minzoom: 5, filter: ['==', ['get', 'nameLine'], 'on'], layout: { ...nameLayout, ...along }, paint: namePaint });
  map.addLayer({
    id: 'fishing-name',
    type: 'symbol',
    source: 'fishing',
    minzoom: 6,
    filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'water']],
    layout: { ...nameLayout, 'text-max-width': 9 },
    paint: namePaint,
  } );
  map.addLayer({
    id: 'fishing-label',
    type: 'symbol',
    source: 'fishing',
    filter: ['has', 'label'],
    layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'symbol-placement': 'line-center', 'text-allow-overlap': false },
    paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2.5 },
  });
}

/** Capas propias encima del estilo base; se vuelven a agregar cada vez que cambia el estilo (tema). */
function addOverlays(map: MlMap, c: MapColors, p: Props) {
  const d = data(p);
  // Los tramos de pesca con menos simplificación: de lejos, los ríos chicos patagónicos desaparecían.
  for (const [id, fc] of Object.entries(d)) if (id !== 'ecoregions' && id !== 'geology' && !map.getSource(id)) map.addSource(id, id === 'fishing' ? { type: 'geojson', data: fc, tolerance: 0.1 } : { type: 'geojson', data: fc });
  ensureAreaLayers(map, c, p);
  const mine = p.showMine ? 'visible' : 'none';
  // El contorno va debajo de todo lo dibujado del mapa, pero arriba del fondo.
  // Contorno de referencia (sin teselas): provincias de un color y países de otro, más marcados.
  map.addLayer(
    {
      id: 'outline',
      type: 'line',
      source: 'outline',
      paint: {
        'line-color': ['match', ['get', 'kind'], 'country', c.country, c.province],
        'line-width': ['match', ['get', 'kind'], 'country', 1.6, 0.8],
      },
    },
    'landcover-wood',
  );
  map.addLayer({ id: 'zones-fill', type: 'fill', source: 'zones', paint: { 'fill-color': c.info, 'fill-opacity': 0.07 } });
  map.addLayer({ id: 'zones', type: 'line', source: 'zones', paint: { 'line-color': c.info, 'line-width': 1.5, 'line-dasharray': [3, 2] } });
  addFishingLayers(map, c);
  map.addLayer({ id: 'preview-fill', type: 'fill', source: 'preview', paint: { 'fill-color': c.accent, 'fill-opacity': 0.12 } });
  map.addLayer({ id: 'preview-line', type: 'line', source: 'preview', paint: { 'line-color': c.accent, 'line-width': 2 } });
  // Tracks importados: en otro color, para no confundirlos con las rutas propias.
  const tracks = p.showTracks ? 'visible' : 'none';
  map.addLayer({ id: 'track-lines', type: 'line', source: 'track-lines', layout: { visibility: tracks, 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['%', ['to-number', ['get', 'i'], 0], TRACK_PALETTE.length], ...TRACK_PALETTE.slice(1).flatMap((color, k) => [k + 1, color]), c.info] as unknown as string, 'line-width': 3.5, 'line-opacity': 0.9 } });
  map.addLayer({ id: 'track-done', type: 'line', source: 'track-done', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.accent, 'line-width': 5 } });
  // Lo que vas grabando: en verde, encima del track que seguís.
  map.addLayer({
    id: 'track-rec',
    type: 'line',
    source: 'track-rec',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': c.ok, 'line-width': 4, 'line-opacity': 0.95 },
  });
  // Los cortes (pantalla apagada): una recta punteada en otro color, para distinguirla de lo medido.
  map.addLayer({
    id: 'track-gaps',
    type: 'line',
    source: 'track-gaps',
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: { 'line-color': c.warn, 'line-width': 4, 'line-dasharray': [1.5, 1.5], 'line-opacity': 0.95 },
  });
  map.addLayer({ id: 'track-points', type: 'circle', source: 'track-points', layout: { visibility: tracks }, paint: { 'circle-radius': 4.5, 'circle-color': c.info, 'circle-stroke-color': c.bg, 'circle-stroke-width': 1.5 } });
  map.addLayer({
    id: 'track-point-names',
    type: 'symbol',
    source: 'track-points',
    minzoom: 12,
    layout: { visibility: tracks, 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top' },
    paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2 },
  });
  map.addLayer({ id: 'mine-routes', type: 'line', source: 'mine-routes', layout: { visibility: mine, 'line-cap': 'round' }, paint: { 'line-color': c.accent, 'line-width': 3, 'line-opacity': 0.85 } });
  map.addLayer({
    id: 'mine-waypoints',
    type: 'circle',
    source: 'mine-waypoints',
    layout: { visibility: mine },
    paint: { 'circle-radius': 6, 'circle-color': ['match', ['get', 'tone'], 'info', c.info, 'danger', c.danger, 'ok', c.ok, 'warn', c.warn, c.accent], 'circle-stroke-color': c.bg, 'circle-stroke-width': 2 },
  });
  map.addLayer({
    id: 'mine-waypoint-names',
    type: 'symbol',
    source: 'mine-waypoints',
    layout: { visibility: mine, 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top' },
    paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2 },
  });
  // Compañeros del grupo: rastro, círculo de precisión (en metros: se escala con el zoom), punto con iniciales y «nombre · hace N min».
  const isPoint: FilterSpecification = ['==', ['geometry-type'], 'Point'];
  const mateColor: ExpressionSpecification = ['case', ['get', 'stale'], c.muted, ['get', 'color']];
  map.addLayer({ id: 'mate-trails', type: 'line', source: 'mates', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-opacity': 0.6 } });
  map.addLayer({
    id: 'mate-accuracy',
    type: 'circle',
    source: 'mates',
    filter: isPoint,
    paint: { 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 0, ['get', 'acc0'], 22, ['*', ['get', 'acc0'], 4194304]], 'circle-color': mateColor, 'circle-opacity': 0.12, 'circle-pitch-alignment': 'map' },
  });
  map.addLayer({ id: 'mate-points', type: 'circle', source: 'mates', filter: isPoint, paint: { 'circle-radius': 11, 'circle-color': mateColor, 'circle-stroke-color': c.bg, 'circle-stroke-width': 2, 'circle-pitch-alignment': 'viewport' } });
  for (const [id, paths] of Object.entries(MODE_PATHS)) {
    const img = modeImage(paths, c.bg);
    if (img) map[map.hasImage(id) ? 'updateImage' : 'addImage'](id, img, { pixelRatio: 2 });
  }
  map.addLayer({
    id: 'mate-modes',
    type: 'symbol',
    source: 'mates',
    filter: ['all', isPoint, ['>', ['get', 'mode'], 0]],
    layout: { 'icon-image': ['concat', 'mate-mode-', ['to-string', ['get', 'mode']]], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport' },
  });
  map.addLayer({
    id: 'mate-names',
    type: 'symbol',
    source: 'mates',
    // Las iniciales, si no va en auto, avión o barco (ahí va el ícono).
    filter: ['all', isPoint, ['==', ['get', 'mode'], 0]],
    layout: { 'text-field': ['get', 'initials'], 'text-font': ['Noto Sans Bold'], 'text-size': 10, 'text-allow-overlap': true, 'text-ignore-placement': true },
    paint: { 'text-color': c.bg },
  });
  map.addLayer({
    id: 'mate-labels',
    type: 'symbol',
    source: 'mates',
    filter: isPoint,
    layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-offset': [0, 1.3], 'text-anchor': 'top' },
    paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2 },
  });
  // Herramientas: medición (línea punteada con puntos numerados) y dirección a un punto.
  map.addLayer({ id: 'measure-line', type: 'line', source: 'measure-line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.warn, 'line-width': 3, 'line-dasharray': [2, 1.5] } });
  map.addLayer({
    id: 'measure-points',
    type: 'circle',
    source: 'measure-points',
    paint: { 'circle-radius': 6, 'circle-color': c.warn, 'circle-stroke-color': c.bg, 'circle-stroke-width': 2, 'circle-pitch-alignment': 'viewport' },
  });
  map.addLayer({
    id: 'measure-numbers',
    type: 'symbol',
    source: 'measure-points',
    layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-offset': [0, -1.3], 'text-allow-overlap': true },
    paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2 },
  });
  map.addLayer({ id: 'target-line', type: 'line', source: 'target-line', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': c.danger, 'line-width': 2.5, 'line-dasharray': [3, 2] } });
  map.addLayer({
    id: 'target-from',
    type: 'circle',
    source: 'target-line',
    filter: ['==', ['get', 'end'], 'from'],
    paint: { 'circle-radius': 6, 'circle-color': c.bg, 'circle-stroke-color': c.danger, 'circle-stroke-width': 3, 'circle-pitch-alignment': 'viewport' },
  });
  map.addLayer({
    id: 'target-point',
    type: 'circle',
    source: 'target-line',
    filter: ['==', ['get', 'end'], 'to'],
    paint: { 'circle-radius': 7, 'circle-color': c.danger, 'circle-stroke-color': c.bg, 'circle-stroke-width': 2, 'circle-pitch-alignment': 'viewport' },
  });
  // Cómo llegar en auto: línea llena sobre un borde del color del fondo, para que se lea sobre las calles.
  const isCarLine = ['==', ['get', 'active'], true] as ['==', ['get', string], boolean];
  map.addLayer({
    id: 'car-alt',
    type: 'line',
    source: 'car-line',
    filter: ['==', ['get', 'active'], false],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': c.muted, 'line-width': 5, 'line-opacity': 0.85 },
  });
  map.addLayer({ id: 'car-casing', type: 'line', source: 'car-line', filter: isCarLine, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.bg, 'line-width': 8 } });
  map.addLayer({ id: 'car-line', type: 'line', source: 'car-line', filter: isCarLine, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.carRoute, 'line-width': 6 } });
  map.addLayer({
    id: 'car-ends',
    type: 'circle',
    source: 'car-line',
    filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 7, 'circle-color': ['match', ['get', 'end'], 'from', c.bg, c.carRoute], 'circle-stroke-color': c.carRoute, 'circle-stroke-width': 3, 'circle-pitch-alignment': 'viewport' },
  });
  // Radares y semáforos de la ruta: los mismos carteles que el aviso en pantalla (la máxima, car-max-N, se dibuja al pedirla el mapa).
  for (const [id, img] of Object.entries(markImages())) if (img) map[map.hasImage(id) ? 'updateImage' : 'addImage'](id, img, { pixelRatio: 2 });
  map.addLayer({
    id: 'car-marks',
    type: 'symbol',
    source: 'car-marks',
    minzoom: 13,
    layout: {
      'icon-image': ['get', 'k'],
      // 30 px de alto el radar y 34 el semáforo: que se lean de un vistazo, sin tapar la calle.
      'icon-size': 1.4,
      'icon-allow-overlap': true,
      'icon-pitch-alignment': 'viewport',
    },
  });
  // Lo elegido en el buscador: anillo y nombre, en el color de acento.
  map.addLayer({
    id: 'found',
    type: 'circle',
    source: 'found',
    paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': c.accent, 'circle-stroke-width': 3, 'circle-pitch-alignment': 'viewport' },
  });
  map.addLayer({
    id: 'found-name',
    type: 'symbol',
    source: 'found',
    layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top' },
    paint: { 'text-color': c.text, 'text-halo-color': c.surface, 'text-halo-width': 2 },
  });
  // Mirando a la pantalla: en 3D no se aplasta con la inclinación.
  map.addLayer({
    id: 'here',
    type: 'circle',
    source: 'here',
    layout: { visibility: driving(p) ? 'none' : 'visible' },
    paint: { 'circle-radius': 7, 'circle-color': c.info, 'circle-stroke-color': c.text, 'circle-stroke-width': 2, 'circle-pitch-alignment': 'viewport' },
  });
  const car = carImage(c.info, c.text);
  // Con otro tema (claro, oscuro o rojo) se redibuja en sus colores.
  if (car) map[map.hasImage('here-car') ? 'updateImage' : 'addImage']('here-car', car, { pixelRatio: 2 });
  if (car)
    map.addLayer({
      id: 'here-car',
      type: 'symbol',
      source: 'here',
      layout: { visibility: driving(p) ? 'visible' : 'none', 'icon-image': 'here-car', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'viewport', 'icon-pitch-alignment': 'viewport' },
    });
  // Línea de tiempo: lo recorrido hasta la marca, más fuerte que el resto del recorrido, y la marca con un aro, encima de todo.
  map.addLayer({ id: 'timeline-played', type: 'line', source: 'timeline-played', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.accent, 'line-width': 5.5, 'line-opacity': 0.95 } });
  map.addLayer({ id: 'timeline-halo', type: 'circle', source: 'timeline-cursor', paint: { 'circle-radius': 15, 'circle-color': c.accent, 'circle-opacity': 0.25, 'circle-pitch-alignment': 'viewport' } });
  map.addLayer({
    id: 'timeline-cursor',
    type: 'circle',
    source: 'timeline-cursor',
    paint: { 'circle-radius': 7, 'circle-color': c.accent, 'circle-stroke-color': c.bg, 'circle-stroke-width': 3, 'circle-pitch-alignment': 'viewport' },
  });
}

export function MapView(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const theme = useEffectiveTheme();
  const styleReady = useRef(false);
  /** Inclinación a la que se está yendo al pasar a 3D o a plano (el seguimiento la respeta). */
  const pendingPitch = useRef<number | null>(null);

  /**
   * Relieve e inclinación según 3D o plano. La inclinación con dos dedos queda habilitada siempre (decisión del dueño del 2026-12-08, para la vista
   * desde atrás de la línea de tiempo): «3D» prende el relieve y se inclina; «plano» lo saca y endereza el mapa.
   */
  function syncTerrain(m: MlMap) {
    const on = latest.current.layers.terrain3d;
    m.setTerrain(on ? TERRAIN : null);
    // El relieve ya está puesto (o sacado): no depende de que termine la animación de inclinación,
    // que el seguimiento de posición puede cortar.
    container.current?.setAttribute('data-terrain', on ? 'on' : 'off');
    const target = on ? (m.getPitch() > 0 ? m.getPitch() : PITCH_3D) : 0;
    if (m.getPitch() === target) return;
    pendingPitch.current = target;
    m.easeTo({ pitch: target, duration: 500 });
    m.once('moveend', () => {
      pendingPitch.current = null;
    });
  }

  useEffect(() => {
    const { contoursUrl } = setupProtocols();
    const m = new maplibregl.Map({
      container: container.current!,
      style: buildStyle(themeColors(), contoursUrl, props.layers),
      center: [props.initial.lon, props.initial.lat],
      zoom: props.initial.zoom,
      ...(props.initialBounds && { bounds: props.initialBounds, fitBoundsOptions: { padding: 48, maxZoom: 15 } }),
      attributionControl: { compact: true },
      maxZoom: 17,
      pitch: props.layers.terrain3d ? PITCH_3D : 0,
      maxPitch: MAX_PITCH_3D,
    });
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    m.on('style.load', () => {
      addOverlays(m, themeColors(), latest.current);
      styleReady.current = true;
      syncTerrain(m);
    });
    // Los créditos arrancan plegados (botón "i"): abiertos tapan la escala y el botón de ubicación en el celular.
    // MapLibre los vuelve a abrir al cambiar de tamaño (pantalla completa): se pliegan de nuevo.
    const foldAttribution = () => container.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    // Se abren solos la primera vez que llegan créditos (antes del 'load', que con muchas teselas tarda): se pliegan en ese momento.
    const foldFirst = () => {
      if (!container.current?.querySelector('.maplibregl-compact')) return;
      foldAttribution();
      m.off('styledata', foldFirst);
    };
    m.on('styledata', foldFirst);
    m.once('load', foldAttribution);
    m.on('resize', foldAttribution);
    // Cartel de máxima de un radar de la ruta: se dibuja con su número la primera vez que hace falta.
    m.on('styleimagemissing', (e: { id: string }) => {
      const max = /^car-max-(\d+)$/.exec(e.id)?.[1];
      const img = max ? markImages(Number(max))[e.id] : null;
      if (img && !m.hasImage(e.id)) m.addImage(e.id, img, { pixelRatio: 2 });
    });
    m.on('moveend', () => {
      // Inclinación y relieve a la vista (para las pruebas y para depurar en el celular).
      container.current?.setAttribute('data-pitch', String(Math.round(m.getPitch())));
      container.current?.setAttribute('data-bearing', String(Math.round(m.getBearing())));
      container.current?.setAttribute('data-terrain', m.getTerrain() ? 'on' : 'off');
      const c = m.getCenter();
      latest.current.onMove({ lat: c.lat, lon: c.lng, zoom: m.getZoom() });
    });
    m.on('contextmenu', (e) => {
      e.preventDefault();
      const box = m.getContainer();
      latest.current.onContextMenu?.({ lat: e.lngLat.lat, lon: e.lngLat.lng }, e.point.x, e.point.y, box.clientWidth, box.clientHeight);
    });
    m.on('movestart', () => latest.current.onMoveStart?.());
    // Con una herramienta activa, el toque marca un punto.
    m.on('click', (e) => {
      // En auto, tocar una alternativa (gris) usa ese tramo en vez de marcar un punto.
      if (latest.current.tool === 'car' && latest.current.onCarPick && m.getLayer('car-alt')) {
        const r = 12;
        const hit = m.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['car-alt'] })[0];
        if (hit?.properties) return latest.current.onCarPick(Number(hit.properties.i), { lat: e.lngLat.lat, lon: e.lngLat.lng });
      }
      if (latest.current.tool) return latest.current.onMapClick?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
      if (latest.current.onMatePick && m.getLayer('mate-points')) {
        const r = 16;
        const hit = m.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['mate-points'] })[0];
        if (hit?.properties?.origin) return latest.current.onMatePick(String(hit.properties.origin));
      }
      if (latest.current.onFishingPick) {
        // Un dedo tapa unos 44 px: se devuelven todos los tramos que hay debajo (donde se cruzan ríos, más de uno).
        const r = 22;
        const layers = FISHING_LAYERS.filter((id) => m.getLayer(id));
        const hits = layers.length ? m.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers }) : [];
        const ids = [...new Set(hits.map((f) => f.properties?.id as string).filter(Boolean))];
        if (ids.length) return latest.current.onFishingPick(ids);
      }
      if (latest.current.onPharmacyPick && m.getLayer('pharmacy-points') && latest.current.layers.pharmacies) {
        const r = 16;
        const hit = m.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['pharmacy-points'] })[0];
        if (hit?.properties) return latest.current.onPharmacyPick(hit.properties);
      }
      if (latest.current.onTrailPick && m.getLayer('trail-lines') && latest.current.layers.trails) {
        const r = 16;
        const hit = m.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['trail-lines'] })[0];
        if (hit?.properties) return latest.current.onTrailPick(hit.properties);
      }
      if (latest.current.onRestrictedPick && m.getLayer('restricted-fill') && latest.current.layers.restricted) {
        // Donde se superponen, la más estricta (roja) primero.
        const hits = m.queryRenderedFeatures(e.point, { layers: ['restricted-fill'] });
        const hit = hits.find((f) => f.properties?.level === 'red') ?? hits[0];
        if (hit?.properties) return latest.current.onRestrictedPick(hit.properties, { lat: e.lngLat.lat, lon: e.lngLat.lng });
      }
      if (latest.current.onPopularPick && m.getLayer('popular-fill') && latest.current.layers.popular) {
        const hit = m.queryRenderedFeatures(e.point, { layers: ['popular-fill'] })[0];
        if (hit?.properties) return latest.current.onPopularPick(hit.properties);
      }
      if (latest.current.onCrimePick && m.getLayer('crime-fill') && latest.current.layers.crime) {
        const hit = m.queryRenderedFeatures(e.point, { layers: ['crime-fill'] })[0];
        if (hit?.properties) return latest.current.onCrimePick(hit.properties);
      }
      latest.current.onPick?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    });
    m.on('click', 'mine-waypoints', (e) => {
      if (latest.current.tool) return;
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id) latest.current.onWaypoint(id);
    });
    // Arrastrar o girar con la mano corta el seguimiento (acercar o inclinar, no).
    const breakFollow = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent && latest.current.follow) latest.current.onFollowBreak?.();
    };
    m.on('dragstart', breakFollow);
    m.on('rotatestart', breakFollow);
    m.on('mouseenter', 'mine-waypoints', () => (m.getCanvas().style.cursor = 'pointer'));
    m.on('mouseleave', 'mine-waypoints', () => (m.getCanvas().style.cursor = ''));
    return () => {
      m.remove();
      map.current = null;
    };
    // El mapa se crea una vez; lo demás se actualiza abajo.
  }, []);

  // Cambio de tema: estilo nuevo con los colores nuevos (se leen después de que el tema se aplicó).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const frame = requestAnimationFrame(() => {
      styleReady.current = false;
      m.setStyle(buildStyle(themeColors(), setupProtocols().contoursUrl, latest.current.layers));
    });
    return () => cancelAnimationFrame(frame);
  }, [theme]);

  useEffect(() => {
    const m = map.current;
    // `isStyleLoaded()` da falso mientras bajan teselas: se usa la carga del estilo en sí.
    if (!m || !styleReady.current) return;
    ensureAreaLayers(m, themeColors(), props);
    for (const id of ['geology-fill', 'geology-line']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.layers.geology ? 'visible' : 'none');
    for (const id of TRAIL_LAYERS) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.layers.trails ? 'visible' : 'none');
    for (const id of POPULAR_LAYERS) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.layers.popular ? 'visible' : 'none');
    for (const id of PHARMACY_LAYERS) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.layers.pharmacies ? 'visible' : 'none');
    for (const id of RESTRICTED_LAYERS) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.layers.restricted ? 'visible' : 'none');
    for (const id of CRIME_LAYERS) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.layers.crime ? 'visible' : 'none');
    for (const id of ['ecoregion-fill', 'ecoregion-line', 'ecoregion-names']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.layers.ecoregions ? 'visible' : 'none');
    for (const id of ['hillshade']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.layers.hillshade ? 'visible' : 'none');
    if (m.getLayer('slope')) m.setLayoutProperty('slope', 'visibility', props.layers.slope ? 'visible' : 'none');
    for (const id of ['contour-lines', 'contour-labels']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.layers.contours ? 'visible' : 'none');
    for (const id of ['mine-routes', 'mine-waypoints', 'mine-waypoint-names']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.showMine ? 'visible' : 'none');
    for (const id of ['track-lines', 'track-points', 'track-point-names']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', props.showTracks ? 'visible' : 'none');
  }, [props.layers.hillshade, props.layers.contours, props.layers.slope, props.layers.ecoregions, props.layers.geology, props.layers.trails, !!props.trails, props.layers.crime, !!props.crime, props.layers.popular, !!props.popular, props.layers.pharmacies, !!props.pharmacies, props.layers.restricted, !!props.restricted, props.showMine, props.showTracks]);

  // Senderos: solo cuando cambia el paquete (se bajó o se borró un país).
  useEffect(() => {
    const m = map.current;
    if (!m || !styleReady.current) return;
    (m.getSource('trails') as GeoJSONSource | undefined)?.setData(props.trails ?? EMPTY);
    container.current?.setAttribute('data-trails', String(props.trails?.features.length ?? 0));
  }, [props.trails]);

  // Delitos: cuando cambia el grupo (violentos o en la calle) o se leyó el paquete.
  useEffect(() => {
    const m = map.current;
    if (!m || !styleReady.current) return;
    (m.getSource('crime') as GeoJSONSource | undefined)?.setData(props.crime ?? EMPTY);
    container.current?.setAttribute('data-crime', String(props.crime?.features.length ?? 0));
  }, [props.crime]);

  // Barrios populares: solo cuando se leyó el paquete.
  useEffect(() => {
    const m = map.current;
    if (!m || !styleReady.current) return;
    (m.getSource('popular') as GeoJSONSource | undefined)?.setData(props.popular ?? EMPTY);
    container.current?.setAttribute('data-popular', String(props.popular?.features.length ?? 0));
  }, [props.popular]);

  // Zonas restringidas: cuando se leyeron los paquetes.
  useEffect(() => {
    container.current?.setAttribute('data-restricted', String(props.restricted?.features.length ?? 0));
    const m = map.current;
    if (!m || !styleReady.current) return;
    (m.getSource('restricted') as GeoJSONSource | undefined)?.setData(props.restricted ?? EMPTY);
  }, [props.restricted]);

  // Farmacias de turno: cuando se leyeron los calendarios o cambió el turno.
  useEffect(() => {
    container.current?.setAttribute('data-pharmacies', String(props.pharmacies?.features.length ?? 0));
    const m = map.current;
    if (!m || !styleReady.current) return;
    (m.getSource('pharmacies') as GeoJSONSource | undefined)?.setData(props.pharmacies ?? EMPTY);
  }, [props.pharmacies]);

  // Nueva línea de nieve: se vuelven a pintar las teselas de pendiente.
  useEffect(() => {
    const src = map.current?.getSource('slope') as { setTiles?: (tiles: string[]) => void } | undefined;
    if (styleReady.current) src?.setTiles?.(slopeTiles(props.layers.slopeMin, props.layers.slopeLee, props.layers.slopeLeeUsual, props.layers.slopeCornice));
  }, [props.layers.slopeMin, props.layers.slopeLee?.join(','), props.layers.slopeLeeUsual?.join(','), props.layers.slopeCornice?.join(',')]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    for (const [id, fc] of Object.entries(data(props))) (m.getSource(id) as GeoJSONSource | undefined)?.setData(fc);
    // Puntos grabados a la vista (para las pruebas).
    container.current?.setAttribute('data-recorded', String(props.recorded?.flat().length ?? 0));
    container.current?.setAttribute('data-measure', String(props.measure?.length ?? 0));
    container.current?.setAttribute('data-car', String(props.car?.routes[props.car.active]?.length ?? 0));
    container.current?.setAttribute('data-car-routes', String(props.car?.routes.length ?? 0));
    container.current?.setAttribute('data-car-marks', `${props.car?.cams?.length ?? 0},${props.car?.lights?.length ?? 0}`);
    container.current?.setAttribute('data-found', props.found ? props.found.name : '');
    // Rectas de corte y recorridos guardados a la vista (para las pruebas).
    container.current?.setAttribute('data-gap-lines', String(props.gapLines?.length ?? 0));
    container.current?.setAttribute('data-tracks-shown', String(props.tracks.length));
    container.current?.setAttribute('data-fishing', String(props.fishing?.features.filter((f) => f.geometry.type !== 'Point' && !f.properties?.nameLine).length ?? 0));
  }, [props.waypoints, props.routes, props.tracks, props.done, props.recorded, props.gapLines, props.here, props.zones, props.preview, props.outline, props.ecoregions, props.geology, props.measure, props.target, props.car, props.fishing, props.found, props.mates]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styleReady.current || !props.tilesVersion) return;
    for (const id of ['osm', 'dem', 'terrain', 'slope']) {
      const src = m.getSource(id) as { tiles?: string[]; setTiles?: (tiles: string[]) => void } | undefined;
      if (src?.tiles && src.setTiles) src.setTiles([...src.tiles]);
    }
  }, [props.tilesVersion]);

  // Con una herramienta activa, cursor de mira.
  useEffect(() => {
    const canvas = map.current?.getCanvas();
    if (canvas) canvas.style.cursor = props.tool ? 'crosshair' : '';
  }, [props.tool]);

  useEffect(() => {
    if (props.flyTo) map.current?.flyTo({ center: [props.flyTo.lon, props.flyTo.lat], zoom: props.flyTo.zoom, essential: true });
  }, [props.flyTo?.key]);

  // 3D o plano. Si el estilo todavía carga, se aplica al terminar (en `style.load`).
  useEffect(() => {
    const m = map.current;
    if (m && styleReady.current) syncTerrain(m);
  }, [props.layers.terrain3d]);

  // Seguimiento: el mapa va con tu posición y, si hay brújula, gira para que adelante quede arriba.
  const followed = useRef<{ lat: number; lon: number; bearing: number | null } | null>(null);
  const driveFrom = useRef<LatLon | null>(null);
  // La ruta activa en [lat, lon] con su largo acumulado, para mirar hacia donde sigue la calle.
  const activeRoute = props.car?.routes[props.car.active];
  const driveLine = useMemo(() => {
    if (!activeRoute || activeRoute.length < 2) return null;
    const line = activeRoute.map(([lo, la]) => [la, lo] as [number, number]);
    const cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1]! + segLen(line[i - 1]!, line[i]!));
    return { line, cum };
  }, [activeRoute]);
  useEffect(() => {
    const m = map.current;
    if (!props.follow) followed.current = null;
    if (!m || !props.follow || !props.here) return;
    const last = followed.current;
    let bearing = last?.bearing ?? null;
    if (props.drive) {
      // Rumbo del movimiento: entre la última posición usada y esta, recién después de avanzar unos metros (parado, el GPS salta para
      // cualquier lado y giraría el mapa).
      const from = driveFrom.current;
      const speed = props.here.speed;
      // Parado (pedido del dueño): el GPS que tiembla no mueve ni gira la cámara.
      if (last && (speed != null ? speed < DRIVE_STOPPED_MS : distanceMeters(last, props.here) < Math.max(3, props.here.accuracy / 2))) return;
      let next: number | null = null;
      // Sobre la ruta, el mapa mira hacia donde sigue la calle; fuera de ella, hacia donde se avanzó.
      if (driveLine) next = routeBearing(driveLine.line, driveLine.cum, [props.here.lat, props.here.lon], Math.max(DRIVE_ON_ROUTE_M, props.here.accuracy));
      if (!from) driveFrom.current = props.here;
      else if (distanceMeters(from, props.here) >= Math.max(DRIVE_MIN_STEP_M, props.here.accuracy / 2)) {
        next ??= bearingDeg(from, props.here);
        driveFrom.current = props.here;
      }
      if (next !== null && (bearing === null || Math.abs(angleDiff(bearing, next)) >= DRIVE_TURN_DEG)) bearing = next;
      if (last && last.lat === props.here.lat && last.lon === props.here.lon && last.bearing === bearing) return;
      followed.current = { lat: props.here.lat, lon: props.here.lon, bearing };
      const h = m.getContainer().clientHeight;
      // Movimiento parejo hasta la próxima lectura (llegan una por segundo): el mapa no salta ni frena en cada una.
      m.easeTo({
        center: [props.here.lon, props.here.lat],
        bearing: bearing ?? m.getBearing(),
        pitch: DRIVE_PITCH,
        zoom: last ? m.getZoom() : Math.max(m.getZoom(), DRIVE_ZOOM),
        padding: { top: Math.round(h * 0.45), bottom: 0, left: 0, right: 0 },
        duration: last ? 1000 : 700,
        easing: (t) => t,
        essential: true,
      });
      return;
    }
    // Pequeños temblores de la brújula no giran el mapa.
    if (props.heading != null && (bearing === null || Math.abs(angleDiff(bearing, props.heading)) > 4)) bearing = props.heading;
    if (last && last.lat === props.here.lat && last.lon === props.here.lon && last.bearing === bearing) return;
    followed.current = { lat: props.here.lat, lon: props.here.lon, bearing };
    m.easeTo({
      center: [props.here.lon, props.here.lat],
      bearing: bearing ?? m.getBearing(),
      zoom: last ? m.getZoom() : Math.max(m.getZoom(), 15),
      // Si se estaba pasando a 3D o a plano, este movimiento termina esa inclinación.
      ...(pendingPitch.current !== null ? { pitch: pendingPitch.current } : {}),
      duration: 500,
      essential: true,
    });
  }, [props.follow, props.here, props.heading, props.drive, driveLine]);
  // Manejando, tu posición es un auto en vez del punto (pedido del dueño).
  useEffect(() => {
    const m = map.current;
    if (!m || !styleReady.current) return;
    if (m.getLayer('here-car')) {
      m.setLayoutProperty('here-car', 'visibility', driving(props) ? 'visible' : 'none');
      m.setLayoutProperty('here', 'visibility', driving(props) ? 'none' : 'visible');
    }
  }, [props.drive, props.follow]);
  // Al dejar el modo auto, el mapa vuelve a estar derecho, plano (o en 3D si estaba) y sin el corrimiento.
  const wasDriving = useRef(false);
  useEffect(() => {
    const m = map.current;
    const on = !!(props.drive && props.follow);
    if (!on) driveFrom.current = null;
    if (m && wasDriving.current && !on)
      m.easeTo({ bearing: 0, pitch: latest.current.layers.terrain3d ? PITCH_3D : 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 700, essential: true });
    wasDriving.current = on;
  }, [props.drive, props.follow]);

  // Línea de tiempo: la marca se mueve sin volver a dibujar la pantalla. En el modo completo, si sale de la vista el mapa la sigue; desde atrás,
  // la cámara va detrás de la marca (inclinada, girada hacia donde se iba y con la marca abajo, para ver lo que viene). Al salir, vuelve al norte
  // y a la inclinación de siempre (la del 3D o plano).
  const timelineMode = useRef<TimelineMode | null>(null);
  const orbitFrame = useRef(0);
  /** Hasta cuándo dura el encuadre de la panorámica (la vuelta lenta espera a que termine). */
  const panoUntil = useRef(0);
  useEffect(() => {
    const stopOrbit = () => {
      cancelAnimationFrame(orbitFrame.current);
      orbitFrame.current = 0;
    };
    const unsubscribe = useTimelineCursor.subscribe(({ cursor }) => {
      const m = map.current;
      if (!m || !styleReady.current) return;
      for (const [id, fc] of Object.entries(timelineData(cursor))) (m.getSource(id) as GeoJSONSource | undefined)?.setData(fc);
      container.current?.setAttribute('data-timeline', cursor ? cursor.at.map((v) => v.toFixed(5)).join(',') : '');
      container.current?.setAttribute('data-timeline-mode', cursor?.mode ?? '');
      const was = timelineMode.current;
      const mode = cursor?.mode ?? null;
      timelineMode.current = mode;
      // Al dejar la panorámica, el relieve vuelve a como lo tenía la persona (3D o plano).
      if (was === 'pano' && mode !== 'pano') {
        m.setTerrain(latest.current.layers.terrain3d ? TERRAIN : null);
        container.current?.setAttribute('data-terrain', latest.current.layers.terrain3d ? 'on' : 'off');
      }
      if (!cursor?.orbit || mode !== 'pano') stopOrbit();
      if (cursor && mode === 'chase') {
        const bearing = cursor.bearing ?? m.getBearing();
        // Lo que tapa la barra no cuenta; de lo que queda, la marca va abajo (con `CHASE_LOW` del alto libre arriba de más).
        const free = Math.max(80, m.getContainer().clientHeight - cursor.inset);
        const padding = { top: free * CHASE_LOW, bottom: cursor.inset, left: 0, right: 0 };
        if (was !== 'chase') m.easeTo({ center: cursor.at, bearing, pitch: Math.max(m.getPitch(), CHASE_PITCH), zoom: Math.max(m.getZoom(), CHASE_ZOOM), padding, duration: 700, essential: true });
        else if (!m.isMoving()) m.jumpTo({ center: cursor.at, bearing, padding });
        return;
      }
      if (cursor && mode === 'pano') {
        if (was !== 'pano') {
          m.setTerrain(TERRAIN);
          container.current?.setAttribute('data-terrain', 'on');
          const [w, s, e, n] = cursor.bounds;
          const padding = { top: 40, bottom: cursor.inset + 20, left: 30, right: 30 };
          const cam = m.cameraForBounds([w, s, e, n], { pitch: PANO_PITCH, bearing: m.getBearing(), padding, absolutePadding: true, maxZoom: 16 });
          m.easeTo({ ...(cam ?? { center: cursor.at }), pitch: PANO_PITCH, padding, duration: 900, essential: true });
          panoUntil.current = performance.now() + 950;
        }
        if (cursor.orbit && !orbitFrame.current) {
          let last: number | null = null;
          const spin = (now: number) => {
            const mm = map.current;
            if (!mm) return;
            if (last !== null && now > panoUntil.current) mm.setBearing(mm.getBearing() + ((now - last) / 1000) * ORBIT_DEG_S);
            last = now;
            orbitFrame.current = requestAnimationFrame(spin);
          };
          orbitFrame.current = requestAnimationFrame(spin);
        }
        return;
      }
      if (was === 'chase' || was === 'pano') {
        m.easeTo({ bearing: 0, pitch: latest.current.layers.terrain3d ? PITCH_3D : 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, ...(cursor ? { center: cursor.at } : {}), duration: 700, essential: true });
        return;
      }
      if (cursor && !m.isMoving() && !m.getBounds().contains(cursor.at)) m.easeTo({ center: cursor.at, duration: 400, essential: true });
    });
    return () => {
      unsubscribe();
      stopOrbit();
    };
  }, []);

  return <div ref={container} className="maps-canvas" data-testid="offline-map" />;
}
