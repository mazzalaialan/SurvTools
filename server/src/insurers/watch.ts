import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AdminNotifier } from '../monitor/sources.ts';

/**
 * Vigilancia de los teléfonos oficiales de obras sociales y prepagas (`insurers-AR.json`, pedido del dueño, 2026-12-26), con el mismo
 * correo que la de farmacias. Una vez por semana, a ritmo bajo, abre cada página fuente y comprueba que cada número siga figurando,
 * comparando solo los dígitos (la página cambia por cualquier cosa). Avisa si un número ya no figura, si la página no responde en
 * varias revisiones seguidas o si un número lleva más de 6 meses sin que una persona lo revise. Nunca cambia un número: avisa, una
 * persona lo revisa y recién ahí se corrige el paquete. Una página que responde pero no se deja leer desde el servidor (se arma con
 * JavaScript o rechaza a los robots) queda «para revisar a mano», no como caída.
 *
 * Límite: detecta que un número desaparece de la página oficial, no que la página quedó vieja ni que nadie atiende.
 */

export interface InsurerPhone {
  id: string;
  label: string;
  number: string;
  dial: string;
  source: string;
  checkedAt: string;
}
export interface InsurerPack {
  insurers: { id: string; name: string; phones: InsurerPhone[] }[];
}
export interface InsurerIssue {
  id: string;
  text: string;
}

const DAY = 86_400_000;
export const WATCH_EVERY_MS = 7 * DAY;
/** Revisiones seguidas con error antes de avisar que la página no responde. */
export const DOWN_AFTER = 3;
export const STALE_DAYS = 183;
const UA = { 'user-agent': 'VikArg/1.0 (+https://github.com/mazzalaialan/SurvTools)' };
const fmtDay = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

/**
 * Las tiras de dígitos de una página: cifras separadas por espacios, guiones, puntos, barras o paréntesis cuentan como un solo número. Los
 * enlaces «tel:» también (hay números que solo están en una imagen con su enlace).
 */
export function digitRuns(html: string): string[] {
  const text = html.replace(/href=["']tel:([^"']*)["']/gi, '> $1 <').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;|\u00a0/g, ' ');
  return (text.match(/\d(?:[\s\-.()/]{0,3}\d)*/g) ?? []).map((r) => r.replace(/\D/g, ''));
}

/** Si el número figura en la página: sus dígitos dentro de una tira (un «011» de adelante puede faltar: «4321-3888»). */
export function phoneOnPage(dial: string, runs: string[]): boolean {
  const d = dial.replace(/\D/g, '');
  const options = d.startsWith('011') && d.length > 9 ? [d, d.slice(3)] : [d];
  return runs.some((r) => options.some((o) => r.includes(o)));
}

interface PageState {
  failures: number;
  lastError?: string;
}
interface WatchState {
  lastRun?: number;
  pages: Record<string, PageState>;
  notified: Record<string, string>;
}

const readState = (file: string): WatchState => {
  try {
    return { pages: {}, notified: {}, ...(JSON.parse(readFileSync(file, 'utf8')) as Partial<WatchState>) };
  } catch {
    return { pages: {}, notified: {} };
  }
};

export interface InsurerWatchOptions {
  fetchImpl?: typeof fetch;
  /** Pausa entre páginas (ritmo bajo). */
  pauseMs?: number;
  /** Correr aunque no haya pasado la semana. */
  force?: boolean;
  log?: (msg: string, data?: object) => void;
}

