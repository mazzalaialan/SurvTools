import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.ts';

/**
 * Paquetes de datos regenerados por el servidor cada mes
 * (server/src/data/update-data.sh): `GET /api/data/:file`. La app usa la copia
 * del servidor si es más nueva que la que trae (campo `generatedAt`).
 * Solo estos archivos: nada de rutas arbitrarias.
 */
/** Servicios para "Buscar cercanos" (tools/services-data): un archivo por categoría y país. */
const SERVICE_CATEGORIES = ['fuel', 'tyres', 'repair', 'pharmacy', 'aed', 'vet', 'water', 'shelter', 'atm', 'nautical', 'hunting', 'transport'];
/** Brasil va por sectores (macrorregiones del IBGE): `BR-<sector>.json`, `parks-BR-<sector>.json` y `<categoría>-BR-<sector>.json`. */
const BR_SECTORS = ['sul', 'sudeste', 'centro-oeste', 'nordeste', 'norte'].map((s) => `BR-${s}`);
const SERVICE_COUNTRIES = ['AR', 'CL', 'UY', 'BO', 'PE', 'PY', ...BR_SECTORS];
/**
 * Calles y cruces para el buscador del mapa (tools/osm-index/streets.sh, descarga opcional por provincia): `streets-<PAÍS>.json` con la
 * lista y el peso de cada provincia o región, y `streets-<ISO 3166-2>.json` de cada una. Códigos de las relaciones admin_level=4 de OSM.
 */
export const STREET_REGIONS: Record<string, string[]> = {
  AR: 'A B C D E F G H J K L M N P Q R S T U V W X Y Z'.split(' '),
  CL: 'AI AN AP AR AT BI CO LI LL LR MA ML NB RM TA VS'.split(' '),
  UY: 'AR CA CL CO DU FD FS LA MA MO PA RN RO RV SA SJ SO TA TT'.split(' '),
  PY: '1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 19 ASU'.split(' '),
  BO: 'B C H L N O P S T'.split(' '),
  PE: 'AMA ANC APU ARE AYA CAJ CAL CUS HUC HUV ICA JUN LAL LAM LIM LOR MDD MOQ PAS PIU PUN SAM TAC TUM UCA'.split(' '),
  // Brasil por estado (no por sector: São Paulo solo pesa 45 MB).
  BR: 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' '),
};
/**
 * Rutas en auto sin conexión (tools/route-graph/routes.sh, descarga opcional por zona): `routes-<PAÍS>.json` con la lista y
 * `routes-<PAÍS>-<ZONA>.bin`, el grafo binario de cada zona. AMBA (Ciudad de Buenos Aires y conurbano) y cada provincia por su código ISO sin «AR-» (zone.mjs).
 */
export const ROUTE_ZONES: Record<string, string[]> = { AR: ['RED', 'AMBA', ...'B K H U X W E P Y L F M N Q R A J D Z S G V T'.split(' ')] };
export const DATA_FILES = new Set([
  // Datos de emergencia de Argentina (la app trae una copia y usa esta si es más nueva) y repetidoras de Chile (SUBTEL).
  'emergency-AR.json',
  'repeaters-CL.json',
  ...BR_SECTORS.flatMap((cc) => [`${cc}.json`, `parks-${cc}.json`]),
  'CL.json',
  'UY.json',
  'BO.json',
  'PE.json',
  'PY.json',
  'parks-CL.json',
  'parks-AR.json',
  'parks-BO.json',
  'parks-PE.json',
  'parks-PY.json',
  'parks-UY.json',
  ...SERVICE_CATEGORIES.flatMap((c) => SERVICE_COUNTRIES.map((cc) => `${c}-${cc}.json`)),
  // Senderos, vías de tren y subte (el grupo detecta quién va en tren) y cerros, volcanes, pasos, glaciares y lagos de OpenStreetMap (buscador del mapa), por país y por sector de Brasil: los arma
  // update-maps.sh (countries.sh y brazil.sh); la app trae una copia y usa esta si es más nueva.
  ...SERVICE_COUNTRIES.flatMap((a) => [`trails-${a}.json`, `geo-${a}.json`, `rails-${a}.json`]),
  // Pasos internacionales oficiales de Argentina (Ministerio de Seguridad Nacional, CC BY 4.0): tools/emergency-data/passes-ar.mjs.
  'passes-AR.json',
  // Catálogos de Radio AM/FM (Radio Browser y los registros oficiales de emisoras): tools/radio-data/build.mjs.
  ...['AR', 'CL', 'UY', 'PY', 'BO', 'PE', 'BR'].map((cc) => `radio-${cc}.json`),
  ...Object.entries(STREET_REGIONS).flatMap(([cc, regions]) => [`streets-${cc}.json`, ...regions.map((r) => `streets-${cc}-${r}.json`)]),
  ...Object.entries(ROUTE_ZONES).flatMap(([cc, zones]) => [`routes-${cc}.json`, ...zones.map((z) => `routes-${cc}-${z}.bin`)]),
]);

