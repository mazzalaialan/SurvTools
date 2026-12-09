import { create } from 'zustand';
import { i18n } from '@/core/i18n/i18n';
import { canShowLocal, notificationBackend } from '@/core/notifications/backend';
import { useRecorder } from '@/modules/tracks/recorder';
import { nativeSteps } from '@/modules/tracks/steps';
import { detectVehicle, RESUME_S, resumedOnFootS, watchesVehicle, type VehicleHit } from './vehicle';

/**
 * Vigía del vehículo durante una grabación a pie (pendiente 29, etapa 2). Con cada punto nuevo (cada 15 s como mucho) mira si la persona
 * se subió a un vehículo (`vehicle.ts`); si sí, muestra el cartel en la barra de la grabación y una notificación (con la pantalla apagada
 * el servicio en primer plano sigue mandando posiciones). Sin respuesta sigue grabando: el cuadro de terminar ofrece el recorte igual.
 *
 * - «Terminar y recortar»: abre el cuadro de terminar con el recorte marcado.
 * - «Sigo a pie»: no vuelve a avisar hasta que se mueva otra vez a ritmo de pie y se repita (se guarda por grabación, por si se cierra la app).
 * - «Más tarde»: vuelve a avisar en 10 minutos si sigue en el vehículo.
 */

const CHECK_EVERY_MS = 15_000;
const SNOOZE_MS = 10 * 60_000;
/** Cuánto se mira hacia atrás en cada vuelta (un tramo más viejo ya se habría visto). */
const LOOKBACK_S = 20 * 60;
const STORE = 'vikarg.vehicleWatch';
const TAG = 'vikarg-vehicle';

interface VehicleAlertState {
  trackId: string | null;
  hit: VehicleHit | null;
  /** «Más tarde»: hasta cuándo (ms) no se muestra. */
  snoozeUntil: number;
  /** «Sigo a pie»: desde cuándo (s) se ignora lo anterior. */
  dismissedAtS: number | null;
  /** Se eligió «Terminar y recortar»: el cuadro de terminar trae el recorte marcado. */
  chosen: boolean;
}

export const useVehicleAlert = create<VehicleAlertState>(() => ({ trackId: null, hit: null, snoozeUntil: 0, dismissedAtS: null, chosen: false }));

function loadDismissed(trackId: string): number | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? 'null') as { trackId: string; dismissedAtS: number } | null;
    return v?.trackId === trackId ? v.dismissedAtS : null;
  } catch {
    return null;
  }
}

const hhmm = (s: number) => new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }).format(new Date(s * 1000));

function notify(hit: VehicleHit) {
  if (!canShowLocal()) return;
  void notificationBackend()
    .showLocal({ title: i18n.t('tracks.rec.vehicle.notifTitle'), body: i18n.t('tracks.rec.vehicle.notifBody', { from: hhmm(hit.cutS) }), tag: TAG, url: '#/training/live' })
    .catch(() => undefined);
}

function closeNotice() {
  void notificationBackend()
    .shownByTag(TAG)
    .then((n) => n?.close())
    .catch(() => undefined);
}

/** «Sigo a pie». */
export function dismissVehicle() {
  const { trackId } = useVehicleAlert.getState();
  const nowS = Math.round(Date.now() / 1000);
  if (trackId) localStorage.setItem(STORE, JSON.stringify({ trackId, dismissedAtS: nowS }));
  useVehicleAlert.setState({ hit: null, dismissedAtS: nowS, snoozeUntil: 0, chosen: false });
  closeNotice();
}

/** «Más tarde». */
export function snoozeVehicle() {
  useVehicleAlert.setState({ snoozeUntil: Date.now() + SNOOZE_MS });
  closeNotice();
}

/** «Terminar y recortar» (el cuadro de terminar lo abre quien muestra el cartel). */
export function chooseVehicleCut() {
  useVehicleAlert.setState({ chosen: true, snoozeUntil: 0 });
  closeNotice();
}