/** Revisa las fuentes del paquete (si pasó la semana) y manda un correo si apareció algo nuevo o algo se arregló. */
export async function runInsurerWatch(
  dir: string,
  packUrl: string,
  now: Date,
  notifier: AdminNotifier | null,
  o: InsurerWatchOptions = {},
): Promise<{ ran: boolean; issues: InsurerIssue[]; sent: boolean }> {
  const file = join(dir, 'insurers-watch.json');
  const state = readState(file);
  if (!o.force && state.lastRun && now.getTime() - state.lastRun < WATCH_EVERY_MS) return { ran: false, issues: [], sent: false };
  const f = o.fetchImpl ?? fetch;
  const res = await f(packUrl, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`paquete de obras sociales: HTTP ${res.status}`);
  const pack = (await res.json()) as InsurerPack;

  const issues: InsurerIssue[] = [];
  const bySource = new Map<string, { insurer: string; phone: InsurerPhone }[]>();
  for (const i of pack.insurers)
    for (const p of i.phones) {
      bySource.set(p.source, [...(bySource.get(p.source) ?? []), { insurer: i.name, phone: p }]);
      if (now.getTime() - Date.parse(`${p.checkedAt}T00:00:00Z`) > STALE_DAYS * DAY)
        issues.push({ id: `stale:${p.id}`, text: `${i.name}, ${p.label} (${p.number}): lleva más de 6 meses sin revisión de una persona (la última, el ${fmtDay(p.checkedAt)}).` });
    }

  const pages: Record<string, PageState> = {};
  let first = true;
  for (const [url, phones] of bySource) {
    if (!first && o.pauseMs) await new Promise((r) => setTimeout(r, o.pauseMs));
    first = false;
    const who = [...new Set(phones.map((p) => p.insurer))].join(', ');
    let html: string;
    try {
      const r = await f(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(30_000) });
      // Rechaza a los robots: se la revisa a mano (no es una caída).
      if ([401, 403, 429].includes(r.status)) {
        issues.push({ id: `manual:${url}`, text: `${who}: ${url} no se deja leer desde el servidor (HTTP ${r.status}); revisá sus números a mano.` });
        continue;
      }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      html = await r.text();
    } catch (e) {
      const prev = state.pages[url]?.failures ?? 0;
      pages[url] = { failures: prev + 1, lastError: String(e instanceof Error ? e.message : e).slice(0, 200) };
      if (prev + 1 >= DOWN_AFTER) issues.push({ id: `down:${url}`, text: `${who}: ${url} no responde desde hace ${prev + 1} revisiones semanales. Último error: ${pages[url]!.lastError}` });
      continue;
    }
    const runs = digitRuns(html);
    const missing = phones.filter((p) => !phoneOnPage(p.phone.dial, runs));
    if (missing.length === phones.length) {
      // Ninguno: la página se arma con JavaScript (o cambió entera). Se la revisa a mano.
      issues.push({ id: `manual:${url}`, text: `${who}: en ${url} no se encontró ningún número desde el servidor (puede armarse con JavaScript); revisalos a mano.` });
      continue;
    }
    for (const m of missing)
      issues.push({ id: `missing:${m.phone.id}`, text: `${m.insurer}, ${m.phone.label}: el ${m.phone.number} ya no figura en ${url}. No se cambió nada: revisalo y corregí insurers-AR.json.` });
  }

  const prev = state.notified;
  const fresh = issues.filter((i) => !(i.id in prev));
  const fixed = Object.keys(prev).filter((id) => !issues.some((i) => i.id === id));
  const save = (notified: Record<string, string>) => writeFileSync(file, JSON.stringify({ lastRun: now.getTime(), pages, notified } satisfies WatchState));
  if (!fresh.length && !fixed.length) {
    save(prev);
    return { ran: true, issues, sent: false };
  }
  const lines = [
    ...(fresh.length ? ['Teléfonos de obras sociales para revisar (nuevos):', ...fresh.map((i) => `- ${i.text}`), ''] : []),
    ...(issues.length > fresh.length ? ['Siguen pendientes:', ...issues.filter((i) => i.id in prev).map((i) => `- ${i.text}`), ''] : []),
    ...(fixed.length ? ['Ya no hacen falta revisar:', ...fixed.map((id) => `- ${prev[id]}`), ''] : []),
    'Ningún número se cambió solo: la app sigue mostrando los del paquete hasta que lo corrijas. Te aviso de nuevo cuando cambie algo.',
  ];
  const subject = fresh.length ? `VikArg: ${fresh.length} ${fresh.length === 1 ? 'teléfono' : 'teléfonos'} de obras sociales para revisar` : 'VikArg: teléfonos de obras sociales al día';
  let sent = false;
  if (notifier) {
    try {
      await notifier.send(subject, lines.join('\n'));
      sent = true;
    } catch (e) {
      o.log?.('vigilancia de obras sociales: no se pudo mandar el correo', { err: String(e) });
      writeFileSync(file, JSON.stringify({ lastRun: state.lastRun, pages: state.pages, notified: prev } satisfies WatchState)); // se reintenta en la próxima vuelta
      return { ran: true, issues, sent: false };
    }
  } else o.log?.('vigilancia de obras sociales: correo sin enviar (falta SMTP_URL)', { subject });
  save(Object.fromEntries(issues.map((i) => [i.id, i.text])));
  return { ran: true, issues, sent };
}
