import { request } from 'node:https';
import { rootCertificates } from 'node:tls';
import { flatPolys } from './simplify.ts';
import { tileBounds, type TileId } from './tiles.ts';
import { clPoint, clTile } from './geology-cl.ts';
import { fetchGeologyPoint, fetchGeologyTile, GEOLOGY_TILE_DEG, type GeologyTile, type GeologyUnit } from './segemar.ts';

/**
 * Detalle de geología por zona fuera de Argentina (pedido del dueño, 2026-12-03), con la misma tesela de 0,4° que SEGEMAR: el servidor
 * lee cada servicio, simplifica (~130 m) y junta todo en una sola tesela. Cada unidad lleva su escala (`scale`, el denominador) para que la
 * app use la más fina cuando dos se pisan (Brasil tiene 1:1.000.000 en todo el país y 1:250.000 o 1:100.000 por zonas).
 * - Uruguay: MIEM-DINAMIGE, «Unidades Geológicas 1:500.000» (ArcGIS REST, sin clave). Sin licencia declarada: se usa con el crédito.
 * - Brasil: SGB (Serviço Geológico do Brasil), WFS «litoestratigrafia» 1:1.000.000, 1:250.000 y 1:100.000. Sin licencia declarada
 *   (AccessConstraints y Fees: NONE): se usa con el crédito.
 * - Perú: INGEMMET, «Geología 1:100.000 integrada» (GEOCATMIN, ArcGIS REST). Se trata como no comercial (como la base 1:1 M): en una
 *   copia paga no se pide. El servidor no manda el certificado intermedio (Sectigo OV R36): se suma acá, junto a las raíces del sistema;
 *   la verificación sigue completa (no se saltea).
 * - Chile: SERNAGEOMIN, cartas 1:100.000 y 1:250.000, de un archivo armado una vez (geology-cl.ts). No comercial.
 * Respuestas reales del 2026-12-03 en test/fixtures (miem-uy-*, sgb-*, ingemmet-*).
 */
const UA = 'VikArg-Survival-Tools/1.0';
const TIMEOUT_MS = 90_000;
/** Tolerancias de la simplificación (grados): las mismas que SEGEMAR. */
const TOL = 0.0012;
const MIN_AREA = 2e-8;

type Box = [number, number, number, number];
export interface DetailSource {
  id: 'AR' | 'UY' | 'BR' | 'PE' | 'CL';
  /** Cita que va con la tesela. */
  credit: string;
  /** [oeste, sur, este, norte], con margen: fuera de estas cajas el servicio no tiene datos. */
  boxes: Box[];
  nonCommercial: boolean;
  tile: (t: TileId) => Promise<GeologyTile>;
  point: (lat: number, lon: number) => Promise<GeologyUnit | null>;
}

const touches = (b: Box, w: number, s: number, e: number, n: number) => e > b[0] && w < b[2] && n > b[1] && s < b[3];
export const tileTouches = (src: DetailSource, t: TileId): boolean => {
  const b = tileBounds(t, GEOLOGY_TILE_DEG);
  return src.boxes.some((x) => touches(x, b.west, b.south, b.east, b.north));
};
export const pointIn = (src: DetailSource, lat: number, lon: number): boolean => src.boxes.some((b) => lon > b[0] && lon < b[2] && lat > b[1] && lat < b[3]);

/** Arma una tesela: diccionario de unidades (sin repetir) y polígonos simplificados por índice. */
export class TileBuilder {
  units: GeologyUnit[] = [];
  polys: GeologyTile['polys'] = [];
  private byKey = new Map<string, number>();
  add(unit: GeologyUnit, geometry: { type: string; coordinates: unknown } | null | undefined): void {
    if (!unit.name || !geometry) return;
    const key = JSON.stringify(unit);
    let u = this.byKey.get(key);
    if (u === undefined) this.byKey.set(key, (u = this.units.push(unit) - 1));
    for (const p of flatPolys(geometry, TOL, MIN_AREA)) this.polys.push({ u, p });
  }
  tile(t: TileId): GeologyTile {
    return { x: t.x, y: t.y, units: this.units, polys: this.polys };
  }
}

