/**
 * Resumen del registro de la prueba de celular a celular (nearby-prueba.csv, lo escribe NearbyProbe.java). Mira solo la última corrida
 * (desde el último «inicio») y responde lo que la etapa 0 quiere saber: hasta qué distancia llegaron los mensajes, a qué distancia se cortó,
 * cuánto tardó en volver, si siguió andando con la pantalla apagada y cuánta batería gastó por hora.
 */

export interface ProbeRow {
  ms: number;
  hora: string;
  evento: string;
  par: string;
  dist: number | null;
  rtt: number | null;
  bateria: number | null;
  pantalla: 'on' | 'off';
  doze: boolean;
  conectados: number;
  detalle: string;
}

export interface Disconnect {
  hora: string;
  /** Distancia del último mensaje antes del corte. */
  dist: number | null;
  /** Segundos sin recibir nada antes de que Nearby avisara el corte. */
  silencio: number | null;
}

export interface PeerSummary {
  name: string;
  /** Pings recibidos de ese teléfono. */
  pings: number;
  pingsPantallaApagada: number;
  pingsDoze: number;
  /** La mayor distancia a la que llegó un mensaje (ping o pong). */
  maxDist: number | null;
  /** El silencio más largo entre dos pings seguidos de ese teléfono, en segundos. */
  maxHueco: number | null;
  rttMediana: number | null;
  cortes: Disconnect[];
  /** Segundos que tardó cada reconexión. */
  reconexiones: number[];
}

export interface ProbeSummary {
  inicio: string;
  fin: string;
  minutos: number;
  modelo: string;
  bateriaInicio: number | null;
  bateriaFin: number | null;
  /** Puntos de batería por hora; null si estuvo cargando o la corrida es muy corta (menos de 10 min). */
  bateriaPorHora: number | null;
  errores: string[];
  reiniciosServicio: number;
  peers: PeerSummary[];
}

const num = (s: string | undefined): number | null => (s === undefined || s === '' || Number.isNaN(Number(s)) ? null : Number(s));

export function parseLog(text: string): ProbeRow[] {
  const rows: ProbeRow[] = [];
  for (const line of text.split('\n')) {
    const [ms = '', hora = '', evento = '', par = '', dist, rtt, bateria, pantalla, doze, conectados, ...rest] = line.split(',');
    if (rest.length === 0 || !/^\d+$/.test(ms)) continue;
    rows.push({
      ms: Number(ms),
      hora,
      evento,
      par,
      dist: num(dist),
      rtt: num(rtt),
      bateria: num(bateria),
      pantalla: pantalla === 'off' ? 'off' : 'on',
      doze: doze === 'si',
      conectados: Number(conectados) || 0,
      detalle: rest.join(','),
    });
  }
  return rows;
}

function detailNumber(detalle: string, key: string): number | null {
  const m = new RegExp(`(?:^| )${key}=(-?\\d+)`).exec(detalle);
  return m ? Number(m[1]) : null;
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const hi = s[mid] ?? 0;
  return s.length % 2 ? hi : Math.round(((s[mid - 1] ?? hi) + hi) / 2);
}

export function summarize(text: string): ProbeSummary | null {
  const all = parseLog(text);
  let from = -1;
  all.forEach((r, i) => {
    if (r.evento === 'inicio') from = i;
  });
  if (from < 0) return null;
  const rows = all.slice(from);
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (!first || !last) return null;
  const minutos = Math.round((last.ms - first.ms) / 60000);
  const bats = rows.filter((r) => r.bateria !== null);
  const batFirst = bats[0];
  const batLast = bats[bats.length - 1];
  const bateriaInicio = batFirst?.bateria ?? null;
  const bateriaFin = batLast?.bateria ?? null;
  const cargando = rows.some((r) => / cargando|^cargando/.test(r.detalle));
  const horas = batFirst && batLast ? (batLast.ms - batFirst.ms) / 3_600_000 : 0;
  const bateriaPorHora =
    !cargando && horas >= 10 / 60 && bateriaInicio !== null && bateriaFin !== null ? Math.round(((bateriaInicio - bateriaFin) / horas) * 10) / 10 : null;

  const byPeer = new Map<string, PeerSummary>();
  const lastPing = new Map<string, number>();
  const rtts = new Map<string, number[]>();
  const peer = (name: string): PeerSummary => {
    let p = byPeer.get(name);
    if (!p) {
      p = { name, pings: 0, pingsPantallaApagada: 0, pingsDoze: 0, maxDist: null, maxHueco: null, rttMediana: null, cortes: [], reconexiones: [] };
      byPeer.set(name, p);
    }
    return p;
  };
  for (const r of rows) {
    if (!r.par) continue;
    if (r.evento === 'ping_rx') {
      const p = peer(r.par);
      p.pings++;
      if (r.pantalla === 'off') p.pingsPantallaApagada++;
      if (r.doze) p.pingsDoze++;
      const prev = lastPing.get(r.par);
      if (prev !== undefined) {
        const gap = Math.round((r.ms - prev) / 1000);
        p.maxHueco = Math.max(p.maxHueco ?? 0, gap);
      }
      lastPing.set(r.par, r.ms);
    }
    if ((r.evento === 'ping_rx' || r.evento === 'pong_rx') && r.dist !== null) {
      const p = peer(r.par);
      p.maxDist = Math.max(p.maxDist ?? 0, r.dist);
    }
    if (r.evento === 'pong_rx' && r.rtt !== null) {
      const list = rtts.get(r.par) ?? [];
      list.push(r.rtt);
      rtts.set(r.par, list);
    }
    if (r.evento === 'desconectado') {
      peer(r.par).cortes.push({ hora: r.hora, dist: r.dist, silencio: detailNumber(r.detalle, 'ultimo_rx_hace_s') });
      // Después de un corte, el hueco hasta el próximo ping no es un silencio de la conexión.
      lastPing.delete(r.par);
    }
    if (r.evento === 'conectado') {
      const s = detailNumber(r.detalle, 'reconexion_s');
      if (s !== null) peer(r.par).reconexiones.push(s);
    }
  }
  for (const [name, list] of rtts) peer(name).rttMediana = median(list);

  return {
    inicio: first.hora,
    fin: last.hora,
    minutos,
    modelo: /modelo=(.*?) android=/.exec(first.detalle)?.[1] ?? '',
    bateriaInicio,
    bateriaFin,
    bateriaPorHora,
    errores: rows.filter((r) => r.evento === 'error' || r.evento === 'conexion_fallo' || r.evento === 'envio_fallo').map((r) => `${r.hora} ${r.evento} ${r.detalle}`),
    reiniciosServicio: rows.filter((r) => r.evento === 'reinicio_servicio').length,
    peers: [...byPeer.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
