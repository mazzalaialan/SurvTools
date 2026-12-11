import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AdminNotifier } from '../monitor/sources.ts';
import { DUTY_SOURCES, type DutySource } from './history.ts';
import { MONTH_SOURCES, type MonthSource } from './month.ts';
import { dutyDateAt, TODAY_SOURCES, type TodaySource } from './today.ts';

/**
 * Vigilancia de las farmacias de turno (pedido del dueño, 2026-12-11): si un listado queda desactualizado porque la actualización
 * automática no corrió o falla, se avisa por correo al administrador para revisarlo. Mira lo que quedó en disco, no si la tarea corrió:
 * así también se nota cuando la tarea se cuelga o deja de ejecutarse.
 *
 * - Calendarios del mes (month.ts): el del mes en curso no se armó (desde el día 5) o no se volvió a bajar en más de 2 días de lo previsto.
 * - Listas «solo hoy» (today.ts): no hay lista ni de hoy ni de ayer.
 * - Páginas del día que solo se guardan para deducir el ciclo (history.ts: Morón, Merlo, Moreno): ninguna en los últimos 2 días.
 * - Calendarios de la app (el paquete publicado `pharmacy-duty-AR.json`, que se renueva a mano con tools/pharmacy-duty): vencen en menos
 *   de 21 días o ya vencieron. Los que el servidor reemplaza con su calendario del mes (mismo id) no cuentan.
 *
 * Un problema se avisa si sigue 12 horas después de verlo por primera vez (una fuente recién agregada todavía no corrió; un corte corto
 * se arregla solo). Un solo correo con todo cuando aparece algo nuevo o algo se arregla; el estado queda en `<dataDir>/pharmacy-watch.json` para que un
 * reinicio no repita el aviso.
 */

export interface DutyIssue {
  id: string;
  label: string;
  reason: string;
}

const DAY = 86_400_000;
const fmtDay = (iso: string) => iso.split('-').reverse().join('/');
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const readJson = <T>(file: string): T | null => {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
};

/** Calendarios del mes que no se armaron o que no se actualizan. `errors`: el último error de cada fuente (por id). */
export function monthIssues(dir: string, now: Date, errors: Record<string, string> = {}, sources: MonthSource[] = MONTH_SOURCES): DutyIssue[] {
  const today = dutyDateAt(now, 0);
  const month = today.slice(0, 7);
  const out: DutyIssue[] = [];
  for (const s of sources) {
    const label = `${s.city} (${s.source})`;
    const err = errors[s.id] ? ` Último error: ${errors[s.id]}` : '';
    const prev = readJson<{ fetchedAt?: string }>(join(dir, 'pharmacy-month', `${s.id}-${month}.json`));
    if (!prev) {
      if (Number(today.slice(8)) >= 5) out.push({ id: `month:${s.id}`, label, reason: `no se armó el calendario de ${month}.${err}` });
      continue;
    }
    const age = prev.fetchedAt ? now.getTime() - Date.parse(prev.fetchedAt) : Infinity;
    if (age > ((s.refreshDays ?? 1) + 2) * DAY)
      out.push({ id: `month:${s.id}`, label, reason: `el calendario de ${month} no se actualiza desde ${prev.fetchedAt ? fmtDay(prev.fetchedAt.slice(0, 10)) : 'hace días'}.${err}` });
  }
  return out;
}

/** Listas «solo hoy» sin la de hoy ni la de ayer. */
export function todayIssues(dir: string, now: Date, errors: Record<string, string> = {}, sources: TodaySource[] = TODAY_SOURCES): DutyIssue[] {
  const out: DutyIssue[] = [];
  for (const s of sources) {
    const day = dutyDateAt(now, s.changeHour);
    const last = readJson<{ validFrom?: string }>(join(dir, 'pharmacy-today', `${s.id}.json`))?.validFrom;
    if (last && last >= addDays(day, -1)) continue;
    const err = errors[s.id] ? ` Último error: ${errors[s.id]}` : '';
    out.push({ id: `today:${s.id}`, label: `${s.city} (${s.source})`, reason: `${last ? `la última lista del día es del ${fmtDay(last)}` : 'nunca se armó la lista del día'}.${err}` });
  }
  return out;
}

/** Fuentes del histórico sin lista del día (se guardan para deducir el ciclo): ninguna página guardada en los últimos 2 días. */
export function historyIssues(dir: string, now: Date, errors: Record<string, string> = {}, sources: DutySource[] = DUTY_SOURCES, withToday = new Set(TODAY_SOURCES.map((s) => s.id))): DutyIssue[] {
  const out: DutyIssue[] = [];
  for (const s of sources.filter((x) => !withToday.has(x.id))) {
    const day = dutyDateAt(now, s.changeHour);
    let last = '';
    try {
      last = readdirSync(join(dir, 'pharmacy-history', s.id))
        .map((f) => f.slice(0, 10))
        .filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f))
        .sort()
        .at(-1) ?? '';
    } catch {
      // Nunca se guardó.
    }
    if (last && last >= addDays(day, -1)) continue;
    const err = errors[s.id] ? ` Último error: ${errors[s.id]}` : '';
    out.push({ id: `history:${s.id}`, label: s.name, reason: `${last ? `la última página del día guardada es del ${fmtDay(last)}` : 'nunca se guardó la página del día'} (sirve para armar su calendario).${err}` });
  }
  return out;
}

