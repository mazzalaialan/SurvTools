import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import h5wasm from 'h5wasm/node';
import { encodePng } from '../rain/map.ts';

/**
 * Ozono total e índice UV del pronóstico de CAMS (Copernicus Atmosphere
 * Monitoring Service, ECMWF; CC BY 4.0, uso comercial permitido) para la capa
 * «Ozono y UV» del mapa del clima. Investigación y elección de la fuente en
 * docs/investigaciones/ozono.md (punto 16 de PENDIENTES).
 *
 * El servidor pide a la API del ADS (con la clave de VikArg, `CAMS_ADS_KEY`)
 * el recorte de América del Sur y la Antártida de este lado a 0,4° de una corrida, solo las horas alrededor del
 * mediodía solar de cada día (14 a 18 UTC: el mediodía va de las 13:40 UTC a
 * 25° O a las 18:10 en Galápagos). Por día y por
 * punto se guarda el UV máximo (con nubes y a cielo despejado) y el ozono
 * medio en unidades Dobson. Son ~10 MB por corrida y como mucho dos pedidos por
 * día; el archivo queda en disco para no volver a pedirlo al reiniciar.
 */

/**
 * Recorte pedido: norte, oeste, sur, este (el orden de `area` del ADS). Toda América del Sur (de Venezuela y Colombia, con Galápagos, al
 * Cabo de Hornos) y la Antártida de este lado: de 25° a 92° O, que abarca los sectores antárticos argentino y chileno (pedido del dueño,
 * 2026-12-06). Antes era solo del sur de Perú y Brasil a Tierra del Fuego.
 */
export const CAMS_AREA = { north: 13, west: -92, south: -90, east: -25 } as const;
/**
 * Recorte del gráfico del agujero de ozono: todo el hemisferio al sur de 30° S, en una vista centrada en el polo (el agujero no se ve en
 * el mapa común: Mercator no llega al polo). Solo ozono y una hora por día (cambia despacio): ~1,6 MB por corrida.
 */
export const CAMS_POLAR_AREA = { north: -30, west: -180, south: -90, east: 180 } as const;
/** Hora UTC de la imagen polar de cada día. */
export const POLAR_HOUR_UTC = 16;
/** El mapa (Mercator) no llega a los polos: la imagen se corta acá. */
const MAX_IMAGE_LAT = 85;
/** Horas UTC del mediodía solar en la región. */
export const NOON_HOURS_UTC = [14, 15, 16, 17, 18];
/** El pronóstico de CAMS llega hasta 120 h. */
const MAX_LEAD = 120;
/** kg/m² de ozono por unidad Dobson. */
const KG_PER_DU = 2.1415e-5;
/** La dosis eritémica (W/m²) × 40 es el índice UV. */
const UV_PER_DOSE = 40;
/** Por debajo de este valor se habla de «agujero de ozono». */
export const OZONE_HOLE_DU = 220;

const API = 'https://ads.atmosphere.copernicus.eu/api/retrieve/v1';
const DATASET = 'cams-global-atmospheric-composition-forecasts';

