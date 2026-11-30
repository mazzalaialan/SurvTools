import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.ts';

/**
 * Modelos de voz de Vosk para responder la guía de primeros auxilios (un ZIP por idioma, descarga aparte en la app): el servidor propio
 * los sirve desde VOICE_MODELS_DIR y la app usa el sitio oficial de Alpha Cephei solo como respaldo (filosofía: lo propio primero).
 *
 * - `GET /api/voice/index.json`: peso y sha256 de cada modelo que hay (la app verifica el archivo al terminar).
 * - `GET /api/voice/<archivo>.zip`: el ZIP, con `Range` para retomar una descarga cortada.
 *
 * **Límite de ancho de banda** (decisión del dueño, 2026-11-29: el servidor sale por una conexión hogareña): cada IP puede EMPEZAR
 * VOICE_PER_IP_PER_DAY descargas por día (retomar con `Range` no cuenta), y entre todos no se sirven más de VOICE_DAILY_MB por día.
 * Pasado cualquiera de los dos responde 429 con `Retry-After`, y la app baja el modelo del sitio oficial. Contadores en memoria (un
 * reinicio los pone en cero: alcanza para un tope de cuidado).
 */
export const VOICE_FILES = new Set(['vosk-model-small-es-0.42.zip']);

const DAY = 24 * 60 * 60 * 1000;

export function createVoiceLimiter(perIpPerDay: number, dailyBytes: number, now: () => number = Date.now) {
  let windowStart = now();
  let bytes = 0;
  const starts = new Map<string, number>();
  const roll = () => {
    if (now() - windowStart >= DAY) {
      windowStart = now();
      bytes = 0;
      starts.clear();
    }
  };
  const retryAfter = () => Math.max(1, Math.ceil((windowStart + DAY - now()) / 1000));
  return {
    /** ¿Se puede servir? `fresh`: empieza una descarga (cuenta para la IP). Devuelve segundos de espera o null. */
    take(ip: string, size: number, fresh: boolean): number | null {
      roll();
      if (bytes + size > dailyBytes) return retryAfter();
      if (fresh) {
        const n = starts.get(ip) ?? 0;
        if (n >= perIpPerDay) return retryAfter();
        starts.set(ip, n + 1);
      }
      bytes += size;
      return null;
    },
    servedBytes: () => (roll(), bytes),
  };
}

/** `bytes=N-` o `bytes=N-M` → [inicio, fin] dentro del archivo; null si no se entiende (se sirve entero). */
export function parseRange(header: string | undefined, size: number): [number, number] | null {
  const m = /^bytes=(\d+)-(\d*)$/.exec(header ?? '');
  if (!m) return null;
  const start = Number(m[1]);
  const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : null;
}

export function voiceRoutes(app: FastifyInstance, config: Config): void {
  const limiter = createVoiceLimiter(config.voicePerIpPerDay, config.voiceDailyMb * 1024 * 1024);
  const hashes = new Map<string, { mtimeMs: number; size: number; sha256: string }>();

  async function info(file: string) {
    const path = join(config.voiceModelsDir!, file);
    const st = await stat(path);
    let h = hashes.get(file);
    if (!h || h.mtimeMs !== st.mtimeMs || h.size !== st.size) {
      const hash = createHash('sha256');
      await new Promise<void>((ok, fail) => createReadStream(path).on('data', (c) => hash.update(c)).on('end', () => ok()).on('error', fail));
      h = { mtimeMs: st.mtimeMs, size: st.size, sha256: hash.digest('hex') };
      hashes.set(file, h);
    }
    return { path, ...h };
  }

  app.get('/api/voice/index.json', async (_req, reply) => {
    if (!config.voiceModelsDir) return reply.code(404).send({ error: 'not-found' });
    const files: Record<string, { bytes: number; sha256: string }> = {};
    for (const f of VOICE_FILES) {
      try {
        const i = await info(f);
        files[f] = { bytes: i.size, sha256: i.sha256 };
      } catch {
        /* no está: no figura */
      }
    }
    return reply.header('cache-control', 'no-cache').send({ files });
  });

  app.get<{ Params: { file: string } }>('/api/voice/:file', async (req, reply) => {
    const { file } = req.params;
    if (!config.voiceModelsDir || !VOICE_FILES.has(file)) return reply.code(404).send({ error: 'not-found' });
    let i;
    try {
      i = await info(file);
    } catch {
      return reply.code(404).send({ error: 'not-found' });
    }
    const range = parseRange(req.headers.range, i.size);
    const length = range ? range[1] - range[0] + 1 : i.size;
    // Una descarga nueva es la que empieza del principio; retomar desde la mitad no cuenta para la IP (sí para los MB del día).
    const wait = limiter.take(req.ip, length, !range || range[0] === 0);
    if (wait !== null) return reply.header('retry-after', String(wait)).code(429).send({ error: 'too-many-requests' });
    reply.header('content-type', 'application/zip').header('accept-ranges', 'bytes').header('content-length', String(length)).header('etag', `"${i.sha256}"`).header('cache-control', 'public, max-age=86400');
    if (range) {
      reply.code(206).header('content-range', `bytes ${range[0]}-${range[1]}/${i.size}`);
      return reply.send(createReadStream(i.path, { start: range[0], end: range[1] }));
    }
    return reply.send(createReadStream(i.path));
  });
}
