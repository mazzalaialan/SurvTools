package ar.vikarg.survtools;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class GroupPlacesTest {
    private static final String TEXT = String.join("\n",
            "t\t-34.59\t-58.637\tHurlingham, Buenos Aires",
            "t\t-32.89\t-68.83\tMendoza, Mendoza",
            "a\t-34.81704\t-58.53962\tAeropuerto Internacional Ministro Pistarini\tEZE",
            "b\t-32.8946\t-68.8311\tTerminal de Ómnibus Mendoza",
            "f\t-34.6\t-58.64",
            "basura sin campos",
            "x\tno\tnúmero");

    @Test
    public void buscaElMasCercanoDeCadaTipo() {
        GroupPlaces g = GroupPlaces.parse(TEXT);
        assertEquals("Hurlingham, Buenos Aires", g.nearest(GroupPlaces.TOWN, -34.6, -58.65, 30_000).name);
        assertEquals("EZE", g.nearest(GroupPlaces.AIRPORT, -34.82, -58.54, 3000).code);
        assertEquals("Terminal de Ómnibus Mendoza", g.nearest(GroupPlaces.TERMINAL, -32.8948, -68.8313, 300).name);
        // Fuera del radio: nada.
        assertNull(g.nearest(GroupPlaces.AIRPORT, -32.89, -68.83, 3000));
        assertNull(g.nearest(GroupPlaces.FUEL, -34.59, -58.637, 150));
    }

    @Test
    public void paisElegido() {
        assertEquals("AR", GroupPlaces.parse("h\tAR\n" + TEXT).home);
        assertEquals("", GroupPlaces.parse(TEXT).home);
    }

    @Test
    public void textoVacio() {
        assertEquals(true, GroupPlaces.parse("").isEmpty());
    }
}
