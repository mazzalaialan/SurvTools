package ar.vikarg.survtools;

import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Resumen del día (ver DailySummary): la app le pasa si está prendido, la hora, la meta de pasos y los textos ya traducidos; el resto lo
 * hace el lado nativo con la app cerrada. `status` devuelve la última corrida (para ver en la app si anduvo y por qué no).
 */
@CapacitorPlugin(name = "DailySummary")
public class DailySummaryPlugin extends Plugin {

    @PluginMethod
    public void configure(PluginCall call) {
        SharedPreferences.Editor e = DailySummary.prefs(getContext()).edit();
        e.putBoolean("enabled", Boolean.TRUE.equals(call.getBoolean("enabled", false)));
        Integer hour = call.getInt("hour", 21);
        e.putInt("hour", hour == null ? 21 : Math.max(0, Math.min(23, hour)));
        Integer goal = call.getInt("goal", 7500);
        e.putInt("goal", goal == null ? 7500 : Math.max(0, goal));
        Integer height = call.getInt("heightCm", 0);
        e.putInt("heightCm", height == null ? 0 : Math.max(0, Math.min(250, height)));
        // Mañana en casa (etapa 4, ver HomeForecast): prendido, °F, y las direcciones, el respaldo y los textos ("" los borra).
        // Sin estos datos (la app arrancó bloqueada y todavía no leyó los waypoints) queda lo anterior.
        if (call.hasOption("fcOn")) e.putBoolean("fcOn", Boolean.TRUE.equals(call.getBoolean("fcOn", false)));
        if (call.hasOption("fcFahrenheit")) e.putBoolean("fcFahrenheit", Boolean.TRUE.equals(call.getBoolean("fcFahrenheit", false)));
        for (String k : new String[] {
            "lang", "channel", "title", "body", "bodyFailed", "fromPhone", "distance", "streak", "streakAtRisk",
            "fcPlace", "fcUrls", "fcAlertsUrl", "fcCache", "fcLine", "fcOld", "fcAlert", "fcAlertMore", "fcNoAlert",
        }) {
            String v = call.getString(k);
            if (v != null) e.putString(k, v);
        }
        e.commit();
        DailySummary.schedule(getContext());
        // El primer día el respaldo cuenta desde que se prende (no hubo medianoche todavía).
        if (DailySummary.prefs(getContext()).getBoolean("enabled", false)) PhoneSteps.ensureBase(getContext(), DailySummary.prefs(getContext()));
        call.resolve(statusObject());
    }

    /** Un resumen de prueba dentro de `seconds` (60 por defecto): para cerrar la app y ver que llega. */
    @PluginMethod
    public void test(PluginCall call) {
        Integer s = call.getInt("seconds", 60);
        DailySummary.scheduleTest(getContext(), s == null ? 60 : Math.max(5, s));
        call.resolve();
    }

    /** Completa el historial con los días de Health Connect que falten (ver DayLog.seed): `days` es `{"AAAA-MM-DD": [pasos, meta]}`. */
    @PluginMethod
    public void seedDays(PluginCall call) {
        JSObject days = call.getObject("days");
        if (days != null) {
            SharedPreferences p = DailySummary.prefs(getContext());
            p.edit().putString("days", DayLog.seed(p.getString("days", null), days)).commit();
        }
        call.resolve(statusObject());
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    private JSObject statusObject() {
        SharedPreferences p = DailySummary.prefs(getContext());
        JSObject ret = new JSObject();
        ret.put("enabled", p.getBoolean("enabled", false));
        ret.put("nextAt", p.getLong("nextAt", 0));
        ret.put("lastRun", p.getLong("lastRun", 0));
        ret.put("lastSteps", p.getLong("lastSteps", -1));
        ret.put("lastError", p.getString("lastError", null));
        ret.put("lastPhone", p.getBoolean("lastPhone", false));
        ret.put("lastWeather", p.getString("lastWeather", ""));
        // Historial de días cerrados a la medianoche (DayLog), como texto JSON: la app arma la racha con esto.
        ret.put("days", p.getString("days", "{}"));
        return ret;
    }
}
