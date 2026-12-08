package ar.vikarg.survtools;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.time.LocalDate;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** Historial del resumen del día: la racha (la misma cuenta que streakOf en today.ts), completar con Health Connect y la distancia. */
public class DayLogTest {

    private static final LocalDate HOY = LocalDate.parse("2026-12-10");

    @Test
    public void rachaHaciaAtrasDesdeAyer() throws Exception {
        String log = DayLog.put(null, "2026-12-07", 9000, false, 7500);
        log = DayLog.put(log, "2026-12-08", 8000, false, 7500);
        log = DayLog.put(log, "2026-12-09", 7600, true, 7500);
        // Hoy todavía no llegó: cuentan los tres de antes.
        assertEquals(3, DayLog.streak(log, HOY, 4000, 7500));
        // Hoy ya llegó: suma.
        assertEquals(4, DayLog.streak(log, HOY, 7500, 7500));
        // Un día sin la meta corta la racha; un día sin dato también.
        log = DayLog.put(log, "2026-12-08", 7000, false, 7500);
        assertEquals(1, DayLog.streak(log, HOY, 0, 7500));
        assertEquals(0, DayLog.streak(null, HOY, 0, 7500));
        // Cada día con la meta que tenía.
        assertEquals(1, DayLog.streak(DayLog.put(null, "2026-12-09", 5000, false, 5000), HOY, 0, 10000));
    }

    @Test
    public void completarSinPisarLoCerrado() throws Exception {
        String log = DayLog.put(null, "2026-12-09", 3000, true, 7500);
        JSONObject seed = new JSONObject();
        seed.put("2026-12-09", new JSONArray().put(9999).put(7500));
        seed.put("2026-12-08", new JSONArray().put(8000).put(7500));
        String out = DayLog.seed(log, seed);
        JSONObject o = new JSONObject(out);
        assertEquals(3000, o.getJSONArray("2026-12-09").getLong(0));
        assertEquals(8000, o.getJSONArray("2026-12-08").getLong(0));
        assertEquals(0, o.getJSONArray("2026-12-08").getInt(1));
    }

    @Test
    public void distanciaPorLaAltura() {
        // 10.000 pasos con 1,75 m: paso de 0,726 m → 7,26 km.
        assertEquals(7.2625, DailySummary.distanceKm(10000, 175), 1e-9);
        assertTrue(DailySummary.distanceKm(10000, 0) < 0);
    }
}
