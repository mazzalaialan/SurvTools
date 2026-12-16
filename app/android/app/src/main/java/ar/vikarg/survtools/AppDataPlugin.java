package ar.vikarg.survtools;

import android.app.ActivityManager;
import android.app.NotificationManager;
import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/**
 * «Borrar todos mis datos de este teléfono» (Ajustes › Eliminar mi cuenta; pedido del dueño, 2026-12-09). Lo de la WebView (bases,
 * almacenamiento local, cachés) lo borra la app desde JavaScript (core/security/wipeDevice.ts); acá, lo que el lado nativo guarda por su
 * cuenta.
 *
 * - `clearAll`: todo, como «Borrar datos» en los ajustes de Android (ActivityManager.clearApplicationUserData): bases, preferencias,
 *   archivos, mapas y paquetes bajados, alarmas y notificaciones. Android cierra la app al terminar.
 * - `clearPersonal`: solo lo personal del lado nativo, para cuando se conservan las descargas (los modelos de voz quedan): las preferencias
 *   del resumen del día (pasos, casa), de la balanza, de la prueba de Nearby y del modo grupo (que además se para), sus alarmas, el registro de Nearby, la caché (archivos
 *   recibidos y exportados) y las notificaciones a la vista.
 */
@CapacitorPlugin(name = "AppData")
public class AppDataPlugin extends Plugin {

    private static final String[] PREFS = { "daily_summary", ScaleWatch.PREFS, NearbyProbeService.PREFS, GroupLinkService.PREFS, PushCipherService.PREFS };

    @PluginMethod
    public void clearAll(PluginCall call) {
        ActivityManager am = getContext().getSystemService(ActivityManager.class);
        call.resolve();
        // Mata el proceso: no vuelve nada a JavaScript. Si no se pudo (no debería), la app sigue y lo dice.
        if (am == null || !am.clearApplicationUserData()) clearPersonalData(getContext());
    }

    @PluginMethod
    public void clearPersonal(PluginCall call) {
        clearPersonalData(getContext());
        call.resolve();
    }

    static void clearPersonalData(Context c) {
        ScaleWatch.stop(c);
        // El modo grupo deja de anunciarse (sus datos están en la base `vikarg-group`, que borra la web).
        c.stopService(new android.content.Intent(c, GroupLinkService.class));
        for (String name : PREFS) c.getSharedPreferences(name, Context.MODE_PRIVATE).edit().clear().commit();
        // Con el resumen apagado, schedule saca sus alarmas (la del aviso y la de la medianoche).
        DailySummary.schedule(c);
        File log = NearbyProbe.logFile(c);
        if (log.exists()) log.delete();
        deleteTree(c.getCacheDir(), false);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancelAll();
    }

    private static void deleteTree(File f, boolean self) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k, true);
        if (self) f.delete();
    }
}
