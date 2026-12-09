package ar.vikarg.survtools;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/**
 * Balanza (etapa 2) desde la web: prender o apagar «guardar sola» con la balanza recordada, ver el estado y traer las pesadas que se
 * escucharon con la app cerrada. Los permisos de Bluetooth los pide antes la web (al escuchar la balanza en la ficha Peso).
 */
@CapacitorPlugin(name = "ScaleWatch")
public class ScaleWatchPlugin extends Plugin {

    @PluginMethod
    public void enable(PluginCall call) {
        String address = call.getString("address");
        if (address == null || address.isEmpty()) {
            call.reject("address");
            return;
        }
        ScaleWatch.prefs(getContext()).edit()
            .putBoolean("enabled", true)
            .putString("address", address)
            .putString("title", call.getString("title", ""))
            .putString("body", call.getString("body", ""))
            .putString("channel", call.getString("channel", ""))
            .apply();
        boolean ok = ScaleWatch.start(getContext());
        JSObject ret = new JSObject();
        ret.put("running", ok);
        call.resolve(ret);
    }

    @PluginMethod
    public void disable(PluginCall call) {
        ScaleWatch.stop(getContext());
        ScaleWatch.prefs(getContext()).edit().putBoolean("enabled", false).apply();
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("enabled", ScaleWatch.prefs(getContext()).getBoolean("enabled", false));
        ret.put("address", ScaleWatch.prefs(getContext()).getString("address", null));
        ret.put("canScan", ScaleWatch.canScan(getContext()));
        ret.put("startError", ScaleWatch.prefs(getContext()).getInt("startError", 0));
        call.resolve(ret);
    }

    /** Devuelve las pesadas pendientes; con `done` borra antes las que la web ya guardó. */
    @PluginMethod
    public void drain(PluginCall call) {
        try {
            String json = ScaleWatch.drain(getContext(), ScaleWatch.list(call.getArray("done")));
            JSObject ret = new JSObject();
            ret.put("pending", new JSObject(json));
            call.resolve(ret);
        } catch (JSONException e) {
            call.reject("drain");
        }
    }
}
