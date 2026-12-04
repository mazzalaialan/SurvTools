package ar.vikarg.survtools;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class NearbyProbeTest {

    @Test
    public void distanciaEntreDosPuntos() {
        // Un minuto de latitud: unos 1.853 m.
        assertEquals(1853, NearbyProbe.distance(-41.0, -71.0, -41.0 + 1.0 / 60, -71.0), 3);
        assertEquals(0, NearbyProbe.distance(-34.6, -58.4, -34.6, -58.4), 0.001);
    }

    @Test
    public void pideLaConexionSoloElDeNombreMenor() {
        assertTrue(NearbyProbe.shouldRequest("Alan", "Beto"));
        assertFalse(NearbyProbe.shouldRequest("Beto", "Alan"));
        // Nombres iguales: piden los dos (Nearby resuelve el choque).
        assertTrue(NearbyProbe.shouldRequest("moto", "moto"));
    }

    @Test
    public void lineaDelRegistroSinComasEnElDetalle() {
        String l = NearbyProbe.line(0, "desconectado", "Moto, de Alan", 85.4, -1, 72, false, true, 1, "a,b");
        String[] cols = l.split(",", -1);
        assertEquals(NearbyProbe.HEADER.split(",").length, cols.length);
        assertEquals("desconectado", cols[2]);
        assertEquals("Moto; de Alan", cols[3]);
        assertEquals("85", cols[4]);
        assertEquals("", cols[5]);
        assertEquals("72", cols[6]);
        assertEquals("off", cols[7]);
        assertEquals("si", cols[8]);
        assertEquals("a;b", cols[10]);
    }
}