/** El tramo a ofrecer al terminar: el del aviso o, si el vigía no llegó a verlo, uno buscado ahora (desde «Sigo a pie», si se eligió). */
export function vehicleCutNow(): VehicleHit | null {
  const a = useVehicleAlert.getState();
  const s = useRecorder.getState();
  const t = s.track;
  if (!t || !watchesVehicle(t.activity) || t.vehicle) return null;
  let hit = a.hit && a.trackId === t.id ? a.hit : null;
  if (!hit) {
    const since = a.dismissedAtS === null ? 0 : resumedOnFootS(t.segments, t.activity, t.stepSamples, a.dismissedAtS);
    hit = since === null ? null : detectVehicle(t.segments, t.activity, t.stepSamples, since);
  }
  return hit && withResume(hit, t.segments, t.activity, t.stepSamples);
}

/** El aviso con la hora en que se bajó y siguió caminando, si ya pasó (lo de después va a ser otra sesión). */
function withResume(hit: VehicleHit, segments: Parameters<typeof resumedOnFootS>[0], kind: Parameters<typeof resumedOnFootS>[1], samples: number[] | undefined): VehicleHit {
  const resumeS = resumedOnFootS(segments, kind, samples, hit.detectedS, RESUME_S);
  return resumeS === null ? hit : { ...hit, resumeS };
}

let lastCheck = 0;
let checking = false;

async function check() {
  const s = useRecorder.getState();
  const track = s.track;
  if (s.status !== 'recording' || !track || track.vehicle || !watchesVehicle(track.activity)) return;
  const a = useVehicleAlert.getState();
  if (a.hit) {
    // ¿Se bajó y sigue caminando? Con la pantalla apagada los pasos no llegan solos: se piden para saberlo.
    if (a.hit.resumeS === undefined) {
      if (nativeSteps.available) await useRecorder.getState().pullSteps();
      const fresh = useRecorder.getState().track;
      if (fresh?.id === track.id && useVehicleAlert.getState().hit === a.hit) {
        const next = withResume(a.hit, fresh.segments, fresh.activity, fresh.stepSamples);
        if (next !== a.hit) useVehicleAlert.setState({ hit: next });
      }
    }
    // «Más tarde» cumplido: vuelve el cartel y la notificación.
    if (a.snoozeUntil && Date.now() >= a.snoozeUntil) {
      useVehicleAlert.setState({ snoozeUntil: 0 });
      notify(useVehicleAlert.getState().hit ?? a.hit);
    }
    return;
  }
  const nowS = Date.now() / 1000;
  let since = nowS - LOOKBACK_S;
  if (a.dismissedAtS !== null) {
    const back = resumedOnFootS(track.segments, track.activity, track.stepSamples, a.dismissedAtS);
    if (back === null) return;
    since = Math.max(since, back);
  }
  if (!detectVehicle(track.segments, track.activity, track.stepSamples, since)) return;
  // Parece: con la pantalla apagada los pasos no se juntan solos, se piden ahora y se confirma con ellos.
  if (nativeSteps.available) await useRecorder.getState().pullSteps();
  const fresh = useRecorder.getState().track;
  if (!fresh || fresh.id !== track.id) return;
  const hit = detectVehicle(fresh.segments, fresh.activity, fresh.stepSamples, since);
  if (!hit) return;
  useVehicleAlert.setState({ hit });
  notify(hit);
}

useRecorder.subscribe((s, prev) => {
  const id = s.status === 'idle' ? null : (s.track?.id ?? null);
  if (id !== useVehicleAlert.getState().trackId) {
    if (useVehicleAlert.getState().hit) closeNotice();
    useVehicleAlert.setState({ trackId: id, hit: null, snoozeUntil: 0, chosen: false, dismissedAtS: id ? loadDismissed(id) : null });
  }
  // Se cambió la actividad (por ejemplo, de caminata a bici): el aviso ya no corresponde.
  if (s.track?.activity !== prev.track?.activity && useVehicleAlert.getState().hit && !watchesVehicle(s.track?.activity)) {
    closeNotice();
    useVehicleAlert.setState({ hit: null, chosen: false });
  }
  if (s.track === prev.track || s.status !== 'recording' || checking || Date.now() - lastCheck < CHECK_EVERY_MS) return;
  lastCheck = Date.now();
  checking = true;
  void check().finally(() => {
    checking = false;
  });
});