interface GeoFeature<P> {
  properties: P;
  geometry: { type: string; coordinates: unknown } | null;
}

/** «GRANITOS INDIFERENCIADOS» → «Granitos indiferenciados» (los nombres en mayúsculas se leen mal en la ficha). */
export const sentenceCase = (s: string): string => (s && s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);
const clean = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

// ---- Uruguay (MIEM-DINAMIGE) --------------------------------------------------------------------------------------------------------
export const UY_URL = 'https://geoportal.miem.gub.uy/arcgis1091/rest/services/Dinamige_GeoS/GeolUnidadesGeologicas500000/MapServer/0/query';
interface UyProps {
  NomUni?: string | null;
  Cod?: string | null;
  Era?: string | null;
  Sistema?: string | null;
  Serie?: string | null;
  TipoLito?: string | null;
}
/** Edad: la serie («Pleistoceno»), si no el sistema («Cretácico») y si no la era («Paleoproterozoico»); ya vienen en castellano. */
export function uyUnit(p: UyProps): GeologyUnit {
  const age = clean(p.Serie) || clean(p.Sistema) || clean(p.Era);
  const name = sentenceCase(clean(p.NomUni));
  const cod = clean(p.Cod);
  return { name: cod && name ? `${name} (${cod})` : name, litho: clean(p.TipoLito), from: age, to: age, scale: 500_000 };
}
export function toUyTile(t: TileId, features: GeoFeature<UyProps>[]): GeologyTile {
  const b = new TileBuilder();
  for (const f of features) b.add(uyUnit(f.properties), f.geometry);
  return b.tile(t);
}

/**
 * ArcGIS REST: lo que toca un rectángulo o un punto, en GeoJSON y en grados. INGEMMET no acepta páginas («Pagination is not supported»):
 * primero se piden los OBJECTID y después los objetos de a 500 (lo de cada servicio tiene un tope de 1000 por pedido).
 */
async function arcgisQuery<P>(url: string, geometry: string, geometryType: string, outFields: string, get: (u: string) => Promise<unknown>): Promise<GeoFeature<P>[]> {
  const common = { geometry, geometryType, inSR: '4326', spatialRel: 'esriSpatialRelIntersects' };
  const ids = (await get(`${url}?${new URLSearchParams({ ...common, returnIdsOnly: 'true', f: 'json' })}`)) as { objectIds?: number[] | null; error?: { message?: string } };
  if (ids.error) throw new Error(`ArcGIS: ${ids.error.message ?? 'error'}`);
  const all = ids.objectIds ?? [];
  if (all.length > 20_000) throw new Error('demasiados objetos');
  const out: GeoFeature<P>[] = [];
  for (let i = 0; i < all.length; i += 500) {
    const q = new URLSearchParams({ objectIds: all.slice(i, i + 500).join(','), outFields, outSR: '4326', returnGeometry: 'true', f: 'geojson' });
    const j = (await get(`${url}?${q}`)) as { features?: GeoFeature<P>[]; error?: { message?: string } };
    if (j.error) throw new Error(`ArcGIS: ${j.error.message ?? 'error'}`);
    if (!Array.isArray(j.features)) throw new Error('respuesta sin features');
    out.push(...j.features);
  }
  return out;
}

