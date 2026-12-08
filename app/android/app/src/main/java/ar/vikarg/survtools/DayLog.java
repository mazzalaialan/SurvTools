package ar.vikarg.survtools;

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
}
