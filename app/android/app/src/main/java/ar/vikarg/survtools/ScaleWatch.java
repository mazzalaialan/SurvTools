package ar.vikarg.survtools;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelUuid;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Balanza Xiaomi (punto 26), etapa 2: guardar sola cada pesada, también con la app cerrada. Android escucha los anuncios de la balanza
 * por su cuenta (escaneo con PendingIntent y filtro por el servicio 0x181B y la dirección de la balanza recordada): el sistema despierta a
 * {@link ScaleReceiver} con cada anuncio aunque el proceso de la app no exista, y el filtro lo resuelve el chip de Bluetooth, así que casi
 * no gasta batería.
 *
 * El receptor guarda solo las pesadas estables, una por pesada (la clave es la hora que manda la balanza más el peso: los anuncios
 * repetidos de la misma pesada caen en la misma), con la impedancia si llega después. La web las pide con `drain` y las pasa al historial
 * cifrado (acá no hay acceso a la base cifrada). Formato del anuncio: ver `training/scale.ts`.
 *
 * El escaneo se corta al apagar el Bluetooth o reiniciar el teléfono: se vuelve a pedir al reiniciar (ScaleReceiver) y cada vez que se
 * abre la app (la web llama a `enable` de nuevo).
 */
final class ScaleWatch {
    private ScaleWatch() {}

    static final String PREFS = "scale_watch";
    static final String ACTION_RESULT = "ar.vikarg.survtools.SCALE_RESULT";
    private static final ParcelUuid SERVICE = ParcelUuid.fromString("0000181b-0000-1000-8000-00805f9b34fb");
    private static final int REQUEST_SCAN = 4_210;
    private static final int REQUEST_OPEN = 4_211;
    private static final int NOTIFICATION_ID = 2_140_000_010;
    private static final String CHANNEL = "scale";
    private static final String OPEN_URL = "https://mazzalaialan.github.io/SurvTools/#/training/weight";
    /** Pesadas guardadas como mucho (si nadie abre la app en meses, se tiran las más viejas). */
    private static final int MAX_PENDING = 60;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static PendingIntent scanIntent(Context c) {
        Intent i = new Intent(c, ScaleReceiver.class).setAction(ACTION_RESULT);
        // MUTABLE: el sistema le agrega los resultados del escaneo.
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        return PendingIntent.getBroadcast(c, REQUEST_SCAN, i, flags);
    }

    private static BluetoothLeScanner scanner(Context c) {
        BluetoothManager bm = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter a = bm == null ? null : bm.getAdapter();
        return a == null || !a.isEnabled() ? null : a.getBluetoothLeScanner();
    }

    static boolean canScan(Context c) {
        return Build.VERSION.SDK_INT < 31 || c.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED;
    }

