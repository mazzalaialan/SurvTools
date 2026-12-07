/**
 * Boletín de tsunami vigente del Centro de Alerta de Tsunamis del Pacífico (PTWC, NOAA/NWS) en el mapa del clima, junto con los sismos.
 * Lo lee el servidor propio cada 5 minutos (server/src/tsunami/) y lo da en `GET /api/tsunami`: el último mensaje de cada evento del
 * último día que todavía no es el final. En el mapa: el epicentro con ondas del color de la amenaza más alta y los puntos de llegada
 * estimada de la primera ola. Es informativo: el boletín es para las autoridades, que son las que dan la alerta oficial.
 */

/** ⚠ Mismo tipo que `TsunamiBulletin` en server/src/tsunami/ptwc.ts. */
export type TsunamiLevel = 1 | 2 | 3;

export interface TsunamiThreat {
  /** En mayúsculas y en inglés, como el boletín: «CHILE», «PERU». */
  country: string;
  /** 1: de 0,3 a 1 m (o «olas peligrosas posibles»); 2: de 1 a 3 m; 3: más de 3 m. */
  level: TsunamiLevel;
  /** Primer mensaje: olas peligrosas posibles, sin altura pronosticada todavía. */
  possible?: boolean;
  withinKm?: number;
}

export interface TsunamiEta {
  place: string;
  region: string;
  lat: number;
  lon: number;
  /** ms */
  at: number;
}

export interface TsunamiBulletin {
  eventId: string;
  number: number;
  /** ms */
  issuedAt: number;
  final: boolean;
  magnitude?: number;
  lat?: number;
  lon?: number;
  location: string;
  threats: TsunamiThreat[];
  etas: TsunamiEta[];
  url: string;
}

/** Un mensaje sin otro más nuevo durante un día ya no se muestra (igual que el servidor), también lo guardado para ver sin conexión. */
export const TSUNAMI_SHOW_MS = 24 * 3_600_000;

export async function fetchTsunami(serverUrl: string, fetcher: typeof fetch = fetch): Promise<TsunamiBulletin[]> {
  const res = await fetcher(`${serverUrl.replace(/\/+$/, '')}/api/tsunami`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`servidor ${res.status}`);
  const data = (await res.json()) as { bulletins?: TsunamiBulletin[] };
  if (!Array.isArray(data.bulletins)) throw new Error('respuesta inesperada');
  return data.bulletins.filter((b) => b && typeof b.eventId === 'string' && Array.isArray(b.threats) && Array.isArray(b.etas));
}

/** Los vigentes: sin el mensaje final y de menos de un día. */
export function liveTsunami(list: TsunamiBulletin[] | null | undefined, now: number): TsunamiBulletin[] {
  return (list ?? []).filter((b) => !b.final && b.threats.length > 0 && now - b.issuedAt <= TSUNAMI_SHOW_MS);
}

/** La amenaza más alta del boletín (para el color del epicentro). */
export function tsunamiMaxLevel(b: TsunamiBulletin): TsunamiLevel {
  return b.threats.reduce<TsunamiLevel>((m, t) => (t.level > m ? t.level : m), 1);
}

/** Nivel de la amenaza en el país del punto de llegada, o null si el boletín no amenaza ese país (la tabla trae llegadas de toda la cuenca). */
export function etaLevel(b: TsunamiBulletin, eta: TsunamiEta): TsunamiLevel | null {
  return b.threats.find((t) => t.country === eta.region.trim())?.level ?? null;
}

/** Las llegadas que se dibujan: solo las de los países amenazados (la tabla del primer mensaje llega a nombrar decenas de lugares). */
export function threatenedEtas(b: TsunamiBulletin): TsunamiEta[] {
  return b.etas.filter((e) => etaLevel(b, e) !== null);
}