export interface CamsRun {
  /** Día de la corrida, AAAA-MM-DD (UTC). */
  date: string;
  /** Hora de la corrida: 0 o 12 UTC. */
  hour: 0 | 12;
  /** Horas de pronóstico pedidas (desde la corrida). */
  leads: number[];
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const runKey = (run: Pick<CamsRun, 'date' | 'hour'>) => `${run.date}T${String(run.hour).padStart(2, '0')}`;

/** Las horas de pronóstico del mediodía de hoy en adelante para una corrida (hasta el límite de 120 h). */
export function leadsFor(runDate: string, runHour: 0 | 12, today: string): number[] {
  const start = Date.parse(`${runDate}T00:00:00Z`) + runHour * 3_600_000;
  const first = Date.parse(`${today}T00:00:00Z`);
  const leads: number[] = [];
  for (let d = 0; d < 6; d++) {
    for (const h of NOON_HOURS_UTC) {
      const lead = Math.round((first + d * 86_400_000 + h * 3_600_000 - start) / 3_600_000);
      if (lead >= 0 && lead <= MAX_LEAD) leads.push(lead);
    }
  }
  return leads;
}

/**
 * Corridas a probar, de la más nueva a la más vieja. La de las 00 UTC se
 * publica hacia las 10 UTC y la de las 12, hacia las 22; antes de eso el ADS
 * contesta 400 («not a valid combination») y se prueba la anterior.
 */
export function runCandidates(now: Date): CamsRun[] {
  const today = isoDay(now.getTime());
  const yesterday = isoDay(now.getTime() - 86_400_000);
  const hour = now.getUTCHours();
  const runs: [string, 0 | 12][] = [];
  if (hour >= 22) runs.push([today, 12]);
  if (hour >= 10) runs.push([today, 0]);
  runs.push([yesterday, 12], [yesterday, 0]);
  return runs.map(([date, h]) => ({ date, hour: h, leads: leadsFor(date, h, today) }));
}

export interface OzoneGrid {
  /** Latitud de la primera fila (la del norte) y longitud de la primera columna (la del oeste). */
  north: number;
  west: number;
  step: number;
  rows: number;
  cols: number;
}

export interface OzoneDay {
  /** Día (UTC, que en la región coincide con el día local al mediodía). */
  date: string;
  /** Índice UV máximo con nubes, a cielo despejado y ozono medio (DU), por punto de la grilla (fila por fila desde el norte). NaN = sin dato. */
  uv: Float32Array;
  uvClear: Float32Array;
  ozone: Float32Array;
}

export interface OzoneData {
  /** Corrida (AAAA-MM-DDTHH, UTC). */
  run: string;
  grid: OzoneGrid;
  days: OzoneDay[];
}

type H5Dataset = { value: ArrayLike<number | bigint>; shape: number[] };

let ready: Promise<unknown> | null = null;

/** Lee el NetCDF de CAMS (ya en disco). El ozono se llama `gtco3` en NetCDF y `tco3` en el zip: se aceptan los dos. */
export async function readCamsFile(path: string): Promise<OzoneData> {
  ready ??= h5wasm.ready;
  await ready;
  const file = new h5wasm.File(path, 'r');
  try {
    const get = (name: string) => file.get(name) as H5Dataset | null;
    const need = (...names: string[]) => {
      for (const n of names) {
        const d = get(n);
        if (d) return d;
      }
      throw new Error(`CAMS: falta la variable ${names.join(' o ')}`);
    };
    const lat = Array.from(need('latitude').value, Number);
    const lon = Array.from(need('longitude').value, Number);
    const leads = Array.from(need('forecast_period').value, Number);
    const ref = Number(need('forecast_reference_time').value[0]) * 1000;
    const ozone = need('gtco3', 'tco3');
    // El recorte polar trae solo ozono.
    const uv = get('uvbed');
    const uvClear = get('uvbedcs');
    const rows = lat.length;
    const cols = lon.length;
    const cells = rows * cols;
    if (ozone.shape.length !== 4 || ozone.shape[0] !== leads.length || ozone.shape[2] !== rows || ozone.shape[3] !== cols) {
      throw new Error(`CAMS: forma inesperada ${ozone.shape.join('×')}`);
    }
    // Las filas vienen del norte al sur (latitud decreciente), como la imagen.
    if (rows > 1 && lat[1]! > lat[0]!) throw new Error('CAMS: latitudes en orden creciente');
    const step = cols > 1 ? Math.round((lon[1]! - lon[0]!) * 1000) / 1000 : 0.4;
    const o = ozone.value as ArrayLike<number>;
    const u = (uv?.value ?? []) as ArrayLike<number>;
    const c = (uvClear?.value ?? []) as ArrayLike<number>;
    const valid = (v: number) => Number.isFinite(v) && v < 1e30;

    const byDay = new Map<string, number[]>();
    leads.forEach((lead, i) => {
      const day = isoDay(ref + lead * 3_600_000);
      byDay.set(day, [...(byDay.get(day) ?? []), i]);
    });
    const days: OzoneDay[] = [];
    for (const [date, steps] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
      const day: OzoneDay = { date, uv: new Float32Array(cells).fill(NaN), uvClear: new Float32Array(cells).fill(NaN), ozone: new Float32Array(cells).fill(NaN) };
      for (let p = 0; p < cells; p++) {
        let sum = 0;
        let n = 0;
        for (const s of steps) {
          const at = s * cells + p;
          const vo = o[at]!;
          if (valid(vo)) {
            sum += vo / KG_PER_DU;
            n++;
          }
          const vu = u[at] ?? NaN;
          if (valid(vu) && !(day.uv[p]! >= vu * UV_PER_DOSE)) day.uv[p] = vu * UV_PER_DOSE;
          const vc = c[at] ?? NaN;
          if (valid(vc) && !(day.uvClear[p]! >= vc * UV_PER_DOSE)) day.uvClear[p] = vc * UV_PER_DOSE;
        }
        if (n) day.ozone[p] = sum / n;
      }
      days.push(day);
    }
    return { run: new Date(ref).toISOString().slice(0, 13), grid: { north: lat[0]!, west: lon[0]!, step, rows, cols }, days };
  } finally {
    file.close();
  }
}

/** Lee el NetCDF desde memoria (h5wasm abre por ruta: se escribe un temporal). */
export async function parseCams(bytes: Uint8Array): Promise<OzoneData> {
  const path = join(tmpdir(), `cams-${randomUUID()}.nc`);
  await writeFile(path, bytes);
  try {
    return await readCamsFile(path);
  } finally {
    await rm(path, { force: true });
  }
}

/** Valor de un campo en un punto, interpolado entre los cuatro puntos de grilla vecinos (null fuera del recorte o sin dato). */
export function valueAt(grid: OzoneGrid, field: Float32Array, lat: number, lon: number): number | null {
  const fy = (grid.north - lat) / grid.step;
  const fx = (lon - grid.west) / grid.step;
  if (fy < 0 || fx < 0 || fy > grid.rows - 1 || fx > grid.cols - 1) return null;
  const r0 = Math.min(Math.floor(fy), grid.rows - 2 < 0 ? 0 : grid.rows - 2);
  const c0 = Math.min(Math.floor(fx), grid.cols - 2 < 0 ? 0 : grid.cols - 2);
  const r1 = Math.min(r0 + 1, grid.rows - 1);
  const c1 = Math.min(c0 + 1, grid.cols - 1);
  const ty = fy - r0;
  const tx = fx - c0;
  const at = (r: number, c: number) => field[r * grid.cols + c]!;
  const v = (1 - ty) * ((1 - tx) * at(r0, c0) + tx * at(r0, c1)) + ty * ((1 - tx) * at(r1, c0) + tx * at(r1, c1));
  return Number.isFinite(v) ? v : null;
}

export interface PointDay {
  date: string;
  /** Índice UV máximo del día, con nubes y a cielo despejado (una decimal). */
  uvMax: number | null;
  uvClearMax: number | null;
  /** Ozono total medio al mediodía, en unidades Dobson (entero). */
  ozoneDu: number | null;
}

const round1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);

