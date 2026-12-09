package ar.vikarg.survtools;

import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Resumen del día, etapa 4 (pedido del dueño, 2026-12-08): «Mañana en casa», la mínima y la máxima de mañana en el waypoint con el rol
 * «Casa» y la alerta oficial vigente ahí. Decisión del dueño (2026-12-09): se baja a la hora del aviso, porque a esa hora la app suele estar
 * cerrada y su pronóstico guardado está cifrado. Primero el servidor propio (copia de Open-Meteo y alertas), después el Open-Meteo público.
 * Sin red, el último pronóstico que dejó la app al abrirse (`fcCache`), con la fecha de cuándo se bajó; sin nada, no se dice nada del clima.
 *
 * La app deja todo armado en configure (DailySummaryPlugin): las direcciones con el punto ya redondeado a ~1 km (`fcUrls`, `fcAlertsUrl`),
 * el nombre del lugar y los textos traducidos. Acá no hay reglas de la app: solo se baja, se elige el día y se completan los textos.
 * Las alertas son informativas, nunca oficiales (aclaración exigida por el SMN: va en el texto).
 */
final class HomeForecast {

    /** Cada pedido; los dos van en paralelo con la lectura de pasos y el receptor tiene unos 10 s en total. */
    private static final int TIMEOUT_MS = 3500;
    /** Lo más que se espera al pronóstico después de tener los pasos. */
    static final long WAIT_MS = 7000;

    private HomeForecast() {}

    /** Lo que se pudo bajar: el JSON de Open-Meteo y el de /api/alerts/at (null si no se pudo). */
    static final class Fetched {
        final String forecast, alerts;

        Fetched(String forecast, String alerts) {
            this.forecast = forecast;
            this.alerts = alerts;
        }
    }

    static boolean enabled(SharedPreferences p) {
        return p.getBoolean("fcOn", false) && !p.getString("fcUrls", "").isEmpty();
    }

    /** Arranca las descargas (o nada, si está apagado). */
    static Future<Fetched> start(SharedPreferences p) {
        if (!enabled(p)) return null;
        String urls = p.getString("fcUrls", "[]"), alertsUrl = p.getString("fcAlertsUrl", "");
        ExecutorService ex = Executors.newFixedThreadPool(2);
        Future<String> alerts = alertsUrl.isEmpty() ? null : ex.submit(() -> get(alertsUrl));
        Future<Fetched> out = ex.submit(() -> {
            String forecast = null;
            try {
                JSONArray list = new JSONArray(urls);
                for (int i = 0; i < list.length() && forecast == null; i++) forecast = get(list.getString(i));
            } catch (Exception ignored) {
                // Sin direcciones válidas queda el respaldo.
            }
            String a = null;
            try {
                if (alerts != null) a = alerts.get(TIMEOUT_MS * 2L, TimeUnit.MILLISECONDS);
            } catch (Exception ignored) {
                // Sin alertas: el texto no dice nada de alertas.
            }
            return new Fetched(forecast, a);
        });
        ex.shutdown();
        return out;
    }

    /** El texto para sumar a la notificación ("" si está apagado o no hay nada que decir). */
    static String text(SharedPreferences p, Future<Fetched> pending, long waitMs) {
        if (pending == null) return "";
        Fetched f = null;
        try {
            f = pending.get(Math.max(1, waitMs), TimeUnit.MILLISECONDS);
        } catch (Exception ignored) {
            pending.cancel(true);
        }
        ZoneId zone = ZoneId.systemDefault();
        LocalDate tomorrow = LocalDate.now(zone).plusDays(1);
        Instant until = tomorrow.plusDays(1).atStartOfDay(zone).toInstant();
        return compose(p, f == null ? null : f.forecast, f == null ? null : f.alerts, tomorrow, until);
    }

    /** Arma el texto con lo bajado o, sin pronóstico, con el que dejó la app. Separado para probarlo sin red. */
    static String compose(SharedPreferences p, String forecastJson, String alertsJson, LocalDate tomorrow, Instant until) {
        Locale loc = Locale.forLanguageTag(p.getString("lang", "es"));
        boolean f = p.getBoolean("fcFahrenheit", false);
        String place = p.getString("fcPlace", "");
        StringBuilder out = new StringBuilder();
        double[] day = tomorrowOf(forecastJson, tomorrow.toString());
        String old = null;
        if (day == null) {
            String cache = p.getString("fcCache", null);
            day = cachedDay(cache, tomorrow.toString());
            if (day != null) old = cachedAt(cache);
        }
        if (day != null) {
            out.append(p.getString("fcLine", "").replace("{place}", place).replace("{min}", degrees(day[0], f, loc)).replace("{max}", degrees(day[1], f, loc)));
            if (old != null && !old.isEmpty()) out.append(' ').append(p.getString("fcOld", "").replace("{date}", old));
        }
        String alert = alertLine(alertsJson, until, p.getString("fcAlert", ""), p.getString("fcAlertMore", ""), p.getString("fcNoAlert", ""), loc);
        if (!alert.isEmpty()) out.append(out.length() > 0 ? " " : "").append(alert);
        return out.toString().trim();
    }

