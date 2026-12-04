package ar.vikarg.survtools;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;

/**
 * Servicio en primer plano de la prueba de celular a celular (NearbyProbe): mantiene vivo el proceso con la app cerrada o la pantalla
 * apagada, que es justo lo que hay que medir. Tipo connectedDevice (Nearby) + location (el GPS para la distancia).
 *
 * La configuración queda en SharedPreferences: si Android mata el servicio y lo vuelve a crear (START_STICKY), sigue con la misma.
 */
public class NearbyProbeService extends Service {

    static final String PREFS = "nearby_probe";
    private static final String CHANNEL = "prueba-grupo";
    private static final int NOTIFICATION_ID = 7301;
    private long lastNotifyAt;

    static void save(Context c, NearbyProbe.Config config) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putString("name", config.name)
                .putBoolean("discoverAlways", config.discoverAlways)
                .putBoolean("lowPower", config.lowPower)
                .putBoolean("wakeLock", config.wakeLock)
                .putBoolean("active", true)
                .apply();
    }

    static NearbyProbe.Config load(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, MODE_PRIVATE);
        NearbyProbe.Config config = new NearbyProbe.Config();
        config.name = p.getString("name", Build.MODEL);
        config.discoverAlways = p.getBoolean("discoverAlways", true);
        config.lowPower = p.getBoolean("lowPower", false);
        config.wakeLock = p.getBoolean("wakeLock", false);
        return config;
    }

    static void setActive(Context c, boolean active) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("active", active).apply();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        createChannel();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, notification(),
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE | ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(NOTIFICATION_ID, notification());
            }
        } catch (Exception e) {
            // Android no deja arrancarlo (por ejemplo, recreado desde segundo plano sin permiso): queda anotado y se para.
            NearbyProbe.log("error", "", -1, -1, "servicio: " + e.getMessage());
            stopSelf();
            return START_NOT_STICKY;
        }
        NearbyProbe.setOnChange(this::refresh);
        NearbyProbe.start(this, load(this), intent == null);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        NearbyProbe.setOnChange(null);
        NearbyProbe.stop();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Prueba celular a celular", NotificationManager.IMPORTANCE_LOW));
        }
    }

    private Notification notification() {
        int connected = 0;
        for (NearbyProbe.Peer p : NearbyProbe.peerList()) if (p.connected) connected++;
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pi = open == null ? null : PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_vikarg)
                .setContentTitle("Prueba celular a celular")
                .setContentText(connected + (connected == 1 ? " teléfono conectado" : " teléfonos conectados") + (NearbyProbe.isDiscovering() ? " · buscando" : ""))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(pi)
                .build();
    }

    /** Actualiza la notificación, como mucho una vez cada 5 s. */
    private void refresh() {
        long now = System.currentTimeMillis();
        if (now - lastNotifyAt < 5000) return;
        lastNotifyAt = now;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIFICATION_ID, notification());
    }
}
