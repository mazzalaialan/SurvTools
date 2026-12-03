package ar.vikarg.survtools;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * «Abrir la radio del teléfono»: busca la app de radio FM del fabricante y la abre.
 *
 * Una app común no puede sintonizar el chip FM, porque cada marca lo protege con un permiso de sistema o de firma (análisis en
 * docs/investigaciones/radio-fm.md). Lo único posible es abrir la app de la marca. La frecuencia se sintoniza a mano: ninguna de estas apps
 * recibe la frecuencia desde otra app. Si no se encuentra ninguna app, el teléfono no trae radio o no deja usarla, y la web no muestra el botón.
 *
 * La lista es una heurística, en orden de preferencia, y tiene que coincidir con el bloque <queries> del AndroidManifest.xml (desde Android 11 una
 * app solo ve los paquetes que declara ahí). Por ejemplo, com.motorola.android.fmradio no figura: es el servicio, sin pantalla.
 */
@CapacitorPlugin(name = "PhoneRadio")
public class PhoneRadioPlugin extends Plugin {

    static final String[] PACKAGES = {
        "com.motorola.fmplayer",
        "com.miui.fm",
        "com.sec.android.app.fm",
        "com.huawei.android.FMRadio",
        "com.hmdglobal.app.fmradio",
        "com.caf.fmradio",
        "com.android.fmradio",
        "com.android.mmifm",
    };

    /** La primera app de radio que se puede abrir: `{ package, label }`, o vacío si no hay ninguna. */
    @PluginMethod
    public void find(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        JSObject ret = new JSObject();
        for (String pkg : PACKAGES) {
            Intent launch = pm.getLaunchIntentForPackage(pkg);
            if (launch == null) continue;
            String label = pkg;
            try {
                ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
                if (!info.enabled) continue;
                label = String.valueOf(pm.getApplicationLabel(info));
            } catch (PackageManager.NameNotFoundException e) {
                continue;
            }
            ret.put("package", pkg);
            ret.put("label", label);
            break;
        }
        call.resolve(ret);
    }

    /** Abre la app de radio indicada. Solo se aceptan paquetes de la lista: no sirve para abrir otras apps. */
    @PluginMethod
    public void open(PluginCall call) {
        String pkg = call.getString("package", "");
        boolean known = false;
        for (String p : PACKAGES) if (p.equals(pkg)) known = true;
        Intent launch = known ? getContext().getPackageManager().getLaunchIntentForPackage(pkg) : null;
        if (launch == null) {
            call.reject("No hay una app de radio para abrir");
            return;
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(launch);
        call.resolve();
    }
}
