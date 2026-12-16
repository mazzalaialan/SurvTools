package ar.vikarg.survtools;

/**
 * Detección de una caída o un choque con el acelerómetro (pedido del dueño, 2026-12-16): un golpe fuerte seguido de quietud. Una persona
 * que se cae o un auto que choca dejan el teléfono quieto; si después del golpe se sigue moviendo (correr, saltar, el teléfono que se cayó
 * y se levantó), no cuenta. Lo detectado no sale solo: GroupLinkService pregunta «¿Estás bien?» un minuto antes de avisar al grupo.
 *
 * Lógica pura (muestras de |aceleración| en m/s²), sin Android: se prueba con JUnit. Con el acelerómetro solo no se distingue bien una
 * caída de un choque: es un solo aviso.
 * shortcut: umbrales tomados de la literatura de detección de caídas (golpe > 3,5 g); ajustarlos con pruebas en teléfonos reales.
 */
final class ImpactDetector {

    static final double G = 9.81;
    /** Golpe: más de 3,5 g (correr o saltar dan 2-3 g). */
    static final double IMPACT = 3.5 * G;
    /** Quieto: la aceleración queda cerca de 1 g (solo la gravedad). */
    static final double STILL_TOLERANCE = 0.25 * G;
    /** El golpe se deja asentar (rebotes) y después tiene que quedar quieto este tiempo. */
    static final long SETTLE_MS = 2_000;
    static final long STILL_MS = 10_000;
    /** Después de una detección no se vuelve a detectar en este tiempo. */
    static final long COOLDOWN_MS = 120_000;

    private long impactAt = -1;
    private long lastDetection = Long.MIN_VALUE / 2;

    /** Una muestra (t en ms). true cuando se cumple golpe + quietud: hay que preguntar «¿Estás bien?». */
    boolean feed(long t, double magnitude) {
        if (t - lastDetection < COOLDOWN_MS) return false;
        if (magnitude >= IMPACT) {
            impactAt = t;
            return false;
        }
        if (impactAt < 0 || t - impactAt < SETTLE_MS) return false;
        if (Math.abs(magnitude - G) > STILL_TOLERANCE) {
            impactAt = -1; // se movió: no fue una caída (o se levantó)
            return false;
        }
        if (t - impactAt < SETTLE_MS + STILL_MS) return false;
        impactAt = -1;
        lastDetection = t;
        return true;
    }
}