export function pointDays(data: OzoneData, lat: number, lon: number): PointDay[] | null {
  const { grid } = data;
  const inside = lat <= grid.north && lat >= grid.north - (grid.rows - 1) * grid.step && lon >= grid.west && lon <= grid.west + (grid.cols - 1) * grid.step;
  if (!inside) return null;
  return data.days.map((d) => {
    const o = valueAt(data.grid, d.ozone, lat, lon);
    return { date: d.date, uvMax: round1(valueAt(data.grid, d.uv, lat, lon)), uvClearMax: round1(valueAt(data.grid, d.uvClear, lat, lon)), ozoneDu: o === null ? null : Math.round(o) };
  });
}

type Rgba = [number, number, number, number];

/** Ozono total (DU): violeta por debajo de 220 (el «agujero»), azules y verdes en lo normal, amarillo y naranja con mucho ozono. */
export const OZONE_STOPS: [number, Rgba][] = [
  [150, [90, 0, 110, 200]],
  [200, [150, 30, 170, 190]],
  [220, [190, 80, 210, 180]],
  [240, [70, 90, 220, 160]],
  [270, [40, 150, 220, 150]],
  [300, [60, 185, 130, 150]],
  [330, [215, 205, 70, 150]],
  [370, [240, 140, 40, 160]],
  [430, [215, 60, 40, 170]],
];