/** Calendarios del paquete de la app que vencen pronto (o vencieron), salvo los que el servidor arma cada mes. */
export function packIssues(pack: { schemes?: { id: string; city: string; source: string; validTo: string }[] }, now: Date, serverIds = new Set(MONTH_SOURCES.map((s) => s.id)), warnDays = 21): DutyIssue[] {
  const today = dutyDateAt(now, 0);
  const limit = addDays(today, warnDays);
  return (pack.schemes ?? [])
    .filter((s) => !serverIds.has(s.id) && s.validTo <= limit)
    .map((s) => ({
      id: `pack:${s.id}`,
      label: `${s.city} (${s.source})`,
      reason: `${s.validTo < today ? 'el calendario de la app venció' : 'el calendario de la app vence'} el ${fmtDay(s.validTo)}: hay que bajar el nuevo y regenerar el paquete (tools/pharmacy-duty).`,
    }));
}

interface WatchState {
  notified: Record<string, { label: string; reason: string }>;
  /** Cuándo se vio por primera vez cada problema todavía no avisado (ms). */
  seen?: Record<string, number>;
}
const GRACE = 12 * 3_600_000;

export interface DutyWatchOptions {
  /** Últimos errores de las fuentes del mes y de las «solo hoy» (por id), para el correo. */
  monthErrors?: Record<string, string>;
  todayErrors?: Record<string, string>;
  /** El paquete publicado de la app; sin él no se revisan sus vencimientos. */
  packUrl?: string | null;
  fetchImpl?: typeof fetch;
  log?: (msg: string, data?: object) => void;
}

/** Revisa todo y, si apareció algo nuevo o algo volvió a estar al día, manda un correo. Devuelve lo pendiente ahora. */
export async function runDutyWatch(dir: string, now: Date, notifier: AdminNotifier | null, o: DutyWatchOptions = {}): Promise<{ issues: DutyIssue[]; sent: boolean }> {
  const issues = [...monthIssues(dir, now, o.monthErrors), ...todayIssues(dir, now, o.todayErrors), ...historyIssues(dir, now, o.todayErrors)];
  if (o.packUrl) {
    try {
      const res = await (o.fetchImpl ?? fetch)(o.packUrl, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      issues.push(...packIssues((await res.json()) as Parameters<typeof packIssues>[0], now));
    } catch (e) {
      // Sin el paquete no se sabe: no cambia lo ya avisado de los calendarios de la app.
      o.log?.('vigilancia de farmacias: no se pudo leer el paquete de la app', { err: String(e) });
      const prev = readJson<WatchState>(join(dir, 'pharmacy-watch.json'))?.notified ?? {};
      for (const [id, v] of Object.entries(prev)) if (id.startsWith('pack:')) issues.push({ id, ...v });
    }
  }
  const file = join(dir, 'pharmacy-watch.json');
  const state = readJson<WatchState>(file);
  const prev = state?.notified ?? {};
  const seen = Object.fromEntries(issues.filter((i) => !(i.id in prev)).map((i) => [i.id, state?.seen?.[i.id] ?? now.getTime()]));
  const fresh = issues.filter((i) => !(i.id in prev) && now.getTime() - seen[i.id]! >= GRACE);
  const fixed = Object.keys(prev).filter((id) => !issues.some((i) => i.id === id));
  const save = (notified: WatchState['notified']) =>
    writeFileSync(file, JSON.stringify({ notified, seen: Object.fromEntries(Object.entries(seen).filter(([id]) => !(id in notified))) } satisfies WatchState));
  if (!fresh.length && !fixed.length) {
    save(prev);
    return { issues, sent: false };
  }
  // Lo avisado: lo de antes que sigue y lo nuevo; lo que todavía está en espera no va en el correo.
  const shown = issues.filter((i) => i.id in prev || fresh.includes(i));
  const lines = [
    ...(fresh.length ? ['Listados de farmacias de turno para revisar (nuevos):', ...fresh.map((i) => `- ${i.label}: ${i.reason}`), ''] : []),
    ...(shown.length > fresh.length ? ['Siguen pendientes:', ...shown.filter((i) => i.id in prev).map((i) => `- ${i.label}: ${i.reason}`), ''] : []),
    ...(fixed.length ? ['Volvieron a estar al día:', ...fixed.map((id) => `- ${prev[id]!.label}`), ''] : []),
    'Mientras tanto la app muestra lo último que tiene, con el aviso de llamar antes de ir. Te aviso de nuevo cuando cambie algo.',
  ];
  const subject = fresh.length ? `VikArg: ${fresh.length} ${fresh.length === 1 ? 'listado' : 'listados'} de farmacias de turno para revisar` : 'VikArg: listados de farmacias de turno al día';
  let sent = false;
  if (notifier) {
    try {
      await notifier.send(subject, lines.join('\n'));
      sent = true;
    } catch (e) {
      o.log?.('vigilancia de farmacias: no se pudo mandar el correo', { err: String(e) });
      return { issues, sent: false }; // se reintenta en la próxima vuelta
    }
  } else o.log?.('vigilancia de farmacias: correo sin enviar (falta SMTP_URL)', { subject });
  save(Object.fromEntries(shown.map((i) => [i.id, { label: i.label, reason: i.reason }])));
  return { issues, sent };
}
