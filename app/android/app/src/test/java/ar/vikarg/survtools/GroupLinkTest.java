package ar.vikarg.survtools;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import org.junit.Test;

public class GroupLinkTest {

    @Test
    public void aceptaSoloLosNombresDelDiaDelGrupo() {
        Set<String> accept = new HashSet<>(Arrays.asList("AYER", "HOY", "MANANA"));
        assertEquals("HOY", GroupLink.dayPart("HOY-x7k2"));
        assertTrue(GroupLink.accepted(accept, "HOY-x7k2"));
        assertTrue(GroupLink.accepted(accept, "AYER-0000"));
        assertFalse(GroupLink.accepted(accept, "OTRO-x7k2"));
        // Un teléfono que anuncia el nombre de su dueño, sin el formato del grupo.
        assertFalse(GroupLink.accepted(accept, "Moto de Alan"));
    }

    @Test
    public void pideLaConexionSoloUnoDeLosDos() {
        assertTrue(GroupLink.shouldRequest("HOY-aaaa", "HOY-bbbb"));
        assertFalse(GroupLink.shouldRequest("HOY-bbbb", "HOY-aaaa"));
    }

    @Test
    public void escalaAlModoComunSiElBajoConsumoNoAlcanza() {
        assertFalse(GroupLink.shouldEscalate(true, 0, 100_000, 0)); // nadie a la vista
        assertFalse(GroupLink.shouldEscalate(true, 0, 100_000, 70_000)); // se ve hace 30 s, sin cortes
        assertTrue(GroupLink.shouldEscalate(true, 1, 100_000, 0)); // un corte (un enlace trabado perdió un pedido de ayuda)
        assertTrue(GroupLink.shouldEscalate(true, 0, 100_000, 50_000)); // se ve hace 50 s sin conectar
        assertTrue(GroupLink.shouldEscalate(true, 2, 100_000, 0)); // dos cortes
        assertFalse(GroupLink.shouldEscalate(false, 5, 100_000, 1)); // ya está en el común
    }

    @Test
    public void soloElMenorReintentaEnCadaVuelta() {
        // El menor pide siempre; el mayor recién a los 2 minutos de verlo y de su último intento.
        assertTrue(GroupLink.mayRequest("HOY-aaaa", "HOY-bbbb", 10_000, 0, 5_000));
        assertFalse(GroupLink.mayRequest("HOY-bbbb", "HOY-aaaa", 40_000, 0, 0));
        assertTrue(GroupLink.mayRequest("HOY-bbbb", "HOY-aaaa", 120_000, 0, 0));
        assertFalse(GroupLink.mayRequest("HOY-bbbb", "HOY-aaaa", 200_000, 0, 150_000));
    }
}
