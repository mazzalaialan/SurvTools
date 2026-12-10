import { DRY_RESET_MS, type RainEpisode } from './rainEpisode';

/**
 * Episodios de lluvia de la app abierta, guardados en este dispositivo. Antes vivían solo en memoria: cada vez que se abría la app durante una
 * lluvia ya avisada, la primera revisión la tomaba como nueva y volvía a sonar. Solo se guarda el identificador del lugar, el nivel avisado y
 * las horas (nada de nombres ni coordenadas). Un episodio que nadie revisó en `DRY_RESET_MS` (3 horas) se descarta al leerlo: no se sabe si
 * siguió lloviendo y, si quedara, una lluvia nueva días después no se avisaría.
 */

const KEY = 'vikarg.rainEpisodes';

interface Stored extends RainEpisode {
  /** Última revisión (ms). */
  seenAt: number;
}

function readStored(): Record<string, Stored> {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Stored>) : {};
  } catch {
    // Sin almacenamiento o con algo roto: se arranca de cero, como antes.
    return {};
  }
}

/** Los episodios vigentes (revisados hace menos de 3 horas). */
export function loadEpisodes(now: number): Map<string, RainEpisode> {
  const episodes = new Map<string, RainEpisode>();
  for (const [id, e] of Object.entries(readStored())) {
    if (typeof e?.seenAt === 'number' && now - e.seenAt < DRY_RESET_MS) episodes.set(id, { level: e.level, drySince: e.drySince });
  }
  return episodes;
}

/** Guarda lo que quedó de un lugar recién revisado (null = sin episodio). Los vencidos se limpian de paso. */
export function saveEpisode(placeId: string, episode: RainEpisode | null, now: number): void {
  const stored = Object.fromEntries(Object.entries(readStored()).filter(([, e]) => typeof e?.seenAt === 'number' && now - e.seenAt < DRY_RESET_MS));
  if (episode) stored[placeId] = { ...episode, seenAt: now };
  else delete stored[placeId];
  try {
    if (Object.keys(stored).length) localStorage.setItem(KEY, JSON.stringify(stored));
    else localStorage.removeItem(KEY);
  } catch {
    // Sin almacenamiento: vale mientras la app siga abierta.
  }
}
