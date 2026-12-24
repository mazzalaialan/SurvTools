package ar.vikarg.survtools;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import java.util.ArrayList;
import java.util.HashSet;
import org.json.JSONArray;

/**
 * Modo grupo para la web (modules/group/nearby.ts): arranca y para GroupLinkService, manda paquetes, avisa lo recibido (eventos «message»
 * y «peers») e informa qué falta (servicios de Google, Bluetooth, Wi-Fi, permisos, ahorro de batería). Los paquetes van en base64.
 */
@CapacitorPlugin(
    name = "GroupLink",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT }),
        @Permission(alias = "wifi", strings = { Manifest.permission.NEARBY_WIFI_DEVICES }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
        @Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION }),
    }
)
public class GroupLinkPlugin extends Plugin {

    @Override
    public void load() {
        GroupLinkService.setWebListener(new GroupLink.Listener() {
            @Override
            public void onMessage(String endpointId, byte[] packet) {
                JSObject o = new JSObject();
                o.put("from", endpointId);
                o.put("data", Base64.encodeToString(packet, Base64.NO_WRAP));
                // retain: si la web todavía no se suscribió (recién abierta), el paquete le llega cuando lo haga.
                notifyListeners("message", o, true);
            }

            @Override
            public void onPeers(ArrayList<String> connected) {
                notifyListeners("peers", peersObject(connected));
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        GroupLinkService.setWebListener(null);
    }

    /** Los permisos que pide esta versión de Android (los demás no existen o se dan al instalar). Mismos que NearbyProbePlugin. */
    private String[] aliases() {
        ArrayList<String> a = new ArrayList<>();
        a.add("location");
        if (Build.VERSION.SDK_INT >= 31) a.add("bluetooth");
        if (Build.VERSION.SDK_INT >= 33) {
            a.add("wifi");
            a.add("notifications");
        }
        return a.toArray(new String[0]);
    }

    private boolean allGranted() {
        for (String alias : aliases()) if (getPermissionState(alias) != PermissionState.GRANTED) return false;
        return true;
    }

    private static JSObject peersObject(ArrayList<String> connected) {
        JSObject o = new JSObject();
        o.put("peers", new JSArray(connected));
        return o;
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        JSObject ret = new JSObject();
        ret.put("googlePlay", GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(c) == ConnectionResult.SUCCESS);
        BluetoothManager bm = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = bm == null ? null : bm.getAdapter();
        ret.put("bluetooth", adapter != null && adapter.isEnabled());
        WifiManager wm = (WifiManager) c.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        ret.put("wifi", wm != null && wm.isWifiEnabled());
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        ret.put("batteryExempt", pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        ret.put("permissions", allGranted());
        ret.put("running", GroupLink.isRunning());
        ret.put("manufacturer", Build.MANUFACTURER.toLowerCase());
        ret.put("peers", new JSArray(GroupLink.connected()));
        call.resolve(ret);
    }

    @PluginMethod
    public void requestAll(PluginCall call) {
        if (allGranted()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAliases(aliases(), call, "permissionsDone");
    }

    /** Escuchar subidas y bajadas de un vehículo (si hay permiso de actividad física): se llama al abrir la app. */
    @PluginMethod
    public void watchVehicle(PluginCall call) {
        VehicleReceiver.start(getContext());
        JSObject ret = new JSObject();
        ret.put("activity", Build.VERSION.SDK_INT < 29 || getPermissionState("activity") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    /** Dónde bajó del vehículo por última vez ({} si no hay). */
    @PluginMethod
    public void parkedVehicle(PluginCall call) {
        JSObject ret = new JSObject();
        String[] f = VehicleReceiver.parked(getContext()).split("\\|");
        if (f.length == 4) {
            try {
                ret.put("lat", Double.parseDouble(f[0]));
                ret.put("lon", Double.parseDouble(f[1]));
                ret.put("time", Long.parseLong(f[2]));
                ret.put("accuracy", Long.parseLong(f[3]));
            } catch (NumberFormatException ignored) {
                ret = new JSObject();
            }
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void forgetParkedVehicle(PluginCall call) {
        VehicleReceiver.forgetParked(getContext());
        call.resolve();
    }

    /** Actividad física (VehicleReceiver: subir y bajar de un vehículo). Aparte de requestAll: sin ella el grupo anda igual. */
    @PluginMethod
    public void requestActivity(PluginCall call) {
        if (Build.VERSION.SDK_INT < 29 || getPermissionState("activity") == PermissionState.GRANTED) {
            activityDone(call);
            return;
        }
        requestPermissionForAlias("activity", call, "activityDone");
    }

    @PermissionCallback
    private void activityDone(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT < 29 || getPermissionState("activity") == PermissionState.GRANTED;
        // Recién dado: que empiece a escuchar las transiciones enseguida.
        if (granted) VehicleReceiver.start(getContext());
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PermissionCallback
    private void permissionsDone(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", allGranted());
        call.resolve(ret);
    }

    /**
     * name: «<nombre del día>-<sufijo>»; accept: los nombres del día aceptados; lowPower: solo Bluetooth de bajo consumo; key: la clave AES
     * del grupo en base64 y group: su nombre, para leer y notificar con la app cerrada.
     */
    @PluginMethod
    public void start(PluginCall call) {
        if (!allGranted()) {
            call.reject("Faltan permisos");
            return;
        }
        if (NearbyProbe.isRunning()) {
            call.reject("La prueba de celular a celular está andando: hay que pararla antes");
            return;
        }
        String name = call.getString("name", "");
        JSArray accept = call.getArray("accept", new JSArray());
        if (name == null || name.isEmpty() || accept.length() == 0) {
            call.reject("Faltan el nombre o los aceptados");
            return;
        }
        GroupLink.Config config = new GroupLink.Config();
        config.name = name;
        config.accept = new HashSet<>();
        try {
            JSONArray a = accept;
            for (int i = 0; i < a.length(); i++) config.accept.add(a.getString(i));
        } catch (Exception e) {
            call.reject("Aceptados inválidos");
            return;
        }
        config.lowPower = !Boolean.FALSE.equals(call.getBoolean("lowPower", true));
        Context c = getContext();
        // Con otra configuración (otro grupo, otro día) se vuelve a arrancar.
        GroupLink.stop();
        GroupLinkService.save(c, config, call.getString("key", ""), call.getString("group", ""));
        try {
            ContextCompat.startForegroundService(c, new Intent(c, GroupLinkService.class));
        } catch (Exception e) {
            call.reject("No se pudo arrancar el servicio: " + e.getMessage());
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context c = getContext();
        GroupLinkService.setActive(c, false);
        c.stopService(new Intent(c, GroupLinkService.class));
        call.resolve();
    }

    /** Al salir del grupo: se olvidan la clave, los nombres y lo guardado con la app cerrada. */
    @PluginMethod
    public void forget(PluginCall call) {
        Context c = getContext();
        c.stopService(new Intent(c, GroupLinkService.class));
        GroupLinkService.forget(c);
        call.resolve();
    }

    /** share: mandar o no la posición propia cada 3 minutos (se guarda: vale también con la app cerrada). */
    @PluginMethod
    public void setShareLocation(PluginCall call) {
        GroupLinkService.setShareLocation(getContext(), !Boolean.FALSE.equals(call.getBoolean("share", true)));
        call.resolve();
    }

    /** url: la del relevo por internet del servidor propio (`…/api/group-relay`); vacía = sin internet. Se guarda: vale con la app cerrada. */
    @PluginMethod
    public void setRelay(PluginCall call) {
        GroupLinkService.setRelay(getContext(), call.getString("url", ""));
        call.resolve();
    }

    /** on: detectar caídas y choques en este teléfono y avisar al grupo (se guarda: vale con la app cerrada). */
    @PluginMethod
    public void setImpactDetection(PluginCall call) {
        GroupLinkService.setImpactDetection(getContext(), Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    /** Lugares para los avisos de llegada (texto de group/arrivalPlaces.ts) y su clave, para no mandarlos de nuevo si no cambiaron. */
    @PluginMethod
    public void setPlaces(PluginCall call) {
        try {
            GroupPlaces.save(getContext(), call.getString("text", ""));
            getContext().getSharedPreferences(GroupLinkService.PREFS, Context.MODE_PRIVATE).edit().putString("placesKey", call.getString("key", "")).apply();
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudieron guardar los lugares: " + e.getMessage());
        }
    }

    @PluginMethod
    public void placesKey(PluginCall call) {
        JSObject r = new JSObject();
        r.put("key", getContext().getSharedPreferences(GroupLinkService.PREFS, Context.MODE_PRIVATE).getString("placesKey", ""));
        call.resolve(r);
    }

    /** Mis waypoints (text, de group/active.ts) y si avisar cuando un compañero llega o se va (on); apagado, se borran. */
    @PluginMethod
    public void setMyPlaces(PluginCall call) {
        GroupLinkService.setMyPlaces(getContext(), call.getString("text", ""), Boolean.TRUE.equals(call.getBoolean("on", true)));
        call.resolve();
    }

    /** on: avisarme cuando quedo a menos de 300 m de un compañero (se guarda: vale con la app cerrada). */
    @PluginMethod
    public void setNearAlerts(PluginCall call) {
        GroupLinkService.setNearAlerts(getContext(), Boolean.TRUE.equals(call.getBoolean("on", true)));
        call.resolve();
    }

    /** on: avisar al grupo al llegar de un viaje (se guarda: vale con la app cerrada). */
    @PluginMethod
    public void setArrivals(PluginCall call) {
        GroupLinkService.setArrivals(getContext(), Boolean.TRUE.equals(call.getBoolean("on", true)));
        call.resolve();
    }

    /** Apaga la alarma de los pedidos de ayuda: la web ya los mostró. */
    @PluginMethod
    public void clearHelp(PluginCall call) {
        GroupLinkService.clearHelp(getContext());
        call.resolve();
    }

    /** Lo recibido con la app cerrada (base64, en el orden en que llegó); queda vacío. */
    @PluginMethod
    public void drain(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("packets", new JSArray(GroupInbox.drain(getContext())));
        call.resolve(ret);
    }

    @PluginMethod
    public void send(PluginCall call) {
        byte[] packet;
        try {
            packet = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Paquete inválido");
            return;
        }
        if (packet.length == 0 || packet.length > 200) {
            call.reject("Paquete vacío o de más de 200 B");
            return;
        }
        if (GroupInbox.type(packet) == GroupInbox.HELLO) GroupLinkService.saveHello(getContext(), packet);
        JSObject ret = new JSObject();
        ret.put("sent", GroupLink.send(packet));
        call.resolve(ret);
    }

    /**
     * Ajustes de la app para los pasos de cada marca. autostart: en Xiaomi, la lista de «Inicio automático» de la app Seguridad (MIUI cerró la
     * app en la etapa 0 aunque estuviera fuera del ahorro de batería); si no existe, o sin autostart, la ficha de la app en Ajustes.
     */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Context c = getContext();
        if (Boolean.TRUE.equals(call.getBoolean("autostart", false))) {
            try {
                Intent i = new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(i);
                call.resolve();
                return;
            } catch (Exception ignored) {
                // No es MIUI o cambió la pantalla: la ficha de la app.
            }
        }
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + c.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception e) {
            call.reject("No se pudo abrir: " + e.getMessage());
            return;
        }
        call.resolve();
    }

    /** El diálogo del sistema para dejar la app fuera del ahorro de batería; si el teléfono no lo tiene, la lista de apps. */
    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        Context c = getContext();
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + c.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(i);
            } catch (Exception e2) {
                call.reject("No se pudo abrir: " + e2.getMessage());
                return;
            }
        }
        call.resolve();
    }
}