    /** Pide (o vuelve a pedir) el escaneo con la balanza guardada en las preferencias. Devuelve si quedó andando. */
    @SuppressWarnings("MissingPermission")
    static boolean start(Context c) {
        SharedPreferences p = prefs(c);
        String address = p.getString("address", null);
        if (!p.getBoolean("enabled", false) || address == null || !canScan(c)) return false;
        BluetoothLeScanner s = scanner(c);
        if (s == null) return false;
        PendingIntent pi = scanIntent(c);
        try {
            s.stopScan(pi);
        } catch (RuntimeException ignored) {
            // No había escaneo: no importa.
        }
        // Con el filtro por datos de servicio (vacío = cualquier dato de 0x181B) y la dirección, Android entrega los anuncios aunque la
        // pantalla esté apagada. LOW_POWER: mira medio segundo cada cinco; la balanza anuncia la pesada estable durante varios segundos.
        ScanFilter f = new ScanFilter.Builder().setServiceData(SERVICE, new byte[0]).setDeviceAddress(address).build();
        ScanSettings set = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).setCallbackType(ScanSettings.CALLBACK_TYPE_ALL_MATCHES).build();
        try {
            int r = s.startScan(Collections.singletonList(f), set, pi);
            p.edit().putLong("startedAt", System.currentTimeMillis()).putInt("startError", r).apply();
            return r == 0;
        } catch (RuntimeException e) {
            p.edit().putInt("startError", -1).apply();
            return false;
        }
    }

    @SuppressWarnings("MissingPermission")
    static void stop(Context c) {
        BluetoothLeScanner s = scanner(c);
        if (s == null || !canScan(c)) return;
        try {
            s.stopScan(scanIntent(c));
        } catch (RuntimeException ignored) {
            // Nada que parar.
        }
    }

    /** Un anuncio de la balanza: si es una pesada estable, la guarda (o le suma la impedancia). */
    static void onResult(Context c, ScanResult r) {
        if (r.getScanRecord() == null) return;
        byte[] b = r.getScanRecord().getServiceData(SERVICE);
        if (b == null || b.length != 13) return;
        int unit = b[0] & 0xff;
        int flags = b[1] & 0xff;
        if ((flags & 0x20) == 0) return; // todavía midiendo
        int raw = (b[11] & 0xff) | ((b[12] & 0xff) << 8);
        double kg;
        if (unit == 0x02) kg = raw * 0.01 / 2;
        else if (unit == 0x03) kg = raw * 0.01 * 0.45359237;
        else return;
        if (kg < 10 || kg > 250) return; // bajándose o un objeto
        int imp = (b[9] & 0xff) | ((b[10] & 0xff) << 8);
        boolean hasImp = (flags & 0x02) != 0 && imp > 0 && imp < 3000;
        StringBuilder key = new StringBuilder();
        for (int i = 2; i <= 8; i++) key.append(String.format(Locale.ROOT, "%02x", b[i] & 0xff));
        key.append('-').append(raw);
        SharedPreferences p = prefs(c);
        try {
            JSONObject pending = new JSONObject(p.getString("pending", "{}"));
            JSONObject w = pending.optJSONObject(key.toString());
            boolean isNew = w == null;
            if (isNew) {
                w = new JSONObject();
                w.put("kg", Math.round(kg * 100) / 100.0);
                w.put("at", System.currentTimeMillis());
            }
            if (hasImp && !w.has("impedance")) w.put("impedance", imp);
            else if (!isNew) return; // repetido, nada nuevo
            pending.put(key.toString(), w);
            trim(pending);
            p.edit().putString("pending", pending.toString()).apply();
            if (isNew) notify(c, p, kg);
        } catch (JSONException ignored) {
            // Preferencias dañadas: se pierde este anuncio, no la app.
        }
    }

    private static void trim(JSONObject pending) {
        while (pending.length() > MAX_PENDING) {
            String oldest = null;
            long t = Long.MAX_VALUE;
            for (Iterator<String> it = pending.keys(); it.hasNext(); ) {
                String k = it.next();
                long at = pending.optJSONObject(k) == null ? 0 : pending.optJSONObject(k).optLong("at");
                if (at < t) {
                    t = at;
                    oldest = k;
                }
            }
            if (oldest == null) return;
            pending.remove(oldest);
        }
    }

    /** Devuelve las pesadas guardadas y las borra (la web ya las pasó al historial). */
    static String drain(Context c, List<String> keys) {
        SharedPreferences p = prefs(c);
        try {
            JSONObject pending = new JSONObject(p.getString("pending", "{}"));
            if (keys != null) {
                for (String k : keys) pending.remove(k);
                p.edit().putString("pending", pending.toString()).apply();
            }
            return pending.toString();
        } catch (JSONException e) {
            p.edit().remove("pending").apply();
            return "{}";
        }
    }

    private static void notify(Context c, SharedPreferences p, double kg) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, p.getString("channel", "Balanza"), NotificationManager.IMPORTANCE_LOW));
        String kgText = String.format(Locale.getDefault(), "%.1f", kg);
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(OPEN_URL)).setComponent(new ComponentName(c, MainActivity.class));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, REQUEST_OPEN, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_vikarg)
            .setColor(c.getColor(R.color.notification_color))
            .setContentTitle(p.getString("title", "").replace("{kg}", kgText))
            .setContentText(p.getString("body", ""))
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build();
        nm.notify(NOTIFICATION_ID, n);
    }

    static List<String> list(org.json.JSONArray a) {
        List<String> out = new ArrayList<>();
        if (a == null) return out;
        for (int i = 0; i < a.length(); i++) out.add(a.optString(i));
        return out;
    }
}
