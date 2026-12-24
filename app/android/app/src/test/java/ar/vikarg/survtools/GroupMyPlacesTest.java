package ar.vikarg.survtools;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/** Igual que places.test.ts: el más cercano a menos de 100 m, y se queda en el de antes hasta los 150 m. */
public class GroupMyPlacesTest {

    private final GroupMyPlaces mine = GroupMyPlaces.parse("casa\t-34.6\t-58.4\tCasa\nclub\t-34.6\t-58.3985\tClub\nrota\tx\t1\tNo\ncorta");

    @Test
    public void enCualEsta() {
        assertEquals(2, mine.places.size());
        assertEquals("casa", mine.placeFor(-34.6005, -58.4, null).id); // 55 m
        assertNull(mine.placeFor(-34.6012, -58.4, null)); // 133 m: no llegó
        assertEquals("casa", mine.placeFor(-34.6012, -58.4, "casa").id); // todavía no se fue
        assertNull(mine.placeFor(-34.6015, -58.4, "casa")); // 167 m: se fue
        assertEquals("casa", mine.placeFor(-34.6, -58.399, "casa").id);
        assertEquals("club", mine.placeFor(-34.6, -58.399, null).id);
        assertEquals("Casa", mine.byId("casa").name);
    }
}