const isBinary = (file: string) => file.endsWith('.bin');

/** Fecha de generación (`generatedAt`, AAAA-MM-DD) de un paquete; vacía si no la tiene. */
export function generatedAtOf(json: string): string {
  try {
    const d = JSON.parse(json) as { generatedAt?: unknown };
    return d && typeof d === 'object' && typeof d.generatedAt === 'string' ? d.generatedAt : '';
  } catch {
    return '';
  }
}

export function dataRoutes(app: FastifyInstance, config: Config): void {
  // Qué leyó de cada archivo (por fecha de modificación y peso): los paquetes son de cientos de KB y se regeneran cada mes.
  const seen = new Map<string, { mtimeMs: number; bytes: number; date: string }>();

  /**
   * `GET /api/data/index.json`: fecha y peso de cada paquete que tiene el servidor, para que el teléfono baje solo los que cambiaron
   * (app/src/modules/emergency/dataFile.ts). Mismo formato que `public/data/index.json` de la app.
   */
  app.get('/api/data/index.json', async (_req, reply) => {
    if (!config.dataPacksDir) return reply.code(404).send({ error: 'not-found' });
    const files: Record<string, { date: string; bytes: number }> = {};
    for (const file of [...DATA_FILES].sort()) {
      const path = join(config.dataPacksDir, file);
      try {
        const st = await stat(path);
        let hit = seen.get(file);
        if (!hit || hit.mtimeMs !== st.mtimeMs || hit.bytes !== st.size) {
          // Los binarios no traen fecha adentro: la app la toma de su lista (routes-<PAÍS>.json).
          hit = { mtimeMs: st.mtimeMs, bytes: st.size, date: isBinary(file) ? '' : generatedAtOf(await readFile(path, 'utf8')) };
          seen.set(file, hit);
        }
        files[file] = { date: hit.date, bytes: hit.bytes };
      } catch {
        /* el servidor no tiene ese paquete: no figura */
      }
    }
    return reply.header('cache-control', 'no-cache').send({ files });
  });

  // Binarios comprimidos una vez por versión del archivo: Caddy solo comprime texto y el grafo de AMBA pesa 10 MB (4,8 MB con gzip).
  const gzipped = new Map<string, { mtimeMs: number; body: Buffer }>();

  app.get<{ Params: { file: string } }>('/api/data/:file', async (req, reply) => {
    const { file } = req.params;
    if (!config.dataPacksDir || !DATA_FILES.has(file)) return reply.code(404).send({ error: 'not-found' });
    if (isBinary(file)) {
      const path = join(config.dataPacksDir, file);
      let hit = gzipped.get(file);
      try {
        const st = await stat(path);
        if (!hit || hit.mtimeMs !== st.mtimeMs) {
          hit = { mtimeMs: st.mtimeMs, body: gzipSync(await readFile(path)) };
          gzipped.set(file, hit);
        }
      } catch {
        return reply.code(404).send({ error: 'not-found' });
      }
      return reply.header('content-type', 'application/octet-stream').header('content-encoding', 'gzip').header('cache-control', 'no-cache').send(hit.body);
    }
    let body: Buffer;
    try {
      body = await readFile(join(config.dataPacksDir, file));
    } catch {
      return reply.code(404).send({ error: 'not-found' });
    }
    return reply.header('content-type', 'application/json; charset=utf-8').header('cache-control', 'no-cache').send(body);
  });
}
