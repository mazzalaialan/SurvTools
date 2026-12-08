package ar.vikarg.survtools;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Historial de días del resumen (para la racha): JSON `{"2026-12-08": [pasos, 1 si salió del teléfono, meta de ese día], …}`, guardado al
 * cerrar cada día a la medianoche. Se quedan los últimos MAX días.
 */
final class DayLog {

    static final int MAX = 400;

    private DayLog() {}

    static String put(String json, String day, long steps, boolean fromPhone, int goal) {
        JSONObject o;
        try {
            o = json == null ? new JSONObject() : new JSONObject(json);
        } catch (JSONException e) {
            o = new JSONObject();
        }
        try {
            JSONArray v = new JSONArray();
            v.put(steps);
            v.put(fromPhone ? 1 : 0);
            v.put(goal);
            o.put(day, v);
            List<String> keys = new ArrayList<>();
            o.keys().forEachRemaining(keys::add);
            Collections.sort(keys);
            for (int i = 0; i < keys.size() - MAX; i++) o.remove(keys.get(i));
        } catch (JSONException e) {
            // put con una clave de texto no falla; queda por la firma de la biblioteca.
        }
        return o.toString();
    }

    /**
     * Suma los días que faltan con lo que tiene Health Connect (la app los manda al abrir: `seed` es `{"AAAA-MM-DD": [pasos, meta]}`), sin
     * pisar los que ya cerró la medianoche. Así la racha cuenta también los días de antes de prender el resumen.
     */
    static String seed(String json, JSONObject seed) {
        JSONObject o;
        try {
            o = json == null ? new JSONObject() : new JSONObject(json);
        } catch (JSONException e) {
            o = new JSONObject();
        }
        String out = o.toString();
        List<String> keys = new ArrayList<>();
        seed.keys().forEachRemaining(keys::add);
        for (String day : keys) {
            if (o.has(day)) continue;
            JSONArray v = seed.optJSONArray(day);
            if (v == null || v.length() < 2) continue;
            out = put(out, day, v.optLong(0, 0), false, v.optInt(1, 0));
        }
        return out;
    }

    /**
     * Días seguidos con la meta cumplida: hoy cuenta si ya la cumplió (`todaySteps` contra `goal`); los anteriores, con lo guardado y la
     * meta de cada día, hacia atrás desde ayer hasta el primero que no la cumplió o no tiene dato. La misma cuenta que streakOf (today.ts).
     */
    static int streak(String json, LocalDate today, long todaySteps, int goal) {
        JSONObject o;
        try {
            o = json == null ? new JSONObject() : new JSONObject(json);
        } catch (JSONException e) {
            o = new JSONObject();
        }
        int n = goal > 0 && todaySteps >= goal ? 1 : 0;
        for (LocalDate d = today.minusDays(1); ; d = d.minusDays(1)) {
            JSONArray v = o.optJSONArray(d.toString());
            if (v == null) break;
            int g = v.optInt(2, 0);
            if (g <= 0 || v.optLong(0, 0) < g) break;
            n++;
        }
        return n;
    }
}
