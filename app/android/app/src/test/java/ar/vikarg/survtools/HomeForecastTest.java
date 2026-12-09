package ar.vikarg.survtools;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import android.content.SharedPreferences;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.junit.Test;

/** «Mañana en casa» (resumen del día, etapa 4): elegir el día, el respaldo sin red y la alerta, sin red ni Android. */
public class HomeForecastTest {

    private static final LocalDate MANANA = LocalDate.parse("2026-12-10");
    private static final Instant HASTA = Instant.parse("2026-12-11T03:00:00Z");
    private static final String OM = "{\"daily\":{\"time\":[\"2026-12-09\",\"2026-12-10\",\"2026-12-11\"],"
        + "\"temperature_2m_max\":[30.2,27.6,25],\"temperature_2m_min\":[18,15.4,null]}}";
    private static final String ALERTAS = "{\"alerts\":["
        + "{\"source\":\"SMN\",\"event\":\"Tormentas\",\"severity\":\"Severe\",\"onset\":\"2026-12-10T09:00:00-03:00\",\"expires\":\"2026-12-10T21:00:00-03:00\"},"
        + "{\"source\":\"SMN\",\"event\":\"Viento\",\"severity\":\"Moderate\",\"onset\":\"2026-12-10T12:00:00-03:00\",\"expires\":\"2026-12-11T06:00:00-03:00\"},"
        + "{\"source\":\"SENAMHI_BO\",\"event\":\"Lluvia\",\"severity\":\"Minor\",\"onset\":\"2026-12-12T00:00:00-04:00\",\"expires\":\"2026-12-13T00:00:00-04:00\"}]}";

    private static Prefs prefs() {
        Prefs p = new Prefs();
        p.s.put("lang", "es");
        p.s.put("fcPlace", "Casa");
        p.s.put("fcLine", "Mañana en {place}: mín. {min}, máx. {max}.");
        p.s.put("fcOld", "(pronóstico del {date}, sin conexión)");
        p.s.put("fcAlert", "Alerta: {event} ({source}; informativa){more}.");
        p.s.put("fcAlertMore", " y {n} más");
        p.s.put("fcNoAlert", "Sin alertas oficiales.");
        return p;
    }

    @Test
    public void eligeElDiaDeManana() {
        assertArrayEquals(new double[] { 15.4, 27.6 }, HomeForecast.tomorrowOf(OM, "2026-12-10"), 1e-9);
        // Sin mínima ese día, o sin el día: nada.
        assertNull(HomeForecast.tomorrowOf(OM, "2026-12-11"));
        assertNull(HomeForecast.tomorrowOf(OM, "2026-12-20"));
        assertNull(HomeForecast.tomorrowOf("<html>", "2026-12-10"));
    }

    @Test
    public void textoConPronosticoYAlertas() {
        String t = HomeForecast.compose(prefs(), OM, ALERTAS, MANANA, HASTA);
        // La de Bolivia empieza pasado mañana: no cuenta.
        assertEquals("Mañana en Casa: mín. 15 °C, máx. 28 °C. Alerta: Tormentas (SMN; informativa) y 1 más.", t);
    }

    @Test
    public void sinAlertasLoDiceYSinRespuestaNo() {
        assertEquals("Mañana en Casa: mín. 15 °C, máx. 28 °C. Sin alertas oficiales.", HomeForecast.compose(prefs(), OM, "{\"alerts\":[]}", MANANA, HASTA));
        assertEquals("Mañana en Casa: mín. 15 °C, máx. 28 °C.", HomeForecast.compose(prefs(), OM, null, MANANA, HASTA));
    }

    @Test
    public void sinRedUsaElRespaldoConSuFecha() {
        Prefs p = prefs();
        p.s.put("fcCache", "{\"fetchedLabel\":\"7/12\",\"days\":{\"2026-12-10\":[14,29]}}");
        assertEquals("Mañana en Casa: mín. 14 °C, máx. 29 °C. (pronóstico del 7/12, sin conexión)", HomeForecast.compose(p, null, null, MANANA, HASTA));
        // Sin respaldo de ese día y sin red: nada que decir.
        assertEquals("", HomeForecast.compose(prefs(), null, null, MANANA, HASTA));
    }

    @Test
    public void fahrenheitYSenamhi() {
        Prefs p = prefs();
        p.b.put("fcFahrenheit", true);
        assertEquals("Mañana en Casa: mín. 60 °F, máx. 82 °F.", HomeForecast.compose(p, OM, null, MANANA, HASTA));
        assertEquals("SENAMHI", HomeForecast.sourceName("SENAMHI_PE"));
        assertEquals("Alerta: Lluvia (SENAMHI; informativa).", HomeForecast.alertLine(ALERTAS.replace("Tormentas", "x").replace("2026-12-10T", "2026-12-20T"), Instant.parse("2026-12-13T00:00:00Z"), "Alerta: {event} ({source}; informativa){more}.", "", "", Locale.ROOT));
    }

    /** SharedPreferences en memoria (solo lectura) para las pruebas locales. */
    private static final class Prefs implements SharedPreferences {
        final Map<String, String> s = new HashMap<>();
        final Map<String, Boolean> b = new HashMap<>();

        @Override public Map<String, ?> getAll() { return s; }
        @Override public String getString(String k, String d) { return s.containsKey(k) ? s.get(k) : d; }
        @Override public Set<String> getStringSet(String k, Set<String> d) { return d; }
        @Override public int getInt(String k, int d) { return d; }
        @Override public long getLong(String k, long d) { return d; }
        @Override public float getFloat(String k, float d) { return d; }
        @Override public boolean getBoolean(String k, boolean d) { return b.containsKey(k) ? b.get(k) : d; }
        @Override public boolean contains(String k) { return s.containsKey(k) || b.containsKey(k); }
        @Override public Editor edit() { throw new UnsupportedOperationException(); }
        @Override public void registerOnSharedPreferenceChangeListener(OnSharedPreferenceChangeListener l) {}
        @Override public void unregisterOnSharedPreferenceChangeListener(OnSharedPreferenceChangeListener l) {}
    }
}
