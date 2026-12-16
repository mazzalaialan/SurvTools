package ar.vikarg.survtools;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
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
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.ArrayList;

/**
 * Pantalla de prueba de celular a celular (etapa 0): arranca y para NearbyProbeService, informa qué falta (servicios de Google, Bluetooth,
 * Wi-Fi, permisos, optimización de batería) y entrega el registro. Ver NearbyProbe.
 */
@CapacitorPlugin(
    name = "NearbyProbe",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT }),
        @Permission(alias = "wifi", strings = { Manifest.permission.NEARBY_WIFI_DEVICES }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
    }
)
public class NearbyProbePlugin extends Plugin {

    /** Los permisos que pide esta versión de Android (los demás no existen o se dan al instalar). */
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
        LocationManager lm = (LocationManager) c.getSystemService(Context.LOCATION_SERVICE);
        ret.put("location", lm != null && lm.isProviderEnabled(LocationManager.GPS_PROVIDER));
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        ret.put("batteryExempt", pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        ret.put("permissions", allGranted());
        ret.put("running", NearbyProbe.isRunning());
        ret.put("discovering", NearbyProbe.isDiscovering());
        NearbyProbe.Config config = NearbyProbeService.load(c);
        ret.put("name", config.name);
        ret.put("discoverAlways", config.discoverAlways);
        ret.put("lowPower", config.lowPower);
        ret.put("wakeLock", config.wakeLock);
        ret.put("model", Build.MANUFACTURER + " " + Build.MODEL);
        ret.put("android", Build.VERSION.SDK_INT);
        long now = System.currentTimeMillis();
        JSArray peers = new JSArray();
        for (NearbyProbe.Peer p : NearbyProbe.peerList()) {
            JSObject o = new JSObject();
            o.put("name", p.name);
            o.put("connected", p.connected);
            o.put("pending", p.pending);
            o.put("connectedFor", p.connected ? (now - p.connectedAt) / 1000 : -1);
            o.put("lastRxAgo", p.lastRxAt > 0 ? (now - p.lastRxAt) / 1000 : -1);
            o.put("distance", p.lastDist < 0 ? -1 : Math.round(p.lastDist));
            o.put("rtt", p.lastRtt);
            o.put("quality", p.quality);
            peers.put(o);
        }
        ret.put("peers", peers);
        JSArray lines = new JSArray();
        for (String l : NearbyProbe.recentLines()) lines.put(l);
        ret.put("recent", lines);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestAll(PluginCall call) {
        if (allGranted()) {
            // Mismo formato que permissionsDone: la pantalla lee `granted` (sin datos daba «Cannot read properties of undefined»).
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAliases(aliases(), call, "permissionsDone");
    }

    @PermissionCallback
    private void permissionsDone(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", allGranted());
        call.resolve(ret);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (!allGranted()) {
            call.reject("Faltan permisos");
            return;
        }
        if (GroupLink.isRunning()) {
            call.reject("El modo grupo está andando: hay que salir antes");
            return;
        }
        Context c = getContext();
        NearbyProbe.Config config = new NearbyProbe.Config();
        String name = call.getString("name", "").trim();
        config.name = name.isEmpty() ? Build.MODEL : name;
        config.discoverAlways = Boolean.TRUE.equals(call.getBoolean("discoverAlways", true));
        config.lowPower = Boolean.TRUE.equals(call.getBoolean("lowPower", false));
        config.wakeLock = Boolean.TRUE.equals(call.getBoolean("wakeLock", false));
        NearbyProbeService.save(c, config);
        try {
            ContextCompat.startForegroundService(c, new Intent(c, NearbyProbeService.class));
        } catch (Exception e) {
            call.reject("No se pudo arrancar el servicio: " + e.getMessage());
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context c = getContext();
        NearbyProbeService.setActive(c, false);
        c.stopService(new Intent(c, NearbyProbeService.class));
        call.resolve();
    }

    /** El registro completo (CSV). */
    @PluginMethod
    public void readLog(PluginCall call) {
        File f = NearbyProbe.logFile(getContext());
        JSObject ret = new JSObject();
        try {
            ret.put("text", f.exists() ? read(f) : "");
        } catch (Exception e) {
            call.reject("No se pudo leer el registro: " + e.getMessage());
            return;
        }
        call.resolve(ret);
    }

    /** Files.readAllBytes recién existe desde Android 8 y la app arranca en 7. */
    private static String read(File f) throws java.io.IOException {
        try (InputStream in = new FileInputStream(f); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    @PluginMethod
    public void clearLog(PluginCall call) {
        File f = NearbyProbe.logFile(getContext());
        if (f.exists() && !f.delete()) {
            call.reject("No se pudo borrar el registro");
            return;
        }
        NearbyProbe.clearRecent();
        call.resolve();
    }

    /** Abre un ajuste del sistema: batería (excluir la app del ahorro), Bluetooth, Wi-Fi o ubicación. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        String which = call.getString("which", "");
        String action;
        switch (which) {
            case "battery":
                action = Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS;
                break;
            case "bluetooth":
                action = Settings.ACTION_BLUETOOTH_SETTINGS;
                break;
            case "wifi":
                action = Settings.ACTION_WIFI_SETTINGS;
                break;
            case "location":
                action = Settings.ACTION_LOCATION_SOURCE_SETTINGS;
                break;
            default:
                call.reject("Ajuste desconocido");
                return;
        }
        try {
            Intent i = new Intent(action);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception e) {
            call.reject("No se pudo abrir: " + e.getMessage());
            return;
        }
        call.resolve();
    }
}