/** Escala del índice UV de la OMS: 0-2 bajo (verde), 3-5 moderado (amarillo), 6-7 alto (naranja), 8-10 muy alto (rojo), 11+ extremo (violeta). */
export const UV_STOPS: [number, Rgba][] = [
  [0, [90, 175, 70, 140]],
  [2.5, [245, 215, 40, 150]],
  [5.5, [245, 135, 30, 160]],
  [7.5, [215, 40, 40, 170]],
  [10.5, [145, 70, 200, 180]],
];

export function ozoneColor(du: number): Rgba {
  if (du <= OZONE_STOPS[0]![0]) return OZONE_STOPS[0]![1];
  for (let i = 1; i < OZONE_STOPS.length; i++) {
    const [b, cb] = OZONE_STOPS[i]!;
    if (du <= b) {
      const [a, ca] = OZONE_STOPS[i - 1]!;
      const t = (du - a) / (b - a);
      return ca.map((v, k) => Math.round(v + (cb[k]! - v) * t)) as Rgba;
    }
  }
  return OZONE_STOPS[OZONE_STOPS.length - 1]![1];
}

/** Por categoría de la OMS (sin degradé: la categoría es lo que importa para cuidarse). */
export function uvColor(uv: number): Rgba {
  let c = UV_STOPS[0]![1];
  for (const [min, color] of UV_STOPS) if (uv >= min) c = color;
  return c;
}

const R = 6_378_137;
const mercY = (lat: number) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latOf = (y: number) => (Math.atan(Math.exp(y / R)) * 360) / Math.PI - 90;

/** Límites de la imagen: los de la grilla (los puntos son centros de celda, así que la imagen cubre medio paso más). */
export function imageBounds(grid: OzoneGrid) {
  const h = grid.step / 2;
  return {
    west: grid.west - h,
    east: grid.west + (grid.cols - 1) * grid.step + h,
    north: Math.min(MAX_IMAGE_LAT, grid.north + h),
    south: Math.max(-MAX_IMAGE_LAT, grid.north - (grid.rows - 1) * grid.step - h),
  };
}

export type OzoneKind = 'ozone' | 'uv';

/** PNG en Mercator del campo de un día, interpolado (la grilla de 0,4° se ve escalonada si no). */
export function renderOzoneDay(grid: OzoneGrid, day: OzoneDay, kind: OzoneKind, width = 480): Buffer {
  const b = imageBounds(grid);
  const x0 = (R * b.west * Math.PI) / 180;
  const x1 = (R * b.east * Math.PI) / 180;
  const y0 = mercY(b.south);
  const y1 = mercY(b.north);
  const height = Math.round((width * (y1 - y0)) / (x1 - x0));
  const rgba = new Uint8Array(width * height * 4);
  const field = kind === 'ozone' ? day.ozone : day.uv;
  const color = kind === 'ozone' ? ozoneColor : uvColor;
  for (let py = 0; py < height; py++) {
    const lat = latOf(y1 - ((py + 0.5) / height) * (y1 - y0));
    for (let px = 0; px < width; px++) {
      const lon = b.west + ((px + 0.5) / width) * (b.east - b.west);
      // En el medio paso del borde no hay vecinos: se usa el punto de grilla más cercano.
      const v = valueAt(grid, field, Math.min(grid.north, Math.max(grid.north - (grid.rows - 1) * grid.step, lat)), Math.max(grid.west, Math.min(grid.west + (grid.cols - 1) * grid.step, lon)));
      if (v === null) continue;
      rgba.set(color(v), (py * width + px) * 4);
    }
  }
  return encodePng(width, height, rgba);
}

export interface OzoneStore {
  data: OzoneData | null;
  /** El hemisferio sur entero, solo ozono (gráfico del agujero). */
  polar: OzoneData | null;
  /** Cuándo se bajó la corrida (ms). */
  fetchedAt: number | null;
  /** Imágenes ya armadas, por `${kind}/${date}`. */
  images: Map<string, Buffer>;
  /** Para no volver a pedir una corrida que falló enseguida. */
  lastAttempt: number;
}

export const createOzoneStore = (): OzoneStore => ({ data: null, polar: null, fetchedAt: null, images: new Map(), lastAttempt: 0 });

export function setOzoneData(store: OzoneStore, data: OzoneData, fetchedAt: number): void {
  store.data = data;
  store.fetchedAt = fetchedAt;
  store.images.clear();
}