    /** Mínima y máxima de `date` en la respuesta de Open-Meteo (daily), o null. */
    static double[] tomorrowOf(String json, String date) {
        if (json == null) return null;
        try {
            JSONObject daily = new JSONObject(json).getJSONObject("daily");
            JSONArray time = daily.getJSONArray("time"), min = daily.getJSONArray("temperature_2m_min"), max = daily.getJSONArray("temperature_2m_max");
            for (int i = 0; i < time.length(); i++) {
                if (date.equals(time.getString(i)) && !min.isNull(i) && !max.isNull(i)) return new double[] { min.getDouble(i), max.getDouble(i) };
            }
        } catch (Exception ignored) {
            // Respuesta rara: como si no hubiera.
        }
        return null;
    }

    /** Del respaldo que dejó la app: `{"fetchedAt": "AAAA-MM-DD", "days": {"AAAA-MM-DD": [mín, máx]}}`. */
    static double[] cachedDay(String cache, String date) {
        if (cache == null) return null;
        try {
            JSONArray d = new JSONObject(cache).getJSONObject("days").optJSONArray(date);
            if (d != null && d.length() >= 2) return new double[] { d.getDouble(0), d.getDouble(1) };
        } catch (Exception ignored) {
            // Sin respaldo.
        }
        return null;
    }

    private static String cachedAt(String cache) {
        try {
            return new JSONObject(cache).optString("fetchedLabel", "");
        } catch (Exception e) {
            return "";
        }
    }

    static String degrees(double c, boolean fahrenheit, Locale loc) {
        double v = fahrenheit ? c * 9 / 5 + 32 : c;
        return NumberFormat.getIntegerInstance(loc).format(Math.round(v)) + (fahrenheit ? " °F" : " °C");
    }

    /**
     * La alerta más grave vigente ahora o que empieza antes de que termine mañana (`until`), con cuántas más hay. El servidor ya las da
     * ordenadas (las más graves primero) y sin las vencidas. Sin respuesta, nada; con respuesta y sin alertas, `none`.
     */
    static String alertLine(String json, Instant until, String one, String more, String none, Locale loc) {
        if (json == null || one.isEmpty()) return "";
        try {
            JSONArray list = new JSONObject(json).getJSONArray("alerts");
            JSONObject first = null;
            int n = 0;
            for (int i = 0; i < list.length(); i++) {
                JSONObject a = list.getJSONObject(i);
                if (!startsBefore(a.optString("onset", ""), until)) continue;
                if (first == null) first = a;
                n++;
            }
            if (first == null) return none;
            String s = one.replace("{event}", first.optString("event", "")).replace("{source}", sourceName(first.optString("source", "")));
            if (n > 1 && !more.isEmpty()) s = s.replace("{more}", more.replace("{n}", NumberFormat.getIntegerInstance(loc).format(n - 1)));
            return s.replace("{more}", "");
        } catch (Exception e) {
            return "";
        }
    }

    private static boolean startsBefore(String onset, Instant until) {
        try {
            return OffsetDateTime.parse(onset).toInstant().isBefore(until);
        } catch (Exception e) {
            return true; // Sin fecha legible: mejor avisar.
        }
    }

    /** SENAMHI_BO y SENAMHI_PE se muestran como SENAMHI. */
    static String sourceName(String source) {
        return source.replace("_BO", "").replace("_PE", "");
    }

    private static String get(String url) {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(url).openConnection();
            con.setConnectTimeout(TIMEOUT_MS);
            con.setReadTimeout(TIMEOUT_MS);
            con.setRequestProperty("Accept", "application/json");
            if (con.getResponseCode() != 200) return null;
            try (InputStream in = con.getInputStream()) {
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                byte[] b = new byte[8192];
                int r;
                while ((r = in.read(b)) > 0) {
                    buf.write(b, 0, r);
                    if (buf.size() > 512 * 1024) return null;
                }
                return buf.toString(StandardCharsets.UTF_8.name());
            }
        } catch (Exception e) {
            return null;
        } finally {
            if (con != null) con.disconnect();
        }
    }
}