async function getJson(url: string, timeout = TIMEOUT_MS): Promise<unknown> {
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const envelope = (t: TileId) => {
  const b = tileBounds(t, GEOLOGY_TILE_DEG);
  return `${b.west},${b.south},${b.east},${b.north}`;
};
const UY_FIELDS = 'NomUni,Cod,Era,Sistema,Serie,TipoLito';

export async function fetchUyTile(t: TileId, get = getJson): Promise<GeologyTile> {
  return toUyTile(t, await arcgisQuery<UyProps>(UY_URL, envelope(t), 'esriGeometryEnvelope', UY_FIELDS, get));
}
export async function fetchUyPoint(lat: number, lon: number, get = getJson): Promise<GeologyUnit | null> {
  const f = (await arcgisQuery<UyProps>(UY_URL, `${lon},${lat}`, 'esriGeometryPoint', UY_FIELDS, (u) => get(u, 20_000)))[0];
  return f && clean(f.properties.NomUni) ? uyUnit(f.properties) : null;
}

// ---- Brasil (SGB) -------------------------------------------------------------------------------------------------------------------
export const SGB_URL = 'https://geoservicos.sgb.gov.br/geoserver/ows';
/** De la más gruesa a la más fina (así la fina queda dibujada encima). */
export const SGB_LAYERS = [
  { layer: 'geosgb:litoestratigrafia_1m', scale: 1_000_000 },
  { layer: 'geosgb:litoestratigrafia_250k', scale: 250_000 },
  { layer: 'geosgb:litoestratigrafia_100k', scale: 100_000 },
] as const;
interface SgbProps {
  sigla?: string | null;
  nome?: string | null;
  legenda?: string | null;
  litotipos?: string | null;
  era_min?: string | null;
  era_max?: string | null;
  sistema_min?: string | null;
  sistema_max?: string | null;
  epoca_min?: string | null;
  epoca_max?: string | null;
}
const strip = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Sistemas y eras del SGB (en portugués) a los nombres de la paleta de la app. Los sistemas del Precámbrico se nombran por su era. */
const BR_SYSTEM: Record<string, string> = {
  quaternario: 'Cuaternario', neogeno: 'Neógeno', paleogeno: 'Paleógeno', cretaceo: 'Cretácico', jurassico: 'Jurásico', triassico: 'Triásico',
  permiano: 'Pérmico', carbonifero: 'Carbonífero', devoniano: 'Devónico', siluriano: 'Silúrico', ordoviciano: 'Ordovícico', cambriano: 'Cámbrico',
};
const BR_ERA: Record<string, string> = {
  cenozoico: 'Cenozoico', mesozoico: 'Mesozoico', paleozoico: 'Paleozoico', neoproterozoico: 'Neoproterozoico', mesoproterozoico: 'Mesoproterozoico',
  paleoproterozoico: 'Paleoproterozoico', neoarqueano: 'Arqueano', mesoarqueano: 'Arqueano', paleoarqueano: 'Arqueano', eoarqueano: 'Arqueano',
};
const BR_EPOCH: Record<string, string> = { holoceno: 'Holoceno', pleistoceno: 'Pleistoceno', plioceno: 'Plioceno', mioceno: 'Mioceno', oligoceno: 'Oligoceno', eoceno: 'Eoceno', paleoceno: 'Paleoceno' };
function brAge(sistema: string | null | undefined, era: string | null | undefined, epoca: string | null | undefined): string {
  const ep = BR_EPOCH[strip(clean(epoca))];
  if (ep) return ep;
  return BR_SYSTEM[strip(clean(sistema))] ?? BR_ERA[strip(clean(era))] ?? '';
}
/** «min» es la edad más joven y «max» la más vieja: `from` (la más vieja) sale de los «max». */
export function brUnit(p: SgbProps, scale: number): GeologyUnit {
  const name = clean(p.nome) || clean(p.sigla);
  const sigla = clean(p.sigla);
  const legend = clean(p.legenda);
  return {
    name: sigla && name && sigla !== name ? `${name} (${sigla})` : name,
    litho: legend.length > 400 ? `${legend.slice(0, 397)}…` : legend || clean(p.litotipos),
    from: brAge(p.sistema_max, p.era_max, p.epoca_max),
    to: brAge(p.sistema_min, p.era_min, p.epoca_min),
    scale,
  };
}
const SGB_FIELDS = 'sigla,nome,legenda,litotipos,era_min,era_max,sistema_min,sistema_max,epoca_min,epoca_max';
function sgbUrl(layer: string, extra: Record<string, string>): string {
  const q = new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: layer, outputFormat: 'application/json', srsName: 'EPSG:4326', ...extra });
  return `${SGB_URL}?${q}`;
}
export function toBrTile(t: TileId, byScale: { scale: number; features: GeoFeature<SgbProps>[] }[]): GeologyTile {
  const b = new TileBuilder();
  for (const { scale, features } of byScale) for (const f of features) b.add(brUnit(f.properties, scale), f.geometry);
  return b.tile(t);
}
export async function fetchBrTile(t: TileId, get = getJson): Promise<GeologyTile> {
  const b = tileBounds(t, GEOLOGY_TILE_DEG);
  // Con «EPSG:4326» corto GeoServer lee el rectángulo como longitud, latitud (probado el 2026-12-03).
  const bbox = `${b.west},${b.south},${b.east},${b.north},EPSG:4326`;
  const byScale = [];
  for (const { layer, scale } of SGB_LAYERS) {
    const j = (await get(sgbUrl(layer, { propertyName: `${SGB_FIELDS},geom`, bbox }))) as { features?: GeoFeature<SgbProps>[] };
    if (!Array.isArray(j.features)) throw new Error('respuesta sin features');
    byScale.push({ scale, features: j.features });
  }
  return toBrTile(t, byScale);
}
export async function fetchBrPoint(lat: number, lon: number, get = getJson): Promise<GeologyUnit | null> {
  // De la más fina a la más gruesa: la primera que tenga algo en el punto.
  for (const { layer, scale } of [...SGB_LAYERS].reverse()) {
    const j = (await get(sgbUrl(layer, { propertyName: SGB_FIELDS, CQL_FILTER: `INTERSECTS(geom,POINT(${lat} ${lon}))`, count: '1' }))) as { features?: GeoFeature<SgbProps>[] };
    const f = j.features?.[0];
    if (f && (clean(f.properties.nome) || clean(f.properties.sigla))) return brUnit(f.properties, scale);
  }
  return null;
}