export function setPolarData(store: OzoneStore, data: OzoneData): void {
  store.polar = data;
  for (const k of [...store.images.keys()]) if (k.startsWith('polar/')) store.images.delete(k);
}

/** Ozono en un punto del recorte polar: como `valueAt`, pero la longitud da la vuelta (de 179,6° a -180°). */
export function polarValueAt(grid: OzoneGrid, field: Float32Array, lat: number, lon: number): number | null {
  const fy = (grid.north - lat) / grid.step;
  if (fy < 0 || fy > grid.rows - 1) return null;
  let fx = (lon - grid.west) / grid.step;
  fx = ((fx % grid.cols) + grid.cols) % grid.cols;
  const r0 = Math.min(Math.floor(fy), Math.max(0, grid.rows - 2));
  const r1 = Math.min(r0 + 1, grid.rows - 1);
  const c0 = Math.floor(fx) % grid.cols;
  const c1 = (c0 + 1) % grid.cols;
  const ty = fy - r0;
  const tx = fx - Math.floor(fx);
  const at = (r: number, c: number) => field[r * grid.cols + c]!;
  const v = (1 - ty) * ((1 - tx) * at(r0, c0) + tx * at(r0, c1)) + ty * ((1 - tx) * at(r1, c0) + tx * at(r1, c1));
  return Number.isFinite(v) ? v : null;
}

/** Vista polar: el polo sur al centro, `POLAR_EDGE_LAT` en el borde y América del Sur arriba (longitud `POLAR_UP_LON`). */
export const POLAR_EDGE_LAT = -30;
export const POLAR_UP_LON = -60;

/**
 * Punto de la vista polar (proyección azimutal equidistante, mirando el polo sur desde arriba: el este va en el sentido del reloj) en
 * coordenadas de 0 a 1 (x a la derecha, y hacia abajo). La app usa la misma cuenta para dibujar las costas encima.
 */
export function polarXY(lat: number, lon: number): { x: number; y: number } {
  const r = (lat + 90) / (POLAR_EDGE_LAT + 90) / 2;
  const t = ((lon - POLAR_UP_LON) * Math.PI) / 180;
  return { x: 0.5 + r * Math.sin(t), y: 0.5 - r * Math.cos(t) };
}

/** PNG cuadrado de la vista polar del ozono de un día; transparente fuera del círculo. */
export function renderPolarDay(grid: OzoneGrid, day: OzoneDay, size = 360): Buffer {
  const rgba = new Uint8Array(size * size * 4);
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      const dx = (px + 0.5) / size - 0.5;
      const dy = (py + 0.5) / size - 0.5;
      const r = Math.hypot(dx, dy) * 2;
      if (r > 1) continue;
      const lat = -90 + r * (POLAR_EDGE_LAT + 90);
      const lon = POLAR_UP_LON + (Math.atan2(dx, -dy) * 180) / Math.PI;
      const v = polarValueAt(grid, day.ozone, Math.max(grid.north - (grid.rows - 1) * grid.step, Math.min(grid.north, lat)), lon);
      if (v === null) continue;
      rgba.set(ozoneColor(v), (py * size + px) * 4);
    }
  return encodePng(size, size, rgba);
}

/** La imagen polar de un día (armada una vez y guardada en memoria). */
export function polarImage(store: OzoneStore, date: string): Buffer | null {
  const day = store.polar?.days.find((d) => d.date === date);
  if (!store.polar || !day) return null;
  const key = `polar/${date}`;
  let png = store.images.get(key);
  if (!png) {
    png = renderPolarDay(store.polar.grid, day);
    store.images.set(key, png);
  }
  return png;
}

/** El ozono más bajo del hemisferio en un día (DU): para decir si hay agujero y de qué tamaño. */
export function polarMinimum(data: OzoneData, date: string): number | null {
  const day = data.days.find((d) => d.date === date);
  if (!day) return null;
  let min = Infinity;
  for (const v of day.ozone) if (v < min) min = v;
  return Number.isFinite(min) ? Math.round(min) : null;
}

/**
 * Superficie con menos de `OZONE_HOLE_DU` (millones de km²), como la informa la NASA: la suma del área de cada celda de la grilla.
 */
