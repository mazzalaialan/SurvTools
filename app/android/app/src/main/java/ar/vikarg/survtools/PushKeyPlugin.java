package ar.vikarg.survtools;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Clave del aviso cifrado de FCM (PushCipherService): la app la pide al servidor (`POST /api/devices/:id/key`) y la guarda acá,
 * junto con el dispositivo del servidor al que pertenece. Sin dispositivo (`deviceId` null) se borra.
 */
@CapacitorPlugin(name = "PushKey")
public class PushKeyPlugin extends Plugin {

    @PluginMethod
    public void get(PluginCall call) {
        JSObject r = new JSObject();
        r.put("deviceId", PushCipherService.prefs(getContext()).getString("deviceId", null));
        call.resolve(r);
    }

    @PluginMethod
    public void set(PluginCall call) {
        String deviceId = call.getString("deviceId");
        String key = call.getString("key");
        if (deviceId == null || key == null) PushCipherService.prefs(getContext()).edit().clear().commit();
        else PushCipherService.prefs(getContext()).edit().putString("deviceId", deviceId).putString("key", key).commit();
        call.resolve();
    }
}