// ---- Perú (INGEMMET) ----------------------------------------------------------------------------------------------------------------
export const PE_URL = 'https://geocatmin.ingemmet.gob.pe/arcgis/rest/services/SERV_GEOLOGIA_100K_INTEGRADA/MapServer/6/query';
/**
 * Intermedio que el servidor de INGEMMET no manda: «Sectigo Public Server Authentication CA OV R36», bajado de su propio enlace AIA
 * (http://crt.sectigo.com/SectigoPublicServerAuthenticationCAOVR36.crt) el 2026-12-03; lo firma la raíz «Sectigo Public Server
 * Authentication Root R46», que está en las raíces de Node. Vence el 2036-03-21. SHA-256 65:42:D1:76:…:E7:85:30.
 */
export const SECTIGO_OV_R36 = `-----BEGIN CERTIFICATE-----
MIIGTDCCBDSgAwIBAgIQLBo8dulD3d3/GRsxiQrtcTANBgkqhkiG9w0BAQwFADBf
MQswCQYDVQQGEwJHQjEYMBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYwNAYDVQQD
Ey1TZWN0aWdvIFB1YmxpYyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBSNDYw
HhcNMjEwMzIyMDAwMDAwWhcNMzYwMzIxMjM1OTU5WjBgMQswCQYDVQQGEwJHQjEY
MBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTcwNQYDVQQDEy5TZWN0aWdvIFB1Ymxp
YyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gQ0EgT1YgUjM2MIIBojANBgkqhkiG9w0B
AQEFAAOCAY8AMIIBigKCAYEApkMtJ3R06jo0fceI0M52B7K+TyMeGcv2BQ5AVc3j
lYt76TvHIu/nNe22W/RJXX9rWUD/2GE6GF5x0V4bsY7K3IeJ8E7+KzG/TGboySfD
u+F52jqQBbY62ofhYjMeiAbLI02+FqwHeM8uIrUtcX8b2RCxF358TB0NHVccAXZc
FYgZndZCeXxjuca7pJJ20LLUnXtgXcjAE1vY4WvbReW0W6mkeZyNGdmpTcFs5Y+s
yy6LtE5Zocji9J9NlNnReox2RWVyEXpA1ChZ4gqN+ZpVSIQ0HBorVFbBKyhdZyEX
gZgNSNtBRwxqwIzJePJhYd4ZUhO1vk+/uP3nwDk0p95q/j7naXNCSvESnrHPypaB
WRK066nKfPRPi9m9kIOhMdYfS8giFRTcdgL24Ycilj7ecAK9Trh0VbjwouJ4WH+x
bt47u68ZFCD/ac55I0DNHkCpaPruj6e9Rmr7K46wZDAYXuEAqB7tGG/jd6JAA+H2
O44CV98NRsU213f1kScIZntNAgMBAAGjggGBMIIBfTAfBgNVHSMEGDAWgBRWc1hk
lfmSGrASKgRieaFAFYghSTAdBgNVHQ4EFgQU42Z0u3BojSxdTg6mSo+bNyKcgpIw
DgYDVR0PAQH/BAQDAgGGMBIGA1UdEwEB/wQIMAYBAf8CAQAwHQYDVR0lBBYwFAYI
KwYBBQUHAwEGCCsGAQUFBwMCMBsGA1UdIAQUMBIwBgYEVR0gADAIBgZngQwBAgIw
VAYDVR0fBE0wSzBJoEegRYZDaHR0cDovL2NybC5zZWN0aWdvLmNvbS9TZWN0aWdv
UHVibGljU2VydmVyQXV0aGVudGljYXRpb25Sb290UjQ2LmNybDCBhAYIKwYBBQUH
AQEEeDB2ME8GCCsGAQUFBzAChkNodHRwOi8vY3J0LnNlY3RpZ28uY29tL1NlY3Rp
Z29QdWJsaWNTZXJ2ZXJBdXRoZW50aWNhdGlvblJvb3RSNDYucDdjMCMGCCsGAQUF
BzABhhdodHRwOi8vb2NzcC5zZWN0aWdvLmNvbTANBgkqhkiG9w0BAQwFAAOCAgEA
BZXWDHWC3cubb/e1I1kzi8lPFiK/ZUoH09ufmVOrc5ObYH/XKkWUexSPqRkwKFKr
7r8OuG+p7VNB8rifX6uopqKAgsvZtZsq7iAFw04To6vNcxeBt1Eush3cQ4b8nbQR
MQLChgEAqwhuXp9P48T4QEBSksYav7+aFjNySsLYlPzNqVM3RNwvBdvp6vgDtGwc
xlKQZVuuNVIaoYyls8swhxDeSHKpRdxRauTLZ+pl+wGvy0pnrLEJGSz9mOEmfbod
e/XopR2NGqaHJ6bIjyxPu6UtyQGI26En7UAEozACrHz06Nx2jTAY9E6NeB6XuobE
wLK025ZRmvglcURG1BrV24tGHHTgxCe8M3oGlpUSMTKQ2dkgljZVYt+gKdFtWELZ
MuRdi+X3XsrR8LFz+aLUiDRfQqhmw3RxjIyVKvvu9UPYY1nsvxYmFnUSeM+2q1z/
iPUry+xDY9MC6+IhleKT094VKdFVp7LXH42+wvU+17lRolQ2mK2N/nBLVBwaIhib
QXw4VYKwB86Bc6eS6iqsc94KEgD/U4VsjmgfhK+Xp4NM+VYzTTa3QeV3p8xOM0cw
q1p8oZFA+OBcz3FYWpDIe5j0NWKlw9hXsTyPY/HeZUV59akskSOSRSmDfe8wJDPX
58uB9/7lud0G3x0pxQAcffP0ayKavNwDTw4UfJ34cEw=
-----END CERTIFICATE-----`;
const PE_CA = [...rootCertificates, SECTIGO_OV_R36];