export function holeAreaMkm2(data: OzoneData, date: string): number | null {
  const day = data.days.find((d) => d.date === date);
  if (!day) return null;
  const { grid } = data;
  const cellKm2 = (lat: number) => (grid.step * 111.32) ** 2 * Math.cos((lat * Math.PI) / 180);
  let area = 0;
  for (let r = 0; r < grid.rows; r++) {
    const lat = grid.north - r * grid.step;
    for (let c = 0; c < grid.cols; c++) if (day.ozone[r * grid.cols + c]! < OZONE_HOLE_DU) area += cellKm2(lat);
  }
  return Math.round(area / 1e5) / 10;
}

export function ozoneImage(store: OzoneStore, kind: OzoneKind, date: string): Buffer | null {
  const day = store.data?.days.find((d) => d.date === date);
  if (!store.data || !day) return null;
  const key = `${kind}/${date}`;
  let png = store.images.get(key);
  if (!png) {
    png = renderOzoneDay(store.data.grid, day, kind);
    store.images.set(key, png);
  }
  return png;
}

export interface CamsFetchOptions {
  fetchImpl?: typeof fetch;
  pollMs?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** Error del ADS que dice que la corrida todavía no está (o que el pedido no corresponde): se prueba la anterior. */
export class CamsNotAvailable extends Error {}

/**
 * Pide una corrida al ADS y devuelve el NetCDF. El pedido entra en una cola:
 * se consulta su estado hasta que termina (en la prueba del 2026-12-05 tardó
 * entre 34 y 92 s) y el archivo se baja sin clave del almacén de ECMWF.
 */
export async function fetchCamsRun(key: string, run: CamsRun, opts: CamsFetchOptions = {}, polar = false): Promise<Uint8Array> {
  const f = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const headers = { 'PRIVATE-TOKEN': key, 'content-type': 'application/json' };
  const body = {
    inputs: {
      variable: polar ? ['total_column_ozone'] : ['total_column_ozone', 'uv_biologically_effective_dose', 'uv_biologically_effective_dose_clear_sky'],
      date: [`${run.date}/${run.date}`],
      type: ['forecast'],
      time: [`${String(run.hour).padStart(2, '0')}:00`],
      leadtime_hour: run.leads.map(String),
      data_format: 'netcdf',
      area: polar
        ? [CAMS_POLAR_AREA.north, CAMS_POLAR_AREA.west, CAMS_POLAR_AREA.south, CAMS_POLAR_AREA.east]
        : [CAMS_AREA.north, CAMS_AREA.west, CAMS_AREA.south, CAMS_AREA.east],
    },
  };
  const res = await f(`${API}/processes/${DATASET}/execution`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  if (res.status === 400) throw new CamsNotAvailable(`CAMS: corrida ${runKey(run)} no disponible (${(await res.text()).slice(0, 200)})`);
  if (!res.ok) throw new Error(`CAMS: el pedido respondió ${res.status} ${(await res.text()).slice(0, 200)}`);
  const job = (await res.json()) as { jobID?: string };
  if (!job.jobID) throw new Error('CAMS: el pedido no devolvió jobID');
  const deadline = Date.now() + (opts.timeoutMs ?? 60 * 60_000);
  for (;;) {
    const st = await f(`${API}/jobs/${job.jobID}`, { headers, signal: AbortSignal.timeout(60_000) });
    if (!st.ok) throw new Error(`CAMS: el estado del pedido respondió ${st.status}`);
    const { status } = (await st.json()) as { status?: string };
    if (status === 'successful') break;
    if (status === 'failed' || status === 'dismissed' || status === 'rejected') throw new Error(`CAMS: el pedido terminó en «${status}»`);
    if (Date.now() > deadline) throw new Error('CAMS: el pedido no terminó a tiempo');
    await sleep(opts.pollMs ?? 15_000);
  }
  const results = await f(`${API}/jobs/${job.jobID}/results`, { headers, signal: AbortSignal.timeout(60_000) });
  if (!results.ok) throw new Error(`CAMS: los resultados respondieron ${results.status}`);
  const href = ((await results.json()) as { asset?: { value?: { href?: string } } }).asset?.value?.href;
  if (!href) throw new Error('CAMS: los resultados no traen el enlace al archivo');
  const file = await f(href, { signal: AbortSignal.timeout(5 * 60_000) });
  if (!file.ok) throw new Error(`CAMS: el archivo respondió ${file.status}`);
  return new Uint8Array(await file.arrayBuffer());
}

/** Archivo de la última corrida, para no pedirla otra vez al reiniciar el servidor. */
export const camsCachePath = (dataDir: string) => join(dataDir, 'ozone', 'cams.nc');

/** Archivo de la última corrida polar. */
export const camsPolarCachePath = (dataDir: string) => join(dataDir, 'ozone', 'cams-polar.nc');

export async function loadCachedPolar(store: OzoneStore, path: string): Promise<boolean> {
  try {
    setPolarData(store, await parseCams(await readFile(path)));
    return true;
  } catch {
    return false;
  }
}

/** Las horas de pronóstico de la imagen polar: una por día, a las POLAR_HOUR_UTC. */
export const polarLeads = (run: CamsRun) => run.leads.filter((l) => (run.hour + l) % 24 === POLAR_HOUR_UTC);

/**
 * El recorte polar de la misma corrida que el mapa, si todavía no está. Aparte del mapa: si falla, el mapa sigue igual y se reintenta en
 * la pasada siguiente.
 */
export async function refreshPolar(store: OzoneStore, key: string, cachePath: string | null, opts: CamsFetchOptions = {}): Promise<{ run: string; bytes: number } | null> {
  const data = store.data;
  if (!data || store.polar?.run === data.run) return null;
  const [date, hh] = data.run.split('T');
  const hour = Number(hh) as 0 | 12;
  const today = new Date().toISOString().slice(0, 10);
  const run: CamsRun = { date: date!, hour, leads: [] };
  run.leads = polarLeads({ ...run, leads: leadsFor(date!, hour, data.days[0]?.date ?? today) });
  if (!run.leads.length) return null;
  const bytes = await fetchCamsRun(key, run, opts, true);
  const polar = await parseCams(bytes);
  if (!polar.days.length) throw new Error(`CAMS: el recorte polar de ${data.run} vino sin días`);
  setPolarData(store, polar);
  if (cachePath) {
    await mkdir(dirname(cachePath), { recursive: true });
    const tmp = `${cachePath}.${randomUUID()}.tmp`;
    await writeFile(tmp, bytes);
    await rename(tmp, cachePath);
  }
  return { run: polar.run, bytes: bytes.length };
}

export async function loadCachedCams(store: OzoneStore, path: string, mtime: () => Promise<number>): Promise<boolean> {
  try {
    const bytes = await readFile(path);
    const data = await parseCams(bytes);
    // Una corrida guardada con otro recorte (de antes de ampliarlo) no sirve: se pide de nuevo.
    if (Math.abs(data.grid.north - CAMS_AREA.north) > data.grid.step || Math.abs(data.grid.west - CAMS_AREA.west) > data.grid.step) return false;
    setOzoneData(store, data, await mtime());
    return true;
  } catch {
    return false;
  }
}

/**
 * Una pasada: si hay una corrida más nueva que la guardada, la pide, la lee y
 * la guarda en disco. Devuelve la corrida bajada o null si no hacía falta.
 */
export async function refreshCams(store: OzoneStore, key: string, cachePath: string | null, now = new Date(), opts: CamsFetchOptions = {}): Promise<{ run: string; bytes: number } | null> {
  store.lastAttempt = now.getTime();
  let lastError: unknown = null;
  for (const run of runCandidates(now)) {
    if (store.data && runKey(run) <= store.data.run) return null;
    if (!run.leads.length) continue;
    let bytes: Uint8Array;
    try {
      bytes = await fetchCamsRun(key, run, opts);
    } catch (err) {
      if (err instanceof CamsNotAvailable) {
        lastError = err;
        continue;
      }
      throw err;
    }
    const data = await parseCams(bytes);
    if (!data.days.length) throw new Error(`CAMS: la corrida ${runKey(run)} vino sin días`);
    setOzoneData(store, data, now.getTime());
    if (cachePath) {
      await mkdir(dirname(cachePath), { recursive: true });
      const tmp = `${cachePath}.${randomUUID()}.tmp`;
      await writeFile(tmp, bytes);
      await rename(tmp, cachePath);
    }
    return { run: data.run, bytes: bytes.length };
  }
  throw lastError ?? new Error('CAMS: ninguna corrida disponible');
}
