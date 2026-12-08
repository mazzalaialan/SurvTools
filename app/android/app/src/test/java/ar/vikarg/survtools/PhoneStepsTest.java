package ar.vikarg.survtools;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** Respaldo del resumen del día: los pasos de hoy con el contador del teléfono y cuál número va a la notificación. */
public class PhoneStepsTest {

    @Test
    public void pasosDeHoyContraElPuntoDePartida() {
        assertEquals(1200, PhoneSteps.stepsToday("2026-12-08", "2026-12-08", 50000, 51200));
        // El teléfono se reinició en el día: el contador volvió a cero y se cuenta desde ahí.
        assertEquals(300, PhoneSteps.stepsToday("2026-12-08", "2026-12-08", 50000, 300));
        // Punto de partida de otro día o sin lectura: no hay dato.
        assertEquals(-1, PhoneSteps.stepsToday("2026-12-08", "2026-12-07", 50000, 51200));
        assertEquals(-1, PhoneSteps.stepsToday("2026-12-08", null, 0, 51200));
        assertEquals(-1, PhoneSteps.stepsToday("2026-12-08", "2026-12-08", 50000, -1));
    }

    @Test
    public void healthConnectPrimeroYElTelefonoDeRespaldo() {
        assertArrayEquals(new long[] { 8000, 0 }, PhoneSteps.choose(8000, 6000));
        // Health Connect en 0 (reloj sin sincronizar) o con error: el teléfono.
        assertArrayEquals(new long[] { 6000, 1 }, PhoneSteps.choose(0, 6000));
        assertArrayEquals(new long[] { 6000, 1 }, PhoneSteps.choose(-1, 6000));
        assertArrayEquals(new long[] { 0, 1 }, PhoneSteps.choose(-1, 0));
        // Los dos sin nada: el resultado de Health Connect (0 no avisa; -1 avisa que no se pudo).
        assertArrayEquals(new long[] { 0, 0 }, PhoneSteps.choose(0, -1));
        assertArrayEquals(new long[] { 0, 0 }, PhoneSteps.choose(0, 0));
        assertArrayEquals(new long[] { -1, 0 }, PhoneSteps.choose(-1, -1));
    }
}