/** GET con las raíces del sistema más el intermedio de INGEMMET (fetch de Node no deja sumar uno). */
function getJsonPe(url: string, timeout = TIMEOUT_MS): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = request(url, { headers: { 'user-agent': UA }, ca: PE_CA, timeout }, (res) => {
      if ((res.statusCode ?? 0) >= 400) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

interface PeProps {
  NAME?: string | null;
  UNIDAD?: string | null;
  DESCRIP?: string | null;
}
/**
 * Edades por el código de la unidad (Carta Geológica Nacional de INGEMMET, probado contra unidades conocidas: Copacabana «PEc» Pérmico,
 * Mitu «PET» Pérmico-Triásico, Kayra «Peo» Eoceno-Oligoceno, Muñani «P» Paleógeno, Rumicolca «NpQ» Plioceno-Cuaternario). Mayúsculas y
 * minúsculas importan: «PE» es Pérmico y «Pe», Paleógeno eoceno; «NP» es Neoproterozoico y «Np», Neógeno plioceno. Las minúsculas que
 * siguen a K, J, T, C, D… («Kis», «Js») son inferior, medio o superior y se ignoran. Un código que no se entiende deja la edad vacía.
 */
const PE_PERIOD: [string, string][] = [
  ['MNP', 'Mesoproterozoico,Neoproterozoico'], ['NP', 'Neoproterozoico'], ['MP', 'Mesoproterozoico'], ['PP', 'Paleoproterozoico'], ['PE', 'Pérmico'], ['Pz', 'Paleozoico'],
  ['Q', 'Cuaternario'], ['N', 'Neógeno'], ['P', 'Paleógeno'], ['K', 'Cretácico'], ['J', 'Jurásico'], ['T', 'Triásico'], ['C', 'Carbonífero'],
  ['D', 'Devónico'], ['S', 'Silúrico'], ['O', 'Ordovícico'],
];
const CENO_EPOCH: Record<string, Record<string, string>> = {
  Q: { h: 'Holoceno', p: 'Pleistoceno' },
  N: { m: 'Mioceno', p: 'Plioceno' },
  P: { p: 'Paleoceno', e: 'Eoceno', o: 'Oligoceno' },
};
export function peAges(name: string): string[] {
  const code = name.trim().split('-')[0] ?? '';
  const out: string[] = [];
  let i = 0;
  while (i < code.length) {
    const hit = PE_PERIOD.find(([k]) => code.startsWith(k, i));
    if (!hit) return [];
    i += hit[0].length;
    let low = '';
    while (i < code.length && /[a-z]/.test(code[i]!)) low += code[i++];
    const epochs = CENO_EPOCH[hit[0]];
    const named = epochs ? [...low].map((c) => epochs[c]).filter((x): x is string => !!x) : [];
    if (epochs && low && named.length !== low.length) return [];
    out.push(...(named.length ? named : hit[1].split(',')));
  }
  return out;
}
export function peUnit(p: PeProps): GeologyUnit | null {
  const code = clean(p.NAME);
  const unit = clean(p.UNIDAD);
  if (!unit) return null;
  const ages = peAges(code);
  return { name: code ? `${unit} (${code})` : unit, litho: clean(p.DESCRIP), from: ages[0] ?? '', to: ages[ages.length - 1] ?? '', scale: 100_000 };
}
export function toPeTile(t: TileId, features: GeoFeature<PeProps>[]): GeologyTile {
  const b = new TileBuilder();
  for (const f of features) {
    const u = peUnit(f.properties);
    if (u) b.add(u, f.geometry);
  }
  return b.tile(t);
}
const PE_FIELDS = 'NAME,UNIDAD,DESCRIP';
export async function fetchPeTile(t: TileId, get = getJsonPe): Promise<GeologyTile> {
  return toPeTile(t, await arcgisQuery<PeProps>(PE_URL, envelope(t), 'esriGeometryEnvelope', PE_FIELDS, get));
}
export async function fetchPePoint(lat: number, lon: number, get = getJsonPe): Promise<GeologyUnit | null> {
  for (const f of await arcgisQuery<PeProps>(PE_URL, `${lon},${lat}`, 'esriGeometryPoint', PE_FIELDS, (u) => get(u, 20_000))) {
    const u = peUnit(f.properties);
    if (u) return u;
  }
  return null;
}

// ---- Todas las fuentes ------------------------------------------------------------------------------------------------------------
export const DETAIL_SOURCES: DetailSource[] = [
  {
    // Primero: en el punto gana la más fina, y la caja de Argentina también toca Chile.
    id: 'CL',
    credit: 'SERNAGEOMIN, Cartas geológicas 1:100.000 y 1:250.000 (Chile), uso no comercial',
    boxes: [[-74.5, -48.2, -67.5, -17.3]],
    nonCommercial: true,
    tile: (t) => clTile(t),
    point: (lat, lon) => clPoint(lat, lon),
  },
  {
    id: 'AR',
    credit: 'SEGEMAR, SIGAM, 1:250.000, CC BY 4.0',
    boxes: [[-74, -56, -53, -21]],
    nonCommercial: false,
    tile: (t) => fetchGeologyTile(t),
    point: (lat, lon) => fetchGeologyPoint(lat, lon),
  },
  {
    id: 'UY',
    credit: 'MIEM-DINAMIGE, Unidades Geológicas 1:500.000 (Uruguay), con atribución',
    boxes: [[-58.6, -35.1, -53, -30]],
    nonCommercial: false,
    tile: (t) => fetchUyTile(t),
    point: (lat, lon) => fetchUyPoint(lat, lon),
  },
  {
    id: 'BR',
    credit: 'SGB (Serviço Geológico do Brasil), Litoestratigrafia 1:1.000.000, 1:250.000 y 1:100.000, con atribución',
    // Las mismas cajas que la base de Brasil en la app (no se meten en Chile ni en Perú).
    boxes: [[-74.1, -11.2, -44, 5.4], [-62, -34, -34.7, -11.2], [-44, -11.2, -34.7, -1]],
    nonCommercial: false,
    tile: (t) => fetchBrTile(t),
    point: (lat, lon) => fetchBrPoint(lat, lon),
  },
  {
    id: 'PE',
    credit: 'INGEMMET, GEOCATMIN, Geología 1:100.000 (Perú), uso no comercial',
    boxes: [[-82, -19, -68, 0.5]],
    nonCommercial: true,
    tile: (t) => fetchPeTile(t),
    point: (lat, lon) => fetchPePoint(lat, lon),
  },
];

export const usableSources = (commercial: boolean, list = DETAIL_SOURCES) => list.filter((s) => !(commercial && s.nonCommercial));
export const inDetailCoverage = (t: TileId, commercial = false, list = DETAIL_SOURCES): boolean => usableSources(commercial, list).some((s) => tileTouches(s, t));

export interface DetailTile extends GeologyTile {
  source: string;
}
/** Junta en una tesela lo de todas las fuentes que la tocan. Si una falla, falla la tesela (así no queda guardada a medias). */
export async function fetchDetailTile(t: TileId, commercial = false, list = DETAIL_SOURCES): Promise<DetailTile> {
  const srcs = usableSources(commercial, list).filter((s) => tileTouches(s, t));
  const parts = await Promise.all(srcs.map((s) => s.tile(t)));
  const units: GeologyUnit[] = [];
  const polys: GeologyTile['polys'] = [];
  const credits: string[] = [];
  parts.forEach((p, i) => {
    if (!p.polys.length) return;
    credits.push(srcs[i]!.credit);
    const base = units.length;
    units.push(...p.units);
    for (const x of p.polys) polys.push({ u: x.u + base, p: x.p });
  });
  return { x: t.x, y: t.y, units, polys, source: credits.join('; ') };
}

/** La unidad en un punto: la fuente más fina que tenga algo ahí (Perú y Brasil 1:100.000 antes que Argentina y Uruguay). */
export async function fetchDetailPoint(lat: number, lon: number, commercial = false, list = DETAIL_SOURCES): Promise<GeologyUnit | null> {
  for (const s of usableSources(commercial, list).filter((x) => pointIn(x, lat, lon))) {
    const u = await s.point(lat, lon);
    if (u) return u;
  }
  return null;
}
