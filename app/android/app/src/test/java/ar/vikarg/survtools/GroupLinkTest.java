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
}
